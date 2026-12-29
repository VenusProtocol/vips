import { SnapshotRestorer, takeSnapshot, time } from "@nomicfoundation/hardhat-network-helpers";
import { expect } from "chai";
import { Contract } from "ethers";
import { parseEther, parseUnits } from "ethers/lib/utils";
import { ethers } from "hardhat";
import { NETWORK_ADDRESSES } from "src/networkAddresses";
import { expectEvents, initMainnetUser } from "src/utils";
import { forking, testVip } from "src/vip-framework";
import { bypassStalePrices } from "src/vip-framework/oracleStaleness";

import { SWAP_HELPER } from "../../vips/vip-576/bscmainnet";
import vip687, {
  ACCESS_CONTROL_MANAGER,
  BTCB,
  ETH,
  FEE_RATE_BPS,
  KEEPERS,
  MAX_ORACLE_DEVIATION_BPS,
  MIN_AMOUNT_PER_BUY,
  PAIRS,
  SMART_DCA,
  U,
  USDC,
  USDT,
  WBNB,
} from "../../vips/vip-687/bscmainnet";
import ACM_ABI from "./abi/AccessControlManager.json";
import SMART_DCA_ABI from "./abi/SmartDCA.json";
import SWAP_QUOTES from "./swapQuotes.json";

// The block swapQuotes.json was fetched at: a quote only holds against the pool state it was priced on
const BLOCK_NUMBER = 141171380;

// Holds over 100M USDT on BNB Chain, and enough BTCB and ETH for the forceBuy tests
const USDT_HOLDER = "0xF977814e90dA44bFA03b6295A0616a897441aceC";

const STABLE_SIDE = 0;
const ASSET_SIDE = 1;

const TOKEN_ABI = [
  "function approve(address, uint256) returns (bool)",
  "function balanceOf(address) view returns (uint256)",
  "function transfer(address, uint256) returns (bool)",
  "function deposit() payable", // WBNB only
];
const VTOKEN_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function exchangeRateStored() view returns (uint256)",
];
const SWAP_HELPER_ABI = [
  "function multicall(bytes[] calls, uint256 deadline, bytes32 salt, bytes signature)",
  "function owner() view returns (address)",
  "function setBackendSigner(address)",
];
const ORACLE_ABI = ["function getPrice(address) view returns (uint256)"];

// Written out here instead of imported from the VIP, so a wrong list in the VIP fails the tests
const PCS_AGGREGATOR = "0x2f68417A18dA681589F4eA64B9Cc9839209acfF7";
const NORMAL_TIMELOCK = "0x939bD8d64c0A9583A7Dcea9933f7b21697ab6396";
const GUARDIAN = "0x1C2CAc6ec528c20800B2fe734820D87b581eAA6B";
const OPERATOR = "0x83f426233B358A36953F6951161E76FB7c866a7A";
const ONE_SIGN_PAUSER = "0xCCa5a587eBDBe80f23c8610F2e53B03158e62948";

