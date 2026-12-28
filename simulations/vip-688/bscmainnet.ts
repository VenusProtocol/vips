import { TransactionResponse } from "@ethersproject/providers";
import ACCESS_CONTROL_MANAGER from "@venusprotocol/governance-contracts/artifacts/contracts/Governance/AccessControlManager.sol/AccessControlManager.json";
import ASBNB_ORACLE from "@venusprotocol/oracle/artifacts/contracts/oracles/AsBNBOracle.sol/AsBNBOracle.json";
import SLISBNB_ORACLE from "@venusprotocol/oracle/artifacts/contracts/oracles/SlisBNBOracle.sol/SlisBNBOracle.json";
import WBETH_ORACLE from "@venusprotocol/oracle/artifacts/contracts/oracles/WBETHOracle.sol/WBETHOracle.json";
import { expect } from "chai";
import { BigNumber, Contract } from "ethers";
import { parseUnits } from "ethers/lib/utils";
import { ethers } from "hardhat";
import { NETWORK_ADDRESSES, ORACLE_BNB } from "src/networkAddresses";
import { expectEvents, initMainnetUser } from "src/utils";
import { forking, testVip } from "src/vip-framework";
import { bypassStalePrices, pinOracleFeedPrice } from "src/vip-framework/oracleStaleness";

import vip688, {
  ASBNB,
  ASBNB_REDSTONE_ORACLE,
  ETH,
  FALLBACK_ORACLES,
  FALLBACK_ROLE,
  FINANCE_RECIPIENT,
  NEW_XVS_VAULT_SPEED,
  SLISBNB,
  SLISBNB_REDSTONE_ORACLE,
  SLISBNB_STAKE_MANAGER,
  USDC,
  USDC_TO_RECIPIENT,
  USDT,
  USDT_TO_RECIPIENT,
  VHUSDC,
  VHUSDC_TO_REDEEM,
  VHUSDT,
  VHUSDT_TO_REDEEM,
  WBETH,
  WBETH_REDSTONE_ORACLE,
  XVS_FUND_AMOUNT,
  XVS_GRANT_AMOUNT,
  XVS_STORE,
  XVS_VAULT_TREASURY,
} from "../../vips/vip-688/bscmainnet";
import CHAINLINK_ORACLE_ABI from "./abi/ChainlinkOracle.json";
import CORRELATED_TOKEN_ORACLE_ABI from "./abi/CorrelatedTokenOracle.json";
import ERC20_ABI from "./abi/ERC20.json";
import HUB_ABI from "./abi/Hub.json";
import RESILIENT_ORACLE_ABI from "./abi/ResilientOracle.json";
import VTREASURY_ABI from "./abi/VTreasury.json";
import XVS_ABI from "./abi/XVS.json";
import XVS_VAULT_ABI from "./abi/XVSVault.json";
import XVS_VAULT_TREASURY_ABI from "./abi/XVSVaultTreasury.json";

const { bscmainnet } = NETWORK_ADDRESSES;

// Speed set by VIP-641: 535 XVS/day at 192,000 blocks/day.
const OLD_XVS_VAULT_SPEED = parseUnits("0.002786458333333333", 18);

// An active staker (~28,432 XVS staked) whose claim hit the empty XVS Store and left a recorded debt.
const DEBT_HOLDER = "0x3ddd089f51a5471ae7c17b9f519146a4f7bde1ad";

const TREASURY_LEGS = [
  { name: "USDT", asset: USDT, hub: VHUSDT, shares: VHUSDT_TO_REDEEM, amount: USDT_TO_RECIPIENT },
  { name: "USDC", asset: USDC, hub: VHUSDC, shares: VHUSDC_TO_REDEEM, amount: USDC_TO_RECIPIENT },
];

const MAIN_ROLE = 0;
const PIVOT_ROLE = 1;
const FALLBACK_ASSETS = FALLBACK_ORACLES.map(({ asset }) => asset);

