import { expect } from "chai";
import { BigNumber, Contract } from "ethers";
import { ethers } from "hardhat";
import { NETWORK_ADDRESSES } from "src/networkAddresses";
import { initMainnetUser } from "src/utils";
import { forking, testVip } from "src/vip-framework";
import { bypassStalePrices, pinOracleFeedPrice } from "src/vip-framework/oracleStaleness";

import vip685, {
  BLOCKS_PER_MONTH,
  CAP_CHANGES,
  COMPTROLLER,
  DEV_RECIPIENT,
  MONTHLY_VHU,
  MONTHLY_VHUSDT,
  NORMAL_TIMELOCK,
  PLP,
  SVR_FEEDS,
  U,
  USDT,
  USDT_TO_DEPOSIT,
  U_TO_DEPOSIT,
  U_TO_SWAP,
  VHU,
  VHUSDT,
  VHUSDT_SPEED,
  VHU_SPEED,
} from "../../vips/vip-685/bscmainnet";
import PLP_ABI from "./abi/PrimeLiquidityProvider.json";
import PRIME_ABI from "./abi/PrimeV2.json";

const FORK_BLOCK = 136971724;
const PRIME = "0x059EabA8676b03e4e8f009eFb7F587C28450F50f";
const USDT_WHALE = "0xF977814e90dA44bFA03b6295A0616a897441aceC";
const OLD_VHUSDT_SPEED = "7585677102538527101188";
const OLD_VHU_SPEED = "1900947462626257303479";
const ERC20_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function transfer(address,uint256) returns (bool)",
];
const HUB_ABI = [
  ...ERC20_ABI,
  "function convertToAssets(uint256) view returns (uint256)",
  "function deposit(uint256,address) returns (uint256)",
];
const FEED_ABI = [
  "function description() view returns (string)",
  "function decimals() view returns (uint8)",
  "function latestRoundData() view returns (uint80,int256,uint256,uint256,uint80)",
];
const CHAINLINK_ORACLE_ABI = [
  "function tokenConfigs(address) view returns (address asset, address feed, uint256 maxStalePeriod)",
];
const RESILIENT_ORACLE_ABI = ["function getPrice(address) view returns (uint256)"];
const COMPTROLLER_ABI = [
  "function supplyCaps(address) view returns (uint256)",
  "function borrowCaps(address) view returns (uint256)",
  "event NewSupplyCap(address indexed vToken, uint256 newSupplyCap)",
  "event NewBorrowCap(address indexed vToken, uint256 newBorrowCap)",
];
const { parseEther } = ethers.utils;

// Feed answer scaled to 18 decimals.
const feedPrice = async (address: string) => {
  const feed = new Contract(address, FEED_ABI, ethers.provider);
  const [, answer] = await feed.latestRoundData();
  return BigNumber.from(answer).mul(BigNumber.from(10).pow(18 - (await feed.decimals())));
};

