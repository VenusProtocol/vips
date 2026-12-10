import { TransactionResponse } from "@ethersproject/abstract-provider";
import { expect } from "chai";
import { ethers } from "hardhat";
import { LzChainId } from "src/types";
import { expectEvents } from "src/utils";
import { forking, testForkedNetworkVipCommands } from "src/vip-framework";

import { KEEPER_ADDRESS as OLD_EBRAKE_KEEPER } from "../../vips/vip-590/bscmainnet";
import { ETHEREUM_DEVIATION_SENTINEL } from "../../vips/vip-616/addresses/ethereum";
import vip686, { ETHEREUM_CAPO_SEED_BLOCK, NEW_EBRAKE_KEEPER } from "../../vips/vip-686/bscmainnet";
import SENTINEL_ABI from "./abi/Sentinel.json";
import { CAPO_ORACLE_JSON_ABI, capoEventCounts, describeCapoPostVip, describeCapoPreVip } from "./capo";

// The CAPO seed block, so the seed exchange rates can be checked against the fork
const FORK_BLOCK = ETHEREUM_CAPO_SEED_BLOCK;

forking(FORK_BLOCK, async () => {
  const capoState = {};
  const sentinel = new ethers.Contract(ETHEREUM_DEVIATION_SENTINEL, SENTINEL_ABI, ethers.provider);

  describe("Pre-VIP", () => {
    it("the old Emergency Brake keeper is trusted on the DeviationSentinel, the new one is not", async () => {
      expect(await sentinel.trustedKeepers(OLD_EBRAKE_KEEPER)).to.equal(true);
      expect(await sentinel.trustedKeepers(NEW_EBRAKE_KEEPER)).to.equal(false);
    });
  });

  describeCapoPreVip(LzChainId.ethereum, capoState);

  testForkedNetworkVipCommands("VIP-686 [Ethereum] Rotate the Emergency Brake keeper and update CAPO", await vip686(), {
    callbackAfterExecution: async (txResponse: TransactionResponse) => {
      await expectEvents(txResponse, [SENTINEL_ABI], ["TrustedKeeperUpdated"], [2]);
      await expectEvents(
        txResponse,
        [CAPO_ORACLE_JSON_ABI],
        ["GrowthRateUpdated", "SnapshotGapUpdated", "SnapshotUpdated"],
        capoEventCounts(LzChainId.ethereum),
      );
    },
  });

  describe("Post-VIP", () => {
    it("only the new Emergency Brake keeper is trusted on the DeviationSentinel", async () => {
      expect(await sentinel.trustedKeepers(NEW_EBRAKE_KEEPER)).to.equal(true);
      expect(await sentinel.trustedKeepers(OLD_EBRAKE_KEEPER)).to.equal(false);
    });
  });

  describeCapoPostVip(LzChainId.ethereum, capoState);
});
