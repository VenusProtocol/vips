import { TransactionResponse } from "@ethersproject/providers";
import { expect } from "chai";
import { BigNumber, Contract } from "ethers";
import { parseUnits } from "ethers/lib/utils";
import { ethers } from "hardhat";
import { NETWORK_ADDRESSES } from "src/networkAddresses";
import { expectEvents, initMainnetUser } from "src/utils";
import { forking, testVip } from "src/vip-framework";

import vip688, {
  NEW_XVS_VAULT_SPEED,
  XVS_FUND_AMOUNT,
  XVS_GRANT_AMOUNT,
  XVS_STORE,
  XVS_VAULT_TREASURY,
} from "../../vips/vip-688/bscmainnet";
import XVS_ABI from "./abi/XVS.json";
import XVS_VAULT_ABI from "./abi/XVSVault.json";
import XVS_VAULT_TREASURY_ABI from "./abi/XVSVaultTreasury.json";

const { bscmainnet } = NETWORK_ADDRESSES;

// Speed set by VIP-641: 535 XVS/day at 192,000 blocks/day.
const OLD_XVS_VAULT_SPEED = parseUnits("0.002786458333333333", 18);

// An active staker (~28,432 XVS staked) whose claim hit the empty XVS Store and left a recorded debt.
const DEBT_HOLDER = "0x3ddd089f51a5471ae7c17b9f519146a4f7bde1ad";

forking(141677000, async () => {
  let xvs: Contract;
  let xvsVault: Contract;

  let treasuryXvsBefore: BigNumber;
  let storeXvsBefore: BigNumber;
  let unitrollerXvsBefore: BigNumber;
  let holderDebtBefore: BigNumber;

  before(async () => {
    xvs = await ethers.getContractAt(XVS_ABI, bscmainnet.XVS);
    xvsVault = await ethers.getContractAt(XVS_VAULT_ABI, bscmainnet.XVS_VAULT_PROXY);

    treasuryXvsBefore = await xvs.balanceOf(XVS_VAULT_TREASURY);
    storeXvsBefore = await xvs.balanceOf(XVS_STORE);
    unitrollerXvsBefore = await xvs.balanceOf(bscmainnet.UNITROLLER);
    holderDebtBefore = await xvsVault.pendingRewardTransfers(bscmainnet.XVS, DEBT_HOLDER);
  });

  describe("Pre-VIP state", () => {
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

  testVip("VIP-688 XVS Vault Q4 2026 Shortfall and Q1 2027 Rewards", await vip688(), {
    callbackAfterExecution: async (txResponse: TransactionResponse) => {
      await expectEvents(txResponse, [XVS_VAULT_TREASURY_ABI], ["FundsTransferredToXVSStore"], [1]);
      await expectEvents(txResponse, [XVS_VAULT_ABI], ["RewardAmountUpdated"], [1]);
    },
  });

  describe("Post-VIP state", () => {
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
});