// Every ACM-checked SmartDCA function, and the accounts that hold it after the VIP
const EXPECTED_HOLDERS: Record<string, string[]> = {
  "addPair(address,address,uint8,address,uint8,address)": [NORMAL_TIMELOCK, GUARDIAN],
  "setYieldSource(uint32,uint8,uint8,address)": [NORMAL_TIMELOCK, GUARDIAN],
  "setPairEnabled(uint32,bool)": [NORMAL_TIMELOCK, GUARDIAN],
  "setPairPaused(uint32,bool)": [NORMAL_TIMELOCK, GUARDIAN, ONE_SIGN_PAUSER],
  "setMinAmountPerBuy(address,uint256)": [NORMAL_TIMELOCK, GUARDIAN],
  "setBuyBounds(uint8,uint8)": [NORMAL_TIMELOCK, GUARDIAN],
  "setMaxSlippage(uint16)": [NORMAL_TIMELOCK, GUARDIAN, OPERATOR],
  "setMaxOracleDeviation(uint16)": [NORMAL_TIMELOCK, GUARDIAN],
  "setForceBuyMaxDeviation(uint16)": [NORMAL_TIMELOCK, GUARDIAN],
  "setFeeRate(uint16)": [NORMAL_TIMELOCK, GUARDIAN, OPERATOR],
  "setKeeper(address,bool)": [NORMAL_TIMELOCK, GUARDIAN],
  "setAllowedRouter(address,bool)": [NORMAL_TIMELOCK, GUARDIAN],
  "sweepToken(address,address)": [NORMAL_TIMELOCK, GUARDIAN],
  "pause()": [NORMAL_TIMELOCK, GUARDIAN, ONE_SIGN_PAUSER],
  "unpause()": [NORMAL_TIMELOCK, GUARDIAN],
  "setSwapHelper(address)": [NORMAL_TIMELOCK],
  "setMaxFeeRate(uint16)": [NORMAL_TIMELOCK],
  "setReserve(address)": [NORMAL_TIMELOCK],
  "forceBuy(uint32,uint256,uint256)": [GUARDIAN, OPERATOR],
};
const ACCOUNTS = [NORMAL_TIMELOCK, GUARDIAN, OPERATOR, ONE_SIGN_PAUSER];
const GRANT_COUNT = 39;

// `isAllowedToCall` keys the role on msg.sender, so it is asked from SmartDCA's own address
const isAllowed = async (account: string, signature: string): Promise<boolean> => {
  const acm = new ethers.utils.Interface(ACM_ABI);
  const data = acm.encodeFunctionData("isAllowedToCall", [account, signature]);
  const result = await ethers.provider.call({ to: ACCESS_CONTROL_MANAGER, data, from: SMART_DCA });
  return acm.decodeFunctionResult("isAllowedToCall", result)[0];
};

// The API signs its quotes for chain id 56, but the fork runs under Hardhat's own chain id, so SwapHelper rejects
// them. Signs the same calls again with a test key, and makes that key SwapHelper's backend signer.
const signForFork = async (swapData: string): Promise<string> => {
  const swapHelper = new Contract(SWAP_HELPER, SWAP_HELPER_ABI, ethers.provider);
  const signer = ethers.Wallet.createRandom();
  const owner = await initMainnetUser(await swapHelper.owner(), parseEther("1"));
  await swapHelper.connect(owner).setBackendSigner(signer.address);

  const { calls, deadline, salt } = swapHelper.interface.decodeFunctionData("multicall", swapData);
  const { chainId } = await ethers.provider.getNetwork();
  const signature = await signer._signTypedData(
    { name: "VenusSwap", version: "1", chainId, verifyingContract: SWAP_HELPER },
    {
      Multicall: [
        { name: "caller", type: "address" },
        { name: "calls", type: "bytes[]" },
        { name: "deadline", type: "uint256" },
        { name: "salt", type: "bytes32" },
      ],
    },
    { caller: SMART_DCA, calls, deadline, salt },
  );
  return swapHelper.interface.encodeFunctionData("multicall", [calls, deadline, salt, signature]);
};