// How each fallback oracle must be wired: constructor head args, correlated token, underlying token, USD oracle.
const FALLBACK_DEPLOYMENTS = [
  {
    address: WBETH_REDSTONE_ORACLE,
    artifact: WBETH_ORACLE,
    head: [WBETH, ETH],
    correlated: WBETH,
    underlying: ETH,
    usdOracle: bscmainnet.REDSTONE_ORACLE,
  },
  {
    address: SLISBNB_REDSTONE_ORACLE,
    artifact: SLISBNB_ORACLE,
    head: [SLISBNB_STAKE_MANAGER, SLISBNB],
    correlated: SLISBNB,
    underlying: ORACLE_BNB,
    usdOracle: bscmainnet.REDSTONE_ORACLE,
  },
  {
    address: ASBNB_REDSTONE_ORACLE,
    artifact: ASBNB_ORACLE,
    head: [ASBNB, SLISBNB],
    correlated: ASBNB,
    underlying: SLISBNB,
    usdOracle: SLISBNB_REDSTONE_ORACLE,
  },
];

// Until SC deploys the fallback oracles, deploy each on the fork and put its runtime code at the VIP's address.
// These oracles keep no non-zero storage (no growth-rate cap), so the copy behaves exactly like the real deployment.
// Once they are deployed and the fork block is after the deployment, this is a no-op and the tests check the real contracts.
const ensureFallbackOraclesExist = async () => {
  const [deployer] = await ethers.getSigners();
  for (const { address, artifact, head, usdOracle } of FALLBACK_DEPLOYMENTS) {
    if ((await ethers.provider.getCode(address)) !== "0x") continue;
    const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, deployer);
    const oracle = await factory.deploy(...head, usdOracle, 0, 0, 0, 0, bscmainnet.ACCESS_CONTROL_MANAGER, 0);
    await oracle.deployed();
    await ethers.provider.send("hardhat_setCode", [address, await ethers.provider.getCode(oracle.address)]);
  }
};

// Runs `fn`, then rolls the chain back.
const inSnapshot = async (fn: () => Promise<void>) => {
  const snapshot = await ethers.provider.send("evm_snapshot", []);
  try {
    await fn();
  } finally {
    await ethers.provider.send("evm_revert", [snapshot]);
  }
};

// Sets the Atlas pivot price of `assets` 10% above their current price, as when Atlas stalled on 4 December 2026.
// Reads every price first: once slisBNB's pivot moves, asBNB (priced through slisBNB) may have no price pre-VIP.
const movePivotPrices = async (assets: string[]) => {
  const resilientOracle = await ethers.getContractAt(RESILIENT_ORACLE_ABI, bscmainnet.RESILIENT_ORACLE);
  const prices = await Promise.all(assets.map(asset => resilientOracle.getPrice(asset)));
  const timelock = await initMainnetUser(bscmainnet.NORMAL_TIMELOCK, ethers.utils.parseEther("1"));
  const acm = new ethers.Contract(bscmainnet.ACCESS_CONTROL_MANAGER, ACCESS_CONTROL_MANAGER.abi, timelock);
  await acm.giveCallPermission(bscmainnet.ATLAS_ORACLE, "setDirectPrice(address,uint256)", timelock.address);
  const atlas = new ethers.Contract(bscmainnet.ATLAS_ORACLE, CHAINLINK_ORACLE_ABI, timelock);
  for (const [i, asset] of assets.entries()) {
    // All three assets have 18 decimals, so the direct price is the getPrice value.
    await atlas.setDirectPrice(asset, prices[i].mul(110).div(100));
  }
};

type LegState = {
  asset: Contract;
  hub: Contract;
  treasuryAsset: BigNumber;
  treasuryShares: BigNumber;
  recipientAsset: BigNumber;
  timelockAsset: BigNumber;
  timelockShares: BigNumber;
  redeemPreview: BigNumber;
};

