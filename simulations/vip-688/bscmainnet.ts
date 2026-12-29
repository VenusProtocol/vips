import { TransactionResponse } from "@ethersproject/providers";
import { expect } from "chai";
import { BigNumber, Contract } from "ethers";
import { parseUnits } from "ethers/lib/utils";
import { ethers } from "hardhat";
import { NETWORK_ADDRESSES } from "src/networkAddresses";
import { expectEvents, initMainnetUser } from "src/utils";
import { forking, testVip } from "src/vip-framework";
import { bypassStalePrices } from "src/vip-framework/oracleStaleness";

import vip688, {
  FINANCE_RECIPIENT,
  NEW_XVS_VAULT_SPEED,
  PSM_USDT,
  STABLES_TOTAL,
  U,
  USDC,
  USDC_TO_RECIPIENT,
  USDT,
  USDT_FROM_PSM,
  USDT_TO_RECIPIENT,
  U_TO_RECIPIENT,
  VAI_FROM_TREASURY,
  VHUSDT,
  VHUSDT_TO_REDEEM,
  XVS_FUND_AMOUNT,
  XVS_GRANT_AMOUNT,
  XVS_STORE,
  XVS_TO_RECIPIENT,
  XVS_VAULT_TREASURY,
} from "../../vips/vip-688/bscmainnet";
import ERC20_ABI from "./abi/ERC20.json";
import HUB_ABI from "./abi/Hub.json";
import PSM_ABI from "./abi/PSM.json";
import VTREASURY_ABI from "./abi/VTreasury.json";
import XVS_ABI from "./abi/XVS.json";
import XVS_VAULT_ABI from "./abi/XVSVault.json";
import XVS_VAULT_TREASURY_ABI from "./abi/XVSVaultTreasury.json";

const { bscmainnet } = NETWORK_ADDRESSES;

// Speed set by VIP-641: 535 XVS/day at 192,000 blocks/day.
const OLD_XVS_VAULT_SPEED = parseUnits("0.002786458333333333", 18);

// An active staker (~28,432 XVS staked) whose claim hit the empty XVS Store and left a recorded debt.
const DEBT_HOLDER = "0x3ddd089f51a5471ae7c17b9f519146a4f7bde1ad";