forking(BLOCK_NUMBER, async () => {
  const smartDCA = new Contract(SMART_DCA, SMART_DCA_ABI, ethers.provider);

  // addPair reads both prices of each pair, after the governance warp
  before(async () => {
    await bypassStalePrices([USDT, USDC, U, BTCB, ETH, WBNB]);
  });

  describe("Pre-VIP behavior", () => {
    it("the Normal Timelock is the pending owner", async () => {
      expect(await smartDCA.pendingOwner()).to.equal(NORMAL_TIMELOCK);
    });

    it("has no pairs, the deployed bands and swap helper", async () => {
      expect(await smartDCA.pairCount()).to.equal(0);
      expect(await smartDCA.feeRateBps()).to.equal(FEE_RATE_BPS);
      expect(await smartDCA.maxOracleDeviationBps()).to.equal(MAX_ORACLE_DEVIATION_BPS);
      expect(await smartDCA.swapHelper()).to.equal(SWAP_HELPER);
      expect(await smartDCA.accessControlManager()).to.equal(ACCESS_CONTROL_MANAGER);
    });

    it("nobody holds a SmartDCA permission yet", async () => {
      for (const sig of Object.keys(EXPECTED_HOLDERS)) {
        for (const account of ACCOUNTS) {
          expect(await isAllowed(account, sig), `${account} ${sig}`).to.equal(false);
        }
      }
    });
  });

  testVip("VIP-687 [BNB Chain] Activate Smart DCA", await vip687(), {
    callbackAfterExecution: async txResponse => {
      // BNB Chain's ACM emits RoleGranted, not PermissionGranted
      await expectEvents(txResponse, [ACM_ABI], ["RoleGranted"], [GRANT_COUNT]);
      await expectEvents(
        txResponse,
        [SMART_DCA_ABI],
        [
          "OwnershipTransferred",
          "MinAmountPerBuyUpdated",
          "FeeRateUpdated",
          "MaxOracleDeviationUpdated",
          "PairAdded",
          "YieldSourceUpdated",
          "KeeperUpdated",
          "RouterAllowlisted",
        ],
        [1, MIN_AMOUNT_PER_BUY.length, 1, 1, PAIRS.length, PAIRS.length * 2, KEEPERS.length, 1],
      );
    },
  });

  describe("Post-VIP behavior", () => {
    it("the Normal Timelock owns SmartDCA", async () => {
      expect(await smartDCA.owner()).to.equal(NORMAL_TIMELOCK);
      expect(await smartDCA.pendingOwner()).to.equal(ethers.constants.AddressZero);
    });

    it("each account holds exactly its SmartDCA permissions", async () => {
      for (const [sig, holders] of Object.entries(EXPECTED_HOLDERS)) {
        for (const account of ACCOUNTS) {
          expect(await isAllowed(account, sig), `${account} ${sig}`).to.equal(holders.includes(account));
        }
      }
    });

    it("sets the minimums, the fee and the oracle band", async () => {
      for (const { stable, amount } of MIN_AMOUNT_PER_BUY) {
        expect(await smartDCA.minAmountPerBuy(stable), stable).to.equal(amount);
      }
      expect(await smartDCA.feeRateBps()).to.equal(FEE_RATE_BPS);
      expect(await smartDCA.maxOracleDeviationBps()).to.equal(MAX_ORACLE_DEVIATION_BPS);
    });

    it("adds the 9 pairs in order, enabled and not paused, with their yield sources", async () => {
      expect(await smartDCA.pairCount()).to.equal(PAIRS.length);
      for (const [i, [stable, asset, stableKind, stableSource, assetKind, assetSource]] of PAIRS.entries()) {
        const id = i + 1;
        const stored = await smartDCA.pairs(id);
        expect([stored.stable, stored.asset, stored.enabled, stored.paused], `pair ${id}`).to.deep.equal([
          stable,
          asset,
          true,
          false,
        ]);
        expect(await smartDCA.pairIdByTokens(stable, asset)).to.equal(id);

        const stableSide = await smartDCA.yieldSources(id, STABLE_SIDE);
        expect([stableSide.kind, stableSide.sourceAddress], `pair ${id} stable`).to.deep.equal([
          stableKind,
          stableSource,
        ]);
        const assetSide = await smartDCA.yieldSources(id, ASSET_SIDE);
        expect([assetSide.kind, assetSide.sourceAddress], `pair ${id} asset`).to.deep.equal([assetKind, assetSource]);
      }
    });

    it("adds the keepers, and allows only the PCS Aggregator in keeper swaps", async () => {
      for (const keeper of KEEPERS) {
        expect(await smartDCA.isKeeper(keeper), keeper).to.equal(true);
      }
      expect(await smartDCA.allowedRouters(PCS_AGGREGATOR)).to.equal(true);
      for (const token of [USDT, USDC, U, BTCB, ETH, WBNB]) {
        expect(await smartDCA.allowedRouters(token), token).to.equal(false);
      }
    });
  });

  describe("Post-VIP functional", () => {
    let snapshot: SnapshotRestorer;
    beforeEach(async () => {
      snapshot = await takeSnapshot();
    });
    afterEach(async () => {
      await snapshot.restore();
    });

    it("a USDT/BTCB plan can be created in the USDT Hub and cancelled for its deposit back", async () => {
      const user = await initMainnetUser(USDT_HOLDER, parseEther("1"));
      const amount = parseUnits("120", 18);
      const token = new Contract(USDT, TOKEN_ABI, user);
      await token.approve(SMART_DCA, amount);
      const balanceBefore = await token.balanceOf(user.address);

      const asUser = smartDCA.connect(user);
      await asUser.createPlan(1, amount, 12, user.address);
      const planId = await smartDCA.lastPlanId();
      expect((await smartDCA.plans(planId)).owner).to.equal(user.address);

      await asUser.cancelPlan(planId, false, user.address);
      // A Hub round trip can keep 1 wei, and pays the yield of the block between the two calls
      const balanceAfter = await token.balanceOf(user.address);
      expect(balanceAfter).to.be.gte(balanceBefore.sub(1));
      expect(balanceAfter).to.be.lte(balanceBefore.add(parseUnits("0.000001", 18)));
    });

    // forceBuy needs no swap route, so it proves a full buy into each Core market without the backend
    for (const { pairId, asset, name } of [
      { pairId: 1, asset: BTCB, name: "BTCB" },
      { pairId: 2, asset: ETH, name: "ETH" },
      { pairId: 3, asset: WBNB, name: "WBNB" },
    ]) {
      it(`the Guardian can fill a USDT/${name} buy and the user can withdraw the ${name}`, async () => {
        const user = await initMainnetUser(USDT_HOLDER, parseEther("1"));
        const guardian = await initMainnetUser(GUARDIAN, parseEther("10"));
        const amount = parseUnits("200", 18);
        await new Contract(USDT, TOKEN_ABI, user).approve(SMART_DCA, amount);
        await smartDCA.connect(user).createPlan(pairId, amount, 2, user.address);
        const planId = await smartDCA.lastPlanId();
        const round = (await smartDCA.plans(planId)).scheduleFirstRound;

        await time.increaseTo((await smartDCA.roundStart(round)).add(await smartDCA.FALLBACK_DELAY()));

        // 0 starts the round and fills nothing
        const asGuardian = smartDCA.connect(guardian);
        await asGuardian.forceBuy(pairId, 0, 0);
        const { stableToSwap } = await smartDCA.rounds(pairId, round);
        expect(stableToSwap).to.be.gte(amount.div(2).sub(1));

        // The Guardian pays the oracle value of the round's USDT, rounded up
        const oracle = new Contract(NETWORK_ADDRESSES.bscmainnet.RESILIENT_ORACLE, ORACLE_ABI, ethers.provider);
        const assetIn = stableToSwap
          .mul(await oracle.getPrice(USDT))
          .div(await oracle.getPrice(asset))
          .add(1);
        const token = new Contract(asset, TOKEN_ABI, guardian);
        if (asset === WBNB) await token.deposit({ value: assetIn });
        else await token.connect(user).transfer(GUARDIAN, assetIn);
        await token.approve(SMART_DCA, assetIn);
        await asGuardian.forceBuy(pairId, stableToSwap, assetIn);

        expect((await smartDCA.pairs(pairId)).lastSettledRound).to.equal(round);
        expect((await smartDCA.rounds(pairId, round)).assetBought).to.equal(assetIn);
        // The bought asset is now supplied to its Core market
        expect((await smartDCA.yieldSources(pairId, ASSET_SIDE)).sharesHeld).to.be.gt(0);

        const balanceBefore = await token.balanceOf(user.address);
        await smartDCA.connect(user).withdrawBought(planId, ethers.constants.MaxUint256, false, user.address);
        const received = (await token.balanceOf(user.address)).sub(balanceBefore);
        // vTokens have 8 decimals, so the round trip can lose a small rounding
        expect(received).to.be.closeTo(assetIn, assetIn.div(10_000));
      });
    }

    // Real /find-swap quotes for 100 USDT, built for SmartDCA with a deadline after the first round
    for (const { pairId, asset, name, quotedOut, swapData } of SWAP_QUOTES) {
      it(`the keeper can swap a full USDT/${name} round, settle it and supply the ${name} to Core`, async () => {
        const user = await initMainnetUser(USDT_HOLDER, parseEther("1"));
        const keeper = await initMainnetUser(KEEPERS[0], parseEther("1"));
        const quotedIn = parseUnits("100", 18);
        // Slightly under 100 USDT per buy, so the Hub yield cannot take the round above the quoted amount
        const amount = parseUnits("199", 18);
        await new Contract(USDT, TOKEN_ABI, user).approve(SMART_DCA, amount);
        await smartDCA.connect(user).createPlan(pairId, amount, 2, user.address);
        const round = (await smartDCA.plans(await smartDCA.lastPlanId())).scheduleFirstRound;

        await time.increaseTo(await smartDCA.roundStart(round));
        const asKeeper = smartDCA.connect(keeper);
        await asKeeper.startRound(pairId);
        const { stableToSwap } = await smartDCA.rounds(pairId, round);
        expect(stableToSwap).to.be.within(quotedIn.mul(99).div(100), quotedIn);

        // The quote always sells 100 USDT, so SwapHelper gets the part the round is short of
        await new Contract(USDT, TOKEN_ABI, user).transfer(SWAP_HELPER, quotedIn.sub(stableToSwap));

        const token = new Contract(asset, TOKEN_ABI, ethers.provider);
        const balanceBefore = await token.balanceOf(SMART_DCA);
        await asKeeper.swapRoundPart(pairId, stableToSwap, quotedOut, await signForFork(swapData));

        const { stableToSwap: stableLeft, assetBought } = await smartDCA.rounds(pairId, round);
        expect(stableLeft).to.equal(0);
        expect(assetBought).to.equal((await token.balanceOf(SMART_DCA)).sub(balanceBefore));
        // The keeper's 0.1% slippage limit
        expect(assetBought).to.be.gte(ethers.BigNumber.from(quotedOut).mul(9_990).div(10_000));

        const vToken = new Contract(PAIRS[pairId - 1][5], VTOKEN_ABI, ethers.provider);
        expect(await vToken.balanceOf(SMART_DCA)).to.equal(0);
        await asKeeper.settleRound(pairId);

        expect((await smartDCA.pairs(pairId)).lastSettledRound).to.equal(round);
        expect(await token.balanceOf(SMART_DCA)).to.equal(balanceBefore);
        const shares = await vToken.balanceOf(SMART_DCA);
        expect((await smartDCA.yieldSources(pairId, ASSET_SIDE)).sharesHeld).to.equal(shares);
        // vTokens have 8 decimals, so the supply can lose a small rounding
        const supplied = shares.mul(await vToken.exchangeRateStored()).div(parseUnits("1", 18));
        expect(supplied).to.be.closeTo(assetBought, assetBought.div(10_000));
      });
    }

    it("a deposit under 10 tokens per buy reverts", async () => {
      const user = await initMainnetUser(USDT_HOLDER, parseEther("1"));
      const amount = parseUnits("15", 18);
      await new Contract(USDT, TOKEN_ABI, user).approve(SMART_DCA, amount);
      await expect(smartDCA.connect(user).createPlan(1, amount, 2, user.address))
        .to.be.revertedWithCustomError(smartDCA, "DepositTooSmall")
        .withArgs(amount, parseUnits("20", 18));
    });
  });
});
