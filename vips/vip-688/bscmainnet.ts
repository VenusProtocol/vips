import { BigNumber } from "ethers";
import { parseUnits } from "ethers/lib/utils";
import { NETWORK_ADDRESSES } from "src/networkAddresses";
import { ProposalType } from "src/types";
import { makeProposal } from "src/utils";

const { bscmainnet } = NETWORK_ADDRESSES;

export const XVS_VAULT_TREASURY = "0x269ff7818DB317f60E386D2be0B259e1a324a40a";
export const XVS_STORE = "0x1e25CF968f12850003Db17E0Dba32108509C4359";

// Entire XVS balance of the XVS Vault Treasury: the residual left after VIP-641.
// Unchanged since August 2026, because buybacks no longer flow to the treasury
// after VIP-638 (Tokenomics Phase II). ~2,237.69 XVS.
export const XVS_FUND_AMOUNT = BigNumber.from("2237686621905461035175");

// Shortfall: rewards already accrued to stakers that the XVS Store cannot pay.
// VIP-641 funded the Vault only through 5 Oct 2026. No Q4 VIP followed, so the
// speed stayed at 535 XVS/day with no new funding, and the Store reached 0 on
// 26 Dec 2026.
//
// At block 141,675,253 (2026-12-26 21:49 UTC), the sum over all 4,957 stakers of
// pendingReward + pendingRewardTransfers was 45,448.70 XVS, with a Store balance of 0.
// That total keeps growing at the current speed until this VIP executes.
// Estimate for execution at 2027-01-05 16:00 UTC (+1,873,360 blocks at 0.45 s):
// +5,220.04 XVS, so 50,668.74 XVS owed at execution.
// Minus the treasury residual above, rounded up: 48,432 XVS.
// Sized for execution no later than 2027-01-05 16:00 UTC. An earlier execution lowers the speed earlier, so
// less is owed and the difference stays in the Store for Q1 (~226 XVS per day early). Rechecked on 2026-12-29:
// the Store was still empty and the speed unchanged at block 142,118,763, so the linear estimate holds.
export const XVS_SHORTFALL_GRANT = parseUnits("48432", 18);

// Q1 2027 Base Reward allocation: 308.7 XVS/day × 90 days (6 Jan – 5 Apr 2027).
export const XVS_Q1_BASE_GRANT = parseUnits("27783", 18);

export const XVS_GRANT_AMOUNT = XVS_SHORTFALL_GRANT.add(XVS_Q1_BASE_GRANT); // 76,215 XVS

// New XVS Vault reward speed: 308.7 XVS/day, the base allocation only.
// 308.7 / 192,000 blocks/day (repo convention) = 0.0016078125 XVS per block.
export const NEW_XVS_VAULT_SPEED = parseUnits("0.0016078125", 18);

// ---------------------------------------------------------------------------------------------------
// Treasury withdrawal: 1,000,000 in stablecoins plus $400,000 in XVS to the Finance Team Recipient.
// Balances and prices read at BNB Chain block 142,118,763 (2026-12-29). RECHECK RIGHT BEFORE PROPOSING.
// ---------------------------------------------------------------------------------------------------

// Same Finance Team Recipient wallet as VIP-594 and VIP-648.
export const FINANCE_RECIPIENT = "0x5e7bb1f600e42bc227755527895a282f782555ec";

export const USDT = "0x55d398326f99059fF775485246999027B3197955"; // 18 decimals
export const USDC = "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d"; // 18 decimals
export const U = "0xcE24439F2D9C6a2289F741120FE202248B666666"; // 18 decimals
// USDT Liquidity Hub (VIP-650). Shares have 24 decimals (18 + decimalsOffset 6).
export const VHUSDT = "0x18AfDACF30F8671021dec4b78297E39d2FE87226";
// VAI Peg Stability Module (VIP-157): pays out USDT for VAI, minus a 0.1% fee paid in VAI to the Treasury.
export const PSM_USDT = "0xC138aa4E424D1A8539e8F38Af5a754a2B7c3Cc36";

// XVS: $400,000 at the ResilientOracle price of $2.2903738 -> 174,644.4 XVS, rounded up. RECOMPUTE AT PROPOSAL.
export const XVS_TO_RECIPIENT = parseUnits("174645", 18);

