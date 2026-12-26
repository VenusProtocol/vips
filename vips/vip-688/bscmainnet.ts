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
// RECOMPUTE THIS AMOUNT RIGHT BEFORE PROPOSING.
export const XVS_SHORTFALL_GRANT = parseUnits("48432", 18);

// Q1 2027 Base Reward allocation: 308.7 XVS/day × 90 days (6 Jan – 5 Apr 2027).
export const XVS_Q1_BASE_GRANT = parseUnits("27783", 18);

export const XVS_GRANT_AMOUNT = XVS_SHORTFALL_GRANT.add(XVS_Q1_BASE_GRANT); // 76,215 XVS

// New XVS Vault reward speed: 308.7 XVS/day, the base allocation only.
// 308.7 / 192,000 blocks/day (repo convention) = 0.0016078125 XVS per block.
export const NEW_XVS_VAULT_SPEED = parseUnits("0.0016078125", 18);

export const vip688 = () => {
  const meta = {
    version: "v2",
    title: "VIP-688 [BNB Chain] XVS Vault Q4 2026 Shortfall and Q1 2027 Rewards",
    description: `#### Summary

This proposal makes XVS Vault stakers whole for rewards that have already accrued but that the XVS Store can no longer pay. It also funds the Q1 2027 Base Reward allocation and lowers the XVS Vault reward speed to the base allocation of 308.7 XVS/day.

#### Description

[VIP-641](https://app.venus.io/#/governance/proposal/641?chainId=56) funded XVS Vault rewards for the 91-day period from 6 July to 5 October 2026, at a speed of 535 XVS/day. No Q4 2026 adjustment followed, so the Vault kept emitting 535 XVS/day with no new funding. The XVS Store balance reached zero on 26 December 2026. Since then, claims pay out nothing, and the unpaid amount is recorded per staker in \`pendingRewardTransfers\`.

Since [VIP-638](https://app.venus.io/#/governance/proposal/638?chainId=56) (Tokenomics Phase II), protocol revenue no longer funds XVS buybacks for the Vault. The XVS Vault Treasury holds only a residual of ~2,237.69 XVS, so the fixed Base Reward allocation of 308.7 XVS/day is the only remaining funding source.

**Rewards owed to stakers.** At BNB Chain block 141,675,253 (26 December 2026), stakers were owed 45,448.70 XVS in total, against an XVS Store balance of 0:

- 28,919.38 XVS accrued and not yet claimed.
- 16,529.32 XVS recorded as \`pendingRewardTransfers\` on 714 addresses.

This total breaks down into:

- 1,660 XVS: the gap already present on 6 October 2026.
- 25,267 XVS: the Base Reward allocation for 6 October – 26 December (308.7 XVS/day).
- 18,522 XVS: emitted above the base allocation (535 − 308.7 XVS/day).

The total grows by 535 XVS/day until this VIP executes. The amount below assumes execution on 6 January 2027: ~50,668.74 XVS owed.

#### Actions

This VIP performs the following actions on BNB Chain:

1. **XVS Vault Treasury residual.** Transfer ~2,237.69 XVS, the treasury's full balance, from the [XVS Vault Treasury](https://bscscan.com/address/0x269ff7818DB317f60E386D2be0B259e1a324a40a) to the [XVS Store](https://bscscan.com/address/0x1e25CF968f12850003Db17E0Dba32108509C4359).
2. **Shortfall and Q1 2027 Base Reward.** Call \`_grantXVS\` on the [Core Pool Comptroller](https://bscscan.com/address/0xfD36E2c2a6789Db23113685031d7F16329158384) to transfer 76,215 XVS to the [XVS Store](https://bscscan.com/address/0x1e25CF968f12850003Db17E0Dba32108509C4359):
   - 48,432 XVS for the rewards owed to stakers, net of the treasury residual.
   - 27,783 XVS for the Q1 2027 Base Reward (308.7 XVS/day × 90 days, 6 January – 5 April 2027).
3. **XVS Vault speed.** Set the reward speed to 0.0016078125 XVS/block (308.7 XVS/day) on the [XVSVault](https://bscscan.com/address/0x051100480289e704d20e9DB4804837068f3f9204) for the [XVS token](https://bscscan.com/address/0xcf6BB5389c92Bdda8a3747Ddb454cB7a64626C63). With ~8.36M XVS staked, this gives a projected Vault APR of ~1.35%.

Once the XVS Store is funded, a staker's recorded debt is paid in full with their next reward transfer: a claim or deposit with accrued rewards, or a withdrawal request.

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
    ],
    meta,
    ProposalType.REGULAR,
  );
};

export default vip688;
