import { SnapshotRestorer, takeSnapshot } from "@nomicfoundation/hardhat-network-helpers";
import { expect } from "chai";
import { Contract } from "ethers";
import { parseEther, parseUnits } from "ethers/lib/utils";
import { ethers } from "hardhat";
import { expectEvents, initMainnetUser } from "src/utils";
import { forking, testVip } from "src/vip-framework";
import { bypassStalePrices } from "src/vip-framework/oracleStaleness";

import { SWAP_HELPER } from "../../vips/vip-576/bscmainnet";
import vip700, {
  ACCESS_CONTROL_MANAGER,
  ALLOWED_ROUTERS,
  BTCB,
  ETH,
  FEE_RATE_BPS,
  KEEPERS,
  MAX_ORACLE_DEVIATION_BPS,
  MIN_AMOUNT_PER_BUY,
  NORMAL_TIMELOCK,
  PAIRS,
  PERMISSIONS,
  SMART_DCA,
  U,
  USDC,
  USDT,
  WBNB,
} from "../../vips/vip-700/bscmainnet";
import ACM_ABI from "./abi/AccessControlManager.json";
import SMART_DCA_ABI from "./abi/SmartDCA.json";

// A block after the mainnet SmartDCA deploy
const BLOCK_NUMBER = 140978200;

// Holds over 100M USDT on BNB Chain
const USDT_HOLDER = "0xF977814e90dA44bFA03b6295A0616a897441aceC";

const STABLE_SIDE = 0;
const ASSET_SIDE = 1;

const TOKEN_ABI = [
  "function approve(address, uint256) returns (bool)",
  "function balanceOf(address) view returns (uint256)",
];

// Every ACM-checked SmartDCA function, from any account's list
const ALL_SIGNATURES = [...new Set(PERMISSIONS.flatMap(({ signatures }) => signatures))];
const GRANT_COUNT = PERMISSIONS.reduce((n, { signatures }) => n + signatures.length, 0);

// `isAllowedToCall` keys the role on msg.sender, so it is asked from SmartDCA's own address
const isAllowed = async (account: string, signature: string): Promise<boolean> => {
  const acm = new ethers.utils.Interface(ACM_ABI);
  const data = acm.encodeFunctionData("isAllowedToCall", [account, signature]);
  const result = await ethers.provider.call({ to: ACCESS_CONTROL_MANAGER, data, from: SMART_DCA });
  return acm.decodeFunctionResult("isAllowedToCall", result)[0];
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
      for (const { account } of PERMISSIONS) {
        for (const sig of ALL_SIGNATURES) {
          expect(await isAllowed(account, sig), `${account} ${sig}`).to.equal(false);
        }
      }
    });
  });

  testVip("VIP-700 [BNB Chain] Activate Smart DCA", await vip700(), {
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
        [1, MIN_AMOUNT_PER_BUY.length, 1, 1, PAIRS.length, PAIRS.length * 2, KEEPERS.length, ALLOWED_ROUTERS.length],
      );
    },
  });

  describe("Post-VIP behavior", () => {
    it("the Normal Timelock owns SmartDCA", async () => {
      expect(await smartDCA.owner()).to.equal(NORMAL_TIMELOCK);
      expect(await smartDCA.pendingOwner()).to.equal(ethers.constants.AddressZero);
    });

    it("each account holds exactly its SmartDCA permissions", async () => {
      for (const { account, signatures } of PERMISSIONS) {
        for (const sig of ALL_SIGNATURES) {
          expect(await isAllowed(account, sig), `${account} ${sig}`).to.equal(signatures.includes(sig));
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

    it("adds the keepers and the swap allowlist", async () => {
      for (const keeper of KEEPERS) {
        expect(await smartDCA.isKeeper(keeper), keeper).to.equal(true);
      }
      for (const router of ALLOWED_ROUTERS) {
        expect(await smartDCA.allowedRouters(router), router).to.equal(true);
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