// VAI: the Treasury's full VAI balance goes to the Normal Timelock, which swaps it for 81,500 USDT in the PSM.
// The swap burns 81,500 VAI plus the 0.1% fee (81.5 VAI, back to the Treasury) while USDT is at or below $1.
// The rest, ~473.8 VAI, stays on the Normal Timelock.
export const VAI_FROM_TREASURY = parseUnits("82055.29201231879076414", 18);
export const USDT_FROM_PSM = parseUnits("81500", 18);

// USDC and U: the Treasury's full liquid balances. Balances only grow between governance withdrawals, so these
// are always covered. The USDC and U Hubs are not touched.
export const USDC_TO_RECIPIENT = parseUnits("106310.930362699206580132", 18);
export const U_TO_RECIPIENT = parseUnits("146820.564014250694855865", 18);

// USDT from the Treasury: whatever brings the stablecoins to exactly 1,000,000.
export const STABLES_TOTAL = parseUnits("1000000", 18);
export const USDT_TO_RECIPIENT = STABLES_TOTAL.sub(USDT_FROM_PSM).sub(USDC_TO_RECIPIENT).sub(U_TO_RECIPIENT); // 665,368.51
// Treasury liquid USDT is 106,411.19, so the USDT Hub covers the rest: 558,957.32 USDT. previewWithdraw of that
// amount (rounded up), redeemed back into the Treasury: the share price only rises, so it covers the shortfall at
// execution, and any surplus stays in the Treasury. withdrawTreasuryBEP20 silently clamps to the balance, so the
// simulation asserts liquid + previewRedeem(shares) >= USDT_TO_RECIPIENT before execution.
export const VHUSDT_TO_REDEEM = BigNumber.from("552225728053885958566716581981");

const treasuryWithdrawalCommands = () => [
  // XVS straight to the recipient.
  {
    target: bscmainnet.VTREASURY,
    signature: "withdrawTreasuryBEP20(address,uint256,address)",
    params: [bscmainnet.XVS, XVS_TO_RECIPIENT, FINANCE_RECIPIENT],
  },
  // VAI -> USDT through the PSM, paid to the recipient.
  {
    target: bscmainnet.VTREASURY,
    signature: "withdrawTreasuryBEP20(address,uint256,address)",
    params: [bscmainnet.VAI, VAI_FROM_TREASURY, bscmainnet.NORMAL_TIMELOCK],
  },
  { target: bscmainnet.VAI, signature: "approve(address,uint256)", params: [PSM_USDT, VAI_FROM_TREASURY] },
  {
    target: PSM_USDT,
    signature: "swapVAIForStable(address,uint256)",
    params: [FINANCE_RECIPIENT, USDT_FROM_PSM],
  },
  // Reset the allowance the swap did not use.
  { target: bscmainnet.VAI, signature: "approve(address,uint256)", params: [PSM_USDT, 0] },
  // USDT Hub shares to the Normal Timelock (VTreasury cannot approve), redeemed back into the Treasury.
  {
    target: bscmainnet.VTREASURY,
    signature: "withdrawTreasuryBEP20(address,uint256,address)",
    params: [VHUSDT, VHUSDT_TO_REDEEM, bscmainnet.NORMAL_TIMELOCK],
  },
  {
    target: VHUSDT,
    signature: "redeem(uint256,address,address)",
    params: [VHUSDT_TO_REDEEM, bscmainnet.VTREASURY, bscmainnet.NORMAL_TIMELOCK],
  },
  // Stablecoins from the Treasury to the recipient.
  ...[
    [USDT, USDT_TO_RECIPIENT],
    [USDC, USDC_TO_RECIPIENT],
    [U, U_TO_RECIPIENT],
  ].map(([token, amount]) => ({
    target: bscmainnet.VTREASURY,
    signature: "withdrawTreasuryBEP20(address,uint256,address)",
    params: [token, amount, FINANCE_RECIPIENT],
  })),
];