forking(142118763, async () => {
  let xvs: Contract;
  let xvsVault: Contract;
  let vai: Contract;
  let usdt: Contract;
  let usdc: Contract;
  let u: Contract;
  let hub: Contract;

  let treasuryXvsBefore: BigNumber;
  let storeXvsBefore: BigNumber;
  let unitrollerXvsBefore: BigNumber;
  let holderDebtBefore: BigNumber;

  const before_: Record<string, BigNumber> = {};
  const balances = async () => ({
    recipientXvs: await xvs.balanceOf(FINANCE_RECIPIENT),
    recipientUsdt: await usdt.balanceOf(FINANCE_RECIPIENT),
    recipientUsdc: await usdc.balanceOf(FINANCE_RECIPIENT),
    recipientU: await u.balanceOf(FINANCE_RECIPIENT),
    treasuryXvs: await xvs.balanceOf(bscmainnet.VTREASURY),
    treasuryVai: await vai.balanceOf(bscmainnet.VTREASURY),
    treasuryUsdt: await usdt.balanceOf(bscmainnet.VTREASURY),
    treasuryShares: await hub.balanceOf(bscmainnet.VTREASURY),
    timelockVai: await vai.balanceOf(bscmainnet.NORMAL_TIMELOCK),
    timelockShares: await hub.balanceOf(bscmainnet.NORMAL_TIMELOCK),
  });

  before(async () => {
    xvs = await ethers.getContractAt(XVS_ABI, bscmainnet.XVS);
    xvsVault = await ethers.getContractAt(XVS_VAULT_ABI, bscmainnet.XVS_VAULT_PROXY);
    vai = await ethers.getContractAt(ERC20_ABI, bscmainnet.VAI);
    usdt = await ethers.getContractAt(ERC20_ABI, USDT);
    usdc = await ethers.getContractAt(ERC20_ABI, USDC);
    u = await ethers.getContractAt(ERC20_ABI, U);
    hub = await ethers.getContractAt(HUB_ABI, VHUSDT);

    treasuryXvsBefore = await xvs.balanceOf(XVS_VAULT_TREASURY);
    storeXvsBefore = await xvs.balanceOf(XVS_STORE);
    unitrollerXvsBefore = await xvs.balanceOf(bscmainnet.UNITROLLER);
    holderDebtBefore = await xvsVault.pendingRewardTransfers(bscmainnet.XVS, DEBT_HOLDER);

    Object.assign(before_, await balances());
    // The PSM swap prices USDT through the ResilientOracle; keep it fresh across the governance warp.
    await bypassStalePrices([USDT]);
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
    it("the stablecoin legs add up to exactly 1,000,000", async () => {
      expect(USDT_FROM_PSM.add(USDT_TO_RECIPIENT).add(USDC_TO_RECIPIENT).add(U_TO_RECIPIENT)).to.equal(STABLES_TOTAL);
    });

    it("the Treasury holds the XVS, VAI, Hub shares, USDC and U to send", async () => {
      expect(before_.treasuryXvs).to.be.gte(XVS_TO_RECIPIENT);
      expect(before_.treasuryVai).to.be.gte(VAI_FROM_TREASURY);
      expect(before_.treasuryShares).to.be.gte(VHUSDT_TO_REDEEM);
      expect(await usdc.balanceOf(bscmainnet.VTREASURY)).to.be.gte(USDC_TO_RECIPIENT);
      expect(await u.balanceOf(bscmainnet.VTREASURY)).to.be.gte(U_TO_RECIPIENT);
    });

    // withdrawTreasuryBEP20 clamps silently instead of reverting, so this is the guard.
    it("Treasury liquid USDT plus the Hub redemption covers the USDT transfer", async () => {
      expect(before_.treasuryUsdt.add(await hub.previewRedeem(VHUSDT_TO_REDEEM))).to.be.gte(USDT_TO_RECIPIENT);
    });

    it("the PSM is active and holds the USDT to pay out", async () => {
      expect(await (await ethers.getContractAt(PSM_ABI, PSM_USDT)).isPaused()).to.equal(false);
      expect(await usdt.balanceOf(PSM_USDT)).to.be.gte(USDT_FROM_PSM);
    });

    it("the USDT Hub is not paused", async () => {
      expect(await hub.hubPaused()).to.equal(false);
    });
  });

  testVip("VIP-688 XVS Vault and Treasury withdrawal", await vip688(), {
    callbackAfterExecution: async (txResponse: TransactionResponse) => {
      await expectEvents(txResponse, [XVS_VAULT_TREASURY_ABI], ["FundsTransferredToXVSStore"], [1]);
      await expectEvents(txResponse, [XVS_VAULT_ABI], ["RewardAmountUpdated"], [1]);
      await expectEvents(txResponse, [VTREASURY_ABI], ["WithdrawTreasuryBEP20"], [6]);
      await expectEvents(txResponse, [HUB_ABI], ["Withdraw"], [1]);
      await expectEvents(txResponse, [PSM_ABI], ["VAIForStableSwapped"], [1]);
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
  describe("Post-VIP state: Treasury withdrawal", () => {
    let after: Record<string, BigNumber>;
    before(async () => {
      after = await balances();
    });

    it("the recipient received exactly the XVS amount", async () => {
      expect(after.recipientXvs.sub(before_.recipientXvs)).to.equal(XVS_TO_RECIPIENT);
    });

    it("the recipient received exactly 1,000,000 in USDT, USDC and U", async () => {
      const usdtIn = after.recipientUsdt.sub(before_.recipientUsdt);
      const usdcIn = after.recipientUsdc.sub(before_.recipientUsdc);
      const uIn = after.recipientU.sub(before_.recipientU);
      expect(usdtIn).to.equal(USDT_FROM_PSM.add(USDT_TO_RECIPIENT));
      expect(usdcIn).to.equal(USDC_TO_RECIPIENT);
      expect(uIn).to.equal(U_TO_RECIPIENT);
      expect(usdtIn.add(usdcIn).add(uIn)).to.equal(STABLES_TOTAL);
    });

    it("the PSM swap used the Treasury's VAI: the 0.1% fee came back, the rest stays on the Timelock", async () => {
      // At a USDT price at or below $1 the swap burns 81,500 VAI plus 81.5 VAI of fee, paid to the Treasury.
      const fee = USDT_FROM_PSM.div(1000);
      expect(after.treasuryVai).to.equal(before_.treasuryVai.sub(VAI_FROM_TREASURY).add(fee));
      expect(after.timelockVai.sub(before_.timelockVai)).to.equal(VAI_FROM_TREASURY.sub(USDT_FROM_PSM).sub(fee));
    });

    it("the Normal Timelock leaves no VAI allowance to the PSM", async () => {
      expect(await vai.allowance(bscmainnet.NORMAL_TIMELOCK, PSM_USDT)).to.equal(0);
    });

    it("the Treasury's Hub shares fell by exactly the redeemed shares, and the Timelock keeps none", async () => {
      expect(before_.treasuryShares.sub(after.treasuryShares)).to.equal(VHUSDT_TO_REDEEM);
      expect(after.timelockShares).to.equal(before_.timelockShares);
    });

    it("the Treasury kept any USDT the redemption brought above the transfer", async () => {
      const redeemed = after.treasuryUsdt.add(USDT_TO_RECIPIENT).sub(before_.treasuryUsdt);
      expect(redeemed).to.be.gte(USDT_TO_RECIPIENT.sub(before_.treasuryUsdt));
    });
  });
});