forking(141951500, async () => {
  let xvs: Contract;
  let xvsVault: Contract;

  let treasuryXvsBefore: BigNumber;
  let storeXvsBefore: BigNumber;
  let unitrollerXvsBefore: BigNumber;
  let holderDebtBefore: BigNumber;
  const legs: Record<string, LegState> = {};
  let resilientOracle: Contract;
  const mainOracleBefore: Record<string, string> = {};

  before(async () => {
    xvs = await ethers.getContractAt(XVS_ABI, bscmainnet.XVS);
    xvsVault = await ethers.getContractAt(XVS_VAULT_ABI, bscmainnet.XVS_VAULT_PROXY);

    treasuryXvsBefore = await xvs.balanceOf(XVS_VAULT_TREASURY);
    storeXvsBefore = await xvs.balanceOf(XVS_STORE);
    unitrollerXvsBefore = await xvs.balanceOf(bscmainnet.UNITROLLER);
    holderDebtBefore = await xvsVault.pendingRewardTransfers(bscmainnet.XVS, DEBT_HOLDER);

    for (const leg of TREASURY_LEGS) {
      const asset = await ethers.getContractAt(ERC20_ABI, leg.asset);
      const hub = await ethers.getContractAt(HUB_ABI, leg.hub);
      legs[leg.name] = {
        asset,
        hub,
        treasuryAsset: await asset.balanceOf(bscmainnet.VTREASURY),
        treasuryShares: await hub.balanceOf(bscmainnet.VTREASURY),
        recipientAsset: await asset.balanceOf(FINANCE_RECIPIENT),
        timelockAsset: await asset.balanceOf(bscmainnet.NORMAL_TIMELOCK),
        timelockShares: await hub.balanceOf(bscmainnet.NORMAL_TIMELOCK),
        redeemPreview: await hub.previewRedeem(leg.shares),
      };
    }

    resilientOracle = await ethers.getContractAt(RESILIENT_ORACLE_ABI, bscmainnet.RESILIENT_ORACLE);
    await ensureFallbackOraclesExist();
    // Keep every feed behind the three assets, and the RedStone legs the fallbacks read, fresh across the VIP's warp.
    await bypassStalePrices(FALLBACK_ASSETS);
    await pinOracleFeedPrice(bscmainnet.REDSTONE_ORACLE, { asset: ETH });
    await pinOracleFeedPrice(bscmainnet.REDSTONE_ORACLE, { asset: ORACLE_BNB });
    for (const asset of FALLBACK_ASSETS) {
      mainOracleBefore[asset] = (await resilientOracle.getTokenConfig(asset)).oracles[MAIN_ROLE];
    }
  });

  describe("Pre-VIP state: fallback oracles", () => {
    for (const { symbol, asset } of FALLBACK_ORACLES) {
      it(`${symbol} has no fallback oracle`, async () => {
        const { oracles, enableFlagsForOracles } = await resilientOracle.getTokenConfig(asset);
        expect(oracles[FALLBACK_ROLE]).to.equal(ethers.constants.AddressZero);
        expect(enableFlagsForOracles[FALLBACK_ROLE]).to.equal(false);
      });
    }

    for (const { address, correlated, underlying, usdOracle } of FALLBACK_DEPLOYMENTS) {
      it(`fallback oracle ${address} prices ${correlated} from ${usdOracle}, without a cap`, async () => {
        const oracle = new ethers.Contract(address, CORRELATED_TOKEN_ORACLE_ABI, ethers.provider);
        expect(await oracle.CORRELATED_TOKEN()).to.equal(ethers.utils.getAddress(correlated));
        expect(await oracle.UNDERLYING_TOKEN()).to.equal(ethers.utils.getAddress(underlying));
        expect(await oracle.RESILIENT_ORACLE()).to.equal(ethers.utils.getAddress(usdOracle));
        expect(await oracle.ACCESS_CONTROL_MANAGER()).to.equal(bscmainnet.ACCESS_CONTROL_MANAGER);
        expect(await oracle.snapshotInterval()).to.equal(0);
        expect(await oracle.growthRatePerSecond()).to.equal(0);
      });
    }

    for (const { symbol, asset, oracle } of FALLBACK_ORACLES) {
      it(`${symbol} fallback price is within 1% of the current price`, async () => {
        const fallbackPrice = await new ethers.Contract(oracle, CORRELATED_TOKEN_ORACLE_ABI, ethers.provider).getPrice(
          asset,
        );
        const price = await resilientOracle.getPrice(asset);
        expect(fallbackPrice).to.be.closeTo(price, price.div(100));
      });
    }

    it("a 10% pivot move leaves all three assets without a price", async () => {
      await inSnapshot(async () => {
        await movePivotPrices(FALLBACK_ASSETS);
        for (const asset of FALLBACK_ASSETS) {
          await expect(resilientOracle.getPrice(asset)).to.be.revertedWith("invalid resilient oracle price");
        }
      });
    });
  });

  describe("Pre-VIP state: XVS Vault", () => {
    it("XVS Store is empty", async () => {
      expect(storeXvsBefore).to.equal(0);
    });

    it("XVS_FUND_AMOUNT equals the treasury's full XVS balance", async () => {
      expect(treasuryXvsBefore).to.equal(XVS_FUND_AMOUNT);
    });

    it("XVS Vault speed is still the VIP-641 value", async () => {
      expect(await xvsVault.rewardTokenAmountsPerBlockOrSecond(bscmainnet.XVS)).to.equal(OLD_XVS_VAULT_SPEED);
    });

    it("Comptroller holds at least XVS_GRANT_AMOUNT of XVS", async () => {
      expect(unitrollerXvsBefore).to.be.gte(XVS_GRANT_AMOUNT);
    });

    it("the debt holder has a recorded reward debt", async () => {
      expect(holderDebtBefore).to.be.gt(0);
    });
  });

  describe("Pre-VIP state: Treasury withdrawal", () => {
    for (const leg of TREASURY_LEGS) {
      it(`Treasury holds the ${leg.name} Hub shares to redeem`, async () => {
        expect(legs[leg.name].treasuryShares).to.be.gte(leg.shares);
      });

      // withdrawTreasuryBEP20 clamps silently instead of reverting, so this is the guard.
      it(`Treasury liquid ${leg.name} plus the redemption covers the 700,000 transfer`, async () => {
        const s = legs[leg.name];
        expect(s.treasuryAsset.add(s.redeemPreview)).to.be.gte(leg.amount);
      });

      it(`${leg.name} Hub is not paused`, async () => {
        expect(await legs[leg.name].hub.hubPaused()).to.equal(false);
      });
    }
  });

  testVip("VIP-688 XVS Vault, LST fallback oracles and Treasury withdrawal", await vip688(), {
    callbackAfterExecution: async (txResponse: TransactionResponse) => {
      await expectEvents(txResponse, [XVS_VAULT_TREASURY_ABI], ["FundsTransferredToXVSStore"], [1]);
      await expectEvents(txResponse, [XVS_VAULT_ABI], ["RewardAmountUpdated"], [1]);
      await expectEvents(txResponse, [VTREASURY_ABI], ["WithdrawTreasuryBEP20"], [4]);
      await expectEvents(txResponse, [HUB_ABI], ["Withdraw"], [2]);
      await expectEvents(txResponse, [RESILIENT_ORACLE_ABI], ["OracleSet", "OracleEnabled"], [3, 3]);
    },
  });

  describe("Post-VIP state: XVS Vault", () => {
    it("drains the treasury and funds the XVS Store with the residual and the grant", async () => {
      expect(await xvs.balanceOf(XVS_VAULT_TREASURY)).to.equal(0);
      expect(unitrollerXvsBefore.sub(await xvs.balanceOf(bscmainnet.UNITROLLER))).to.equal(XVS_GRANT_AMOUNT);
      expect(await xvs.balanceOf(XVS_STORE)).to.equal(storeXvsBefore.add(XVS_FUND_AMOUNT).add(XVS_GRANT_AMOUNT));
    });

    it("sets the XVS Vault speed to 308.7 XVS/day", async () => {
      expect(await xvsVault.rewardTokenAmountsPerBlockOrSecond(bscmainnet.XVS)).to.equal(NEW_XVS_VAULT_SPEED);
    });

    it("a claim pays the recorded debt in full and clears it", async () => {
      const holder = await initMainnetUser(DEBT_HOLDER, ethers.utils.parseEther("1"));
      const pending = await xvsVault.pendingReward(bscmainnet.XVS, 0, DEBT_HOLDER);
      const balanceBefore = await xvs.balanceOf(DEBT_HOLDER);

      await xvsVault.connect(holder).claim(DEBT_HOLDER, bscmainnet.XVS, 0);

      expect(await xvsVault.pendingRewardTransfers(bscmainnet.XVS, DEBT_HOLDER)).to.equal(0);
      // Paid at least the debt plus the rewards accrued up to the claim block.
      expect((await xvs.balanceOf(DEBT_HOLDER)).sub(balanceBefore)).to.be.gte(holderDebtBefore.add(pending));
    });
  });
  describe("Post-VIP state: fallback oracles", () => {
    for (const { symbol, asset, oracle } of FALLBACK_ORACLES) {
      it(`${symbol} has the RedStone-based fallback set and enabled, main and pivot unchanged`, async () => {
        const { oracles, enableFlagsForOracles } = await resilientOracle.getTokenConfig(asset);
        expect(oracles[MAIN_ROLE]).to.equal(mainOracleBefore[asset]);
        expect(oracles[PIVOT_ROLE]).to.equal(bscmainnet.ATLAS_ORACLE);
        expect(oracles[FALLBACK_ROLE]).to.equal(ethers.utils.getAddress(oracle));
        expect(enableFlagsForOracles).to.deep.equal([true, true, true]);
      });

      it(`${symbol} is still priced by its main oracle`, async () => {
        const main = new ethers.Contract(mainOracleBefore[asset], CORRELATED_TOKEN_ORACLE_ABI, ethers.provider);
        expect(await resilientOracle.getPrice(asset)).to.equal(await main.getPrice(asset));
      });
    }

    it("with the pivot 10% off, each asset gets its main price (main agrees with fallback)", async () => {
      await inSnapshot(async () => {
        await movePivotPrices(FALLBACK_ASSETS);
        for (const asset of FALLBACK_ASSETS) {
          const main = new ethers.Contract(mainOracleBefore[asset], CORRELATED_TOKEN_ORACLE_ABI, ethers.provider);
          expect(await resilientOracle.getPrice(asset)).to.equal(await main.getPrice(asset));
        }
      });
    });

    it("if the main oracle fails, each asset gets its fallback price (fallback agrees with pivot)", async () => {
      await inSnapshot(async () => {
        const timelock = await initMainnetUser(bscmainnet.NORMAL_TIMELOCK, ethers.utils.parseEther("1"));
        const reverting = ethers.Wallet.createRandom().address;
        await ethers.provider.send("hardhat_setCode", [reverting, "0xfe"]);
        for (const { asset, oracle } of FALLBACK_ORACLES) {
          await resilientOracle.connect(timelock).setOracle(asset, reverting, MAIN_ROLE);
          const fallbackPrice = await new ethers.Contract(
            oracle,
            CORRELATED_TOKEN_ORACLE_ABI,
            ethers.provider,
          ).getPrice(asset);
          expect(await resilientOracle.getPrice(asset)).to.equal(fallbackPrice);
        }
      });
    });
  });

  describe("Post-VIP state: Treasury withdrawal", () => {
    for (const leg of TREASURY_LEGS) {
      it(`recipient received exactly 700,000 ${leg.name}`, async () => {
        const s = legs[leg.name];
        expect((await s.asset.balanceOf(FINANCE_RECIPIENT)).sub(s.recipientAsset)).to.equal(leg.amount);
      });

      it(`Treasury ${leg.name} Hub shares fell by exactly the redeemed shares`, async () => {
        const s = legs[leg.name];
        expect(s.treasuryShares.sub(await s.hub.balanceOf(bscmainnet.VTREASURY))).to.equal(leg.shares);
      });

      it(`${leg.name} redemption proceeds went to the Treasury, which kept the surplus`, async () => {
        const s = legs[leg.name];
        const after = await s.asset.balanceOf(bscmainnet.VTREASURY);
        // after = before + redeemed - 700,000; with zero Hub fees the share price does not fall without a loss.
        expect(after.add(leg.amount).sub(s.treasuryAsset)).to.be.gte(s.redeemPreview);
        expect(after).to.be.gt(0);
      });

      it(`Normal Timelock keeps no ${leg.name} or ${leg.name} Hub shares from this VIP`, async () => {
        const s = legs[leg.name];
        expect(await s.asset.balanceOf(bscmainnet.NORMAL_TIMELOCK)).to.equal(s.timelockAsset);
        expect(await s.hub.balanceOf(bscmainnet.NORMAL_TIMELOCK)).to.equal(s.timelockShares);
      });
    }
  });
});