export const vip688 = () => {
  const meta = {
    version: "v2",
    title: "VIP-688 [BNB Chain] XVS Vault Q4 2026 Shortfall and Q1 2027 Rewards, and Treasury Withdrawal",
    description: `#### Summary

If passed, this proposal will, on BNB Chain:

- **XVS Vault**: pay XVS Vault stakers the rewards that have already accrued but that the XVS Store can no longer pay, fund the Q1 2027 Base Reward allocation, and lower the XVS Vault reward speed to the base allocation of 308.7 XVS/day.
- **Treasury withdrawal**: transfer 1,000,000 in stablecoins and $400,000 in XVS from the Venus Treasury to the Finance Team Recipient wallet, to cover operating costs.

#### XVS Vault: Q4 2026 shortfall and Q1 2027 rewards

[VIP-641](https://app.venus.io/#/governance/proposal/641?chainId=56) funded XVS Vault rewards for the 91-day period from 6 July to 5 October 2026, at a speed of 535 XVS/day. No Q4 2026 adjustment followed, so the Vault kept emitting 535 XVS/day with no new funding. The XVS Store balance reached zero on 26 December 2026. Since then, claims pay out nothing, and the unpaid amount is recorded per staker in \`pendingRewardTransfers\`.

Since [VIP-638](https://app.venus.io/#/governance/proposal/638?chainId=56) (Tokenomics Phase II), protocol revenue no longer funds XVS buybacks for the Vault. The XVS Vault Treasury holds only a residual of ~2,237.69 XVS, so the fixed Base Reward allocation of 308.7 XVS/day is the only remaining funding source.

**Rewards owed to stakers.** At BNB Chain block 141,675,253 (26 December 2026), stakers were owed 45,448.70 XVS in total, against an XVS Store balance of 0:

- 28,919.38 XVS accrued and not yet claimed.
- 16,529.32 XVS recorded as \`pendingRewardTransfers\` on 714 addresses.

This total breaks down into:

- 1,660 XVS: the gap already present on 6 October 2026.
- 25,267 XVS: the Base Reward allocation for 6 October – 26 December (308.7 XVS/day).
- 18,522 XVS: emitted above the base allocation (535 − 308.7 XVS/day).

The total grows by 535 XVS/day until this VIP executes. The amount below covers execution up to 6 January 2027, when ~50,668.74 XVS would be owed. If the VIP executes earlier, the speed drops earlier and the difference stays in the XVS Store for Q1 2027.

**Actions**

1. **XVS Vault Treasury residual.** Transfer ~2,237.69 XVS, the treasury's full balance, from the [XVS Vault Treasury](https://bscscan.com/address/0x269ff7818DB317f60E386D2be0B259e1a324a40a) to the [XVS Store](https://bscscan.com/address/0x1e25CF968f12850003Db17E0Dba32108509C4359).
2. **Shortfall and Q1 2027 Base Reward.** Call \`_grantXVS\` on the [Core Pool Comptroller](https://bscscan.com/address/0xfD36E2c2a6789Db23113685031d7F16329158384) to transfer 76,215 XVS to the XVS Store:
   - 48,432 XVS for the rewards owed to stakers, net of the treasury residual.
   - 27,783 XVS for the Q1 2027 Base Reward (308.7 XVS/day × 90 days, 6 January – 5 April 2027).
3. **XVS Vault speed.** Set the reward speed to 0.0016078125 XVS/block (308.7 XVS/day) on the [XVSVault](https://bscscan.com/address/0x051100480289e704d20e9DB4804837068f3f9204) for the [XVS token](https://bscscan.com/address/0xcf6BB5389c92Bdda8a3747Ddb454cB7a64626C63). With ~8.36M XVS staked, this gives a projected Vault APR of ~1.35%.

Once the XVS Store is funded, a staker's recorded debt is paid in full with their next reward transfer: a claim or deposit with accrued rewards, or a withdrawal request.

#### Treasury withdrawal: 1,000,000 in stablecoins and $400,000 in XVS

This proposal transfers **1,000,000 in stablecoins and $400,000 in XVS** from the [Venus Treasury](https://bscscan.com/address/0xF322942f644A996A617BD29c16bd7d231d9F35E9) to the Finance Team Recipient wallet ([0x5e7BB1F600e42bc227755527895a282f782555ec](https://bscscan.com/address/0x5e7BB1F600e42bc227755527895a282f782555ec)) to cover operating costs. The same wallet received the Treasury withdrawals in [VIP-594](https://app.venus.io/#/governance/proposal/594?chainId=56) and [VIP-648](https://app.venus.io/#/governance/proposal/648?chainId=56).

The recipient receives, at BNB Chain block 142,118,763 balances and prices:

| Asset | Amount | Source |
| --- | --- | --- |
| XVS | 174,645 (~$400,000) | Treasury XVS |
| USDT | 81,500 | Treasury VAI, swapped in the VAI Peg Stability Module |
| USDT | 665,368.51 | Treasury liquid USDT (106,411.19) plus 558,957.32 redeemed from the USDT Hub |
| USDC | 106,310.93 | Treasury liquid USDC, the full balance |
| U | 146,820.56 | Treasury liquid U, the full balance |

The stablecoins add up to exactly 1,000,000. The USDC and U Liquidity Hub positions are not touched.

**Actions**

- **Action 4**: withdraw 174,645 XVS from the Treasury to the recipient.
- **Actions 5–8**: withdraw the Treasury's full VAI balance (82,055.29 VAI) to the Normal Timelock, approve it to the [VAI Peg Stability Module](https://bscscan.com/address/0xC138aa4E424D1A8539e8F38Af5a754a2B7c3Cc36), swap it for 81,500 USDT paid to the recipient, and reset the allowance to zero. The swap burns 81,500 VAI and charges a 0.1% fee (81.5 VAI) that goes back to the Treasury. The remaining ~473.8 VAI stays on the Normal Timelock.
- **Actions 9–10**: withdraw 552,225.73 vhUSDT shares from the Treasury to the Normal Timelock and redeem them from the [USDT Hub](https://bscscan.com/address/0x18AfDACF30F8671021dec4b78297E39d2FE87226), with the Treasury as the receiver of ~558,957.32 USDT. No shares are left on the Normal Timelock, and the Hub share price only rises, so any surplus stays in the Treasury.
- **Actions 11–13**: transfer 665,368.51 USDT, 106,310.93 USDC and 146,820.56 U from the Treasury to the recipient.

#### Security and additional considerations

- **VIP execution simulation**: in a simulation environment, we validated that all actions execute successfully and produce the expected state.
- **Permissions**: the Normal Timelock already holds every permission these calls need, so no grants are included. It owns the Treasury; Hub \`redeem\` is the standard ERC-4626 call by the share owner, and the PSM swap is open to any VAI holder.
- **XVS Vault**: the simulation checks that the XVS Store receives the treasury residual plus the grant, that the speed is set to 308.7 XVS/day, and that a staker with a recorded debt is paid in full on the next claim.
- **Treasury withdrawal**: \`withdrawTreasuryBEP20\` sends at most the Treasury's balance, so before execution the simulation checks that the Treasury's liquid USDT plus the redemption covers the USDT transfer. After execution it checks that the recipient receives exactly 174,645 XVS and exactly 1,000,000 in USDT, USDC and U, that the Treasury's vhUSDT balance falls by exactly the redeemed shares, and that the Normal Timelock keeps no Hub shares.

#### Voting options

- **For** — Execute the proposal
- **Against** — Do not execute the proposal
- **Abstain** — Indifferent to execution`,
    forDescription: "I agree that Venus Protocol should proceed with this proposal",
    againstDescription: "I do not think that Venus Protocol should proceed with this proposal",
    abstainDescription: "I am indifferent to whether Venus Protocol proceeds or not",
  };

  return makeProposal(
    [
      // 1. Move the XVS Vault Treasury's full residual XVS balance to the XVS Store.
      {
        target: XVS_VAULT_TREASURY,
        signature: "fundXVSVault(uint256)",
        params: [XVS_FUND_AMOUNT],
      },

      // 2. Grant the shortfall plus the Q1 2027 base allocation from the Core Pool Comptroller.
      {
        target: bscmainnet.UNITROLLER,
        signature: "_grantXVS(address,uint256)",
        params: [XVS_STORE, XVS_GRANT_AMOUNT],
      },

      // 3. Lower the XVS Vault reward speed to 308.7 XVS/day.
      {
        target: bscmainnet.XVS_VAULT_PROXY,
        signature: "setRewardAmountPerBlockOrSecond(address,uint256)",
        params: [bscmainnet.XVS, NEW_XVS_VAULT_SPEED],
      },

      // 4–13. Treasury withdrawal: 1,000,000 in stablecoins and $400,000 in XVS to the Finance Team Recipient.
      ...treasuryWithdrawalCommands(),
    ],
    meta,
    ProposalType.REGULAR,
  );
};

export default vip688;