forking(FORK_BLOCK, async () => {
  const proposal = await vip685();
  const plp = new Contract(PLP, PLP_ABI, ethers.provider);
  const prime = new Contract(PRIME, PRIME_ABI, ethers.provider);
  const usdt = new Contract(USDT, ERC20_ABI, ethers.provider);
  const u = new Contract(U, ERC20_ABI, ethers.provider);
  const vhUsdt = new Contract(VHUSDT, HUB_ABI, ethers.provider);
  const vhU = new Contract(VHU, HUB_ABI, ethers.provider);
  let usdtBefore: BigNumber;
  let uBefore: BigNumber;
  let recipientBefore: BigNumber;
  let tlUsdtBefore: BigNumber;
  let tlUBefore: BigNumber;
  let vhUsdtBefore: BigNumber;
  let vhUBefore: BigNumber;
  const resilientOracle = new Contract(
    NETWORK_ADDRESSES.bscmainnet.RESILIENT_ORACLE,
    RESILIENT_ORACLE_ABI,
    ethers.provider,
  );
  const comptroller = new Contract(COMPTROLLER, COMPTROLLER_ABI, ethers.provider);
  const svrAssets = [...new Set(SVR_FEEDS.map(f => f.asset))];
  const untouchedCaps: Record<string, { supply: BigNumber; borrow: BigNumber }> = {};
  const pricesBefore: Record<string, BigNumber> = {};

  before(async () => {
    for (const asset of svrAssets) {
      pricesBefore[asset] = await resilientOracle.getPrice(asset);
    }
    // Pins only feeds that would go stale during the governance warp; throws if an SVR feed cannot price.
    for (const { oracle, asset, svrFeed, maxStalePeriod } of SVR_FEEDS) {
      await pinOracleFeedPrice(oracle, { asset, feed: svrFeed, maxStalePeriod });
    }
    // pinOnly keeps the SVR assets' stale windows so the post-VIP maxStalePeriod check stays meaningful.
    await bypassStalePrices([USDT, U, VHUSDT, VHU], { pinOnly: svrAssets });
    usdtBefore = await usdt.balanceOf(PLP);
    uBefore = await u.balanceOf(PLP);
    recipientBefore = await u.balanceOf(DEV_RECIPIENT);
    tlUsdtBefore = await usdt.balanceOf(NORMAL_TIMELOCK);
    tlUBefore = await u.balanceOf(NORMAL_TIMELOCK);
    vhUsdtBefore = await vhUsdt.balanceOf(PLP);
    vhUBefore = await vhU.balanceOf(PLP);
  });

  describe("Pre-VIP", () => {
    it("has the listed Core caps, with 18-decimal underlyings", async () => {
      for (const { symbol, vToken, supply, borrow } of CAP_CHANGES) {
        const vTokenContract = new Contract(
          vToken,
          ["function underlying() view returns (address)", "function symbol() view returns (string)"],
          ethers.provider,
        );
        expect(await vTokenContract.symbol()).to.equal(`v${symbol === "BTCB" ? "BTC" : symbol}`);
        if (symbol !== "BNB") {
          const underlying = new Contract(
            await vTokenContract.underlying(),
            ["function decimals() view returns (uint8)"],
            ethers.provider,
          );
          expect(await underlying.decimals()).to.equal(18);
        }
        const supplyCap = await comptroller.supplyCaps(vToken);
        const borrowCap = await comptroller.borrowCaps(vToken);
        if (supply) expect(supplyCap).to.equal(parseEther(supply.old));
        if (borrow) expect(borrowCap).to.equal(parseEther(borrow.old));
        untouchedCaps[vToken] = { supply: supplyCap, borrow: borrowCap };
      }
    });

    it("uses the current standard feeds with the listed stale periods", async () => {
      for (const { oracle, asset, oldFeed, maxStalePeriod } of SVR_FEEDS) {
        const config = await new Contract(oracle, CHAINLINK_ORACLE_ABI, ethers.provider).tokenConfigs(asset);
        expect(config.feed).to.equal(oldFeed);
        expect(config.maxStalePeriod).to.equal(maxStalePeriod);
      }
    });

    it("has SVR feeds for the same pairs, with 18 decimals and prices within 0.5%", async () => {
      for (const { oldFeed, svrFeed } of SVR_FEEDS) {
        const oldF = new Contract(oldFeed, FEED_ABI, ethers.provider);
        const svrF = new Contract(svrFeed, FEED_ABI, ethers.provider);
        expect(await svrF.description()).to.equal(await oldF.description());
        expect(await svrF.decimals()).to.equal(18);
        const oldPrice = await feedPrice(oldFeed);
        expect(await feedPrice(svrFeed)).to.be.closeTo(oldPrice, oldPrice.div(200));
      }
    });

    it("has idle USDT and U in the PLP, enough for both deposits and the conversion sweep", async () => {
      for (const asset of [USDT, U]) {
        expect(await plp.tokenDistributionSpeeds(asset)).to.equal(0);
        expect(await plp.tokenAmountAccrued(asset)).to.equal(0);
      }
      expect(usdtBefore).to.be.gte(USDT_TO_DEPOSIT);
      expect(uBefore).to.be.gte(U_TO_DEPOSIT.add(U_TO_SWAP));
    });

    it("pays the November share speeds", async () => {
      expect(await plp.tokenDistributionSpeeds(VHUSDT)).to.equal(OLD_VHUSDT_SPEED);
      expect(await plp.tokenDistributionSpeeds(VHU)).to.equal(OLD_VHU_SPEED);
    });

    it("prices the monthly share budgets at 83.2K USDT and 20.8K U", async () => {
      expect(MONTHLY_VHUSDT.sub(VHUSDT_SPEED.mul(BLOCKS_PER_MONTH))).to.be.lt(BLOCKS_PER_MONTH);
      expect(MONTHLY_VHU.sub(VHU_SPEED.mul(BLOCKS_PER_MONTH))).to.be.lt(BLOCKS_PER_MONTH);
      expect(await vhUsdt.convertToAssets(MONTHLY_VHUSDT)).to.be.closeTo(parseEther("83200"), parseEther("1"));
      expect(await vhU.convertToAssets(MONTHLY_VHU)).to.be.closeTo(parseEther("20800"), parseEther("1"));
    });
  });

  testVip("VIP-685 Chainlink SVR feeds, Core Pool caps and December Prime rewards", proposal, {
    callbackAfterExecution: async tx => {
      await expect(tx).to.emit(plp, "SweepToken").withArgs(U, DEV_RECIPIENT, U_TO_SWAP);
      for (const { vToken, supply, borrow } of CAP_CHANGES) {
        if (supply) await expect(tx).to.emit(comptroller, "NewSupplyCap").withArgs(vToken, parseEther(supply.new));
        if (borrow) await expect(tx).to.emit(comptroller, "NewBorrowCap").withArgs(vToken, parseEther(borrow.new));
      }
      await expect(tx).to.emit(plp, "TokenDistributionSpeedUpdated").withArgs(VHUSDT, OLD_VHUSDT_SPEED, VHUSDT_SPEED);
      await expect(tx).to.emit(plp, "TokenDistributionSpeedUpdated").withArgs(VHU, OLD_VHU_SPEED, VHU_SPEED);
    },
  });

  describe("Post-VIP", () => {
    it("sets the new Core caps and leaves the unlisted sides unchanged", async () => {
      for (const { vToken, supply, borrow } of CAP_CHANGES) {
        expect(await comptroller.supplyCaps(vToken)).to.equal(
          supply ? parseEther(supply.new) : untouchedCaps[vToken].supply,
        );
        expect(await comptroller.borrowCaps(vToken)).to.equal(
          borrow ? parseEther(borrow.new) : untouchedCaps[vToken].borrow,
        );
      }
    });

    it("points each asset to its SVR feed with an unchanged stale period", async () => {
      for (const { oracle, asset, svrFeed, maxStalePeriod } of SVR_FEEDS) {
        const config = await new Contract(oracle, CHAINLINK_ORACLE_ABI, ethers.provider).tokenConfigs(asset);
        expect(config.feed.toLowerCase()).to.equal(svrFeed.toLowerCase());
        expect(config.maxStalePeriod).to.equal(maxStalePeriod);
      }
    });

    it("keeps ResilientOracle prices within 0.5% of the pre-VIP prices", async () => {
      for (const asset of svrAssets) {
        const before = pricesBefore[asset];
        expect(await resilientOracle.getPrice(asset)).to.be.closeTo(before, before.div(200));
      }
    });

    it("moves only the specified amounts and leaves no timelock balances or allowances", async () => {
      expect(usdtBefore.sub(await usdt.balanceOf(PLP))).to.equal(USDT_TO_DEPOSIT);
      expect(uBefore.sub(await u.balanceOf(PLP))).to.equal(U_TO_DEPOSIT.add(U_TO_SWAP));
      expect((await u.balanceOf(DEV_RECIPIENT)).sub(recipientBefore)).to.equal(U_TO_SWAP);
      expect(await usdt.balanceOf(NORMAL_TIMELOCK)).to.equal(tlUsdtBefore);
      expect(await u.balanceOf(NORMAL_TIMELOCK)).to.equal(tlUBefore);
      expect(await usdt.allowance(NORMAL_TIMELOCK, VHUSDT)).to.equal(0);
      expect(await u.allowance(NORMAL_TIMELOCK, VHU)).to.equal(0);
    });

    it("sets the new speeds without touching USDT/U rewards or Prime markets", async () => {
      expect(await plp.tokenDistributionSpeeds(VHUSDT)).to.equal(VHUSDT_SPEED);
      expect(await plp.tokenDistributionSpeeds(VHU)).to.equal(VHU_SPEED);
      expect(await plp.tokenDistributionSpeeds(USDT)).to.equal(0);
      expect(await plp.tokenDistributionSpeeds(U)).to.equal(0);
      for (const hub of [VHUSDT, VHU]) {
        expect(await plp.getEffectiveDistributionSpeed(hub)).to.be.gt(0);
      }
      expect(await prime.pendingScoreUpdates()).to.equal(0);
    });

    it("adds the deposited shares to the PLP and fully funds the vhU month", async () => {
      expect(await vhUsdt.balanceOf(PLP)).to.be.gt(vhUsdtBefore);
      expect(await vhU.balanceOf(PLP)).to.be.gt(vhUBefore);
      const freeVhU = (await vhU.balanceOf(PLP)).sub(await plp.tokenAmountAccrued(VHU));
      expect(freeVhU).to.be.gte(VHU_SPEED.mul(BLOCKS_PER_MONTH));
    });

    it("fully funds the vhUSDT month once the conversion proceeds are deposited into the Hub", async () => {
      // Simulates 1:1 conversion proceeds only. No DEX execution or quote is claimed.
      const recipient = await initMainnetUser(DEV_RECIPIENT, parseEther("1"));
      const whale = await initMainnetUser(USDT_WHALE, parseEther("1"));
      await usdt.connect(whale).transfer(DEV_RECIPIENT, U_TO_SWAP);
      await usdt.connect(recipient).approve(VHUSDT, U_TO_SWAP);
      await vhUsdt.connect(recipient).deposit(U_TO_SWAP, PLP);
      const freeVhUsdt = (await vhUsdt.balanceOf(PLP)).sub(await plp.tokenAmountAccrued(VHUSDT));
      expect(freeVhUsdt).to.be.gte(VHUSDT_SPEED.mul(BLOCKS_PER_MONTH));
    });
  });
});
