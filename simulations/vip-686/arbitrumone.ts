import { TransactionResponse } from "@ethersproject/abstract-provider";
import { expect } from "chai";
import { ethers } from "hardhat";
import { expectEvents } from "src/utils";
import { forking, testForkedNetworkVipCommands } from "src/vip-framework";

import { KEEPER_ADDRESS as OLD_EBRAKE_KEEPER } from "../../vips/vip-590/bscmainnet";
import { ARBITRUMONE_DEVIATION_SENTINEL } from "../../vips/vip-616/addresses/arbitrumone";
import vip686, { NEW_EBRAKE_KEEPER } from "../../vips/vip-686/bscmainnet";
import SENTINEL_ABI from "./abi/Sentinel.json";

const FORK_BLOCK = 531970602;

forking(FORK_BLOCK, async () => {
  const sentinel = new ethers.Contract(ARBITRUMONE_DEVIATION_SENTINEL, SENTINEL_ABI, ethers.provider);

  describe("Pre-VIP", () => {
    it("the old Emergency Brake keeper is trusted on the DeviationSentinel, the new one is not", async () => {
      expect(await sentinel.trustedKeepers(OLD_EBRAKE_KEEPER)).to.equal(true);
      expect(await sentinel.trustedKeepers(NEW_EBRAKE_KEEPER)).to.equal(false);
    });
  });

  testForkedNetworkVipCommands("VIP-686 [Arbitrum One] Rotate the Emergency Brake keeper", await vip686(), {
    callbackAfterExecution: async (txResponse: TransactionResponse) => {
      await expectEvents(txResponse, [SENTINEL_ABI], ["TrustedKeeperUpdated"], [2]);
    },
  });

  describe("Post-VIP", () => {
    it("only the new Emergency Brake keeper is trusted on the DeviationSentinel", async () => {
      expect(await sentinel.trustedKeepers(NEW_EBRAKE_KEEPER)).to.equal(true);
      expect(await sentinel.trustedKeepers(OLD_EBRAKE_KEEPER)).to.equal(false);
    });
  });
});
