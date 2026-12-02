import { BigNumber } from "ethers";
import { parseUnits } from "ethers/lib/utils";
import { NETWORK_ADDRESSES } from "src/networkAddresses";
import { ProposalType } from "src/types";
import { makeProposal } from "src/utils";

export const NORMAL_TIMELOCK = NETWORK_ADDRESSES.bscmainnet.NORMAL_TIMELOCK;
export const PLP = "0x23c4F844ffDdC6161174eB32c770D4D8C07833F2";
export const USDT = "0x55d398326f99059fF775485246999027B3197955";
export const U = "0xcE24439F2D9C6a2289F741120FE202248B666666";
export const VHUSDT = "0x18AfDACF30F8671021dec4b78297E39d2FE87226";
export const VHU = "0x0e5AA174d4F31b757a237eb1999DE151596788B0";
export const DEV_RECIPIENT = "0x080f8A0fB70F8F0F1b83C6178225a96CbE2BE0DE";

// The PLP holds 51,721 USDT and 61,621 U with zero speed and nothing accrued (block 136971724).
// USDT is short of the 80% leg, so part of the U goes to the conversion recipient.
// The two USDT amounts add up to 83,700: the 83,200 allocation plus a 500 buffer, as in VIP-679.
export const USDT_TO_DEPOSIT = parseUnits("51500", 18);
export const U_TO_DEPOSIT = parseUnits("21300", 18);
export const U_TO_SWAP = parseUnits("32200", 18);
export const BLOCKS_PER_MONTH = 192000 * 30;

// Hub.previewDeposit(83,200 USDT / 20,800 U), BSC block 136971724 (2026-12-02).
// Both share tokens have 24 decimals. Speeds are fixed in shares, not in USD.
export const MONTHLY_VHUSDT = BigNumber.from("82366688181632033758240729379");
export const MONTHLY_VHU = BigNumber.from("20660545234159677416070843951");
export const VHUSDT_SPEED = MONTHLY_VHUSDT.div(BLOCKS_PER_MONTH);
export const VHU_SPEED = MONTHLY_VHU.div(BLOCKS_PER_MONTH);

export const vip686 = () =>
  makeProposal(
    [
      {
        target: PLP,
        signature: "sweepToken(address,address,uint256)",
        params: [USDT, NORMAL_TIMELOCK, USDT_TO_DEPOSIT],
      },
      { target: PLP, signature: "sweepToken(address,address,uint256)", params: [U, NORMAL_TIMELOCK, U_TO_DEPOSIT] },
      { target: USDT, signature: "approve(address,uint256)", params: [VHUSDT, USDT_TO_DEPOSIT] },
      { target: VHUSDT, signature: "deposit(uint256,address)", params: [USDT_TO_DEPOSIT, PLP] },
      { target: U, signature: "approve(address,uint256)", params: [VHU, U_TO_DEPOSIT] },
      { target: VHU, signature: "deposit(uint256,address)", params: [U_TO_DEPOSIT, PLP] },
      // Same conversion recipient as VIP-652/660/665/679. The USDT proceeds must be
      // deposited into the USDT Hub with receiver=PLP; plain USDT does not fund vhUSDT rewards.
      { target: PLP, signature: "sweepToken(address,address,uint256)", params: [U, DEV_RECIPIENT, U_TO_SWAP] },
      {
        target: PLP,
        signature: "setTokensDistributionSpeed(address[],uint256[])",
        params: [
          [VHUSDT, VHU],
          [VHUSDT_SPEED, VHU_SPEED],
        ],
      },
    ],
    {
      version: "v2",
      title: "VIP-686 [BNB Chain] December Prime Rewards Allocation",
      description: `#### Summary

This proposal allocates approximately $104,000 of Prime rewards for December 2026: $83,200 to vhUSDT suppliers and $20,800 to vhU suppliers in Venus Core (vvhUSDT and vvhU), the same markets as November. It implements the December community proposal (link TBD). The total stays within the $115,500 budget with a buffer of about 10%. Rewards are paid in the Hub shares vhUSDT and vhU, as set up in [VIP-679](https://app.venus.io/#/governance/proposal/679?chainId=56).

#### Actions

1. Move 51,500 USDT and 21,300 U from the PrimeLiquidityProvider (PLP) to the Normal Timelock, approve only those amounts to the corresponding Hubs, and deposit them with the PLP as the share receiver. These operations execute atomically; the received shares remain in the PLP for distribution.
2. Transfer 32,200 U from the PLP to the [same conversion recipient used in VIP-679](https://bscscan.com/address/${DEV_RECIPIENT}). After conversion into USDT, the recipient must deposit the proceeds into the USDT Hub (${VHUSDT}) with receiver set to the PLP (${PLP}). Returning plain USDT does not fund vhUSDT rewards. This conversion and deposit are separate operations after VIP execution.
3. Set the new share distribution speeds:

- **vhUSDT**: ${VHUSDT_SPEED.toString()} raw units per block (24 decimals), approximately 82,366.69 vhUSDT over 5,760,000 blocks, worth 83,200 USDT at the snapshot
- **vhU**: ${VHU_SPEED.toString()} raw units per block (24 decimals), approximately 20,660.55 vhU over 5,760,000 blocks, worth 20,800 U at the snapshot

These speeds use each Hub's previewDeposit at block 136,971,724, on December 2, 2026. Speeds are fixed in shares and use 192,000 blocks/day for 30 days; their underlying value varies with Hub share prices. Both speeds are below the 1e24 maximum set in VIP-679.

#### Funding and execution

At block 136,971,724, the PLP held 51,721.17 USDT and 61,621.35 U, with zero USDT and U distribution speeds and nothing accrued. This allocation is 80/20 in favour of USDT while the PLP holds more U than USDT, so part of the U is converted into USDT.

At approximately 1:1 conversion, the USDT Hub receives 83,700 USDT and the U Hub 21,300 U in total, each including a 500 token buffer that does not increase reward speeds. About 221 USDT and 8,121 U remain free in the PLP. Any vhUSDT and vhU left from the November allocation at execution stays in the PLP and adds to the buffer. Recheck free balances and Hub capacity before execution; conversion costs reduce the vhUSDT buffer.

The vhU leg is fully funded at execution. The vhUSDT leg is funded for roughly 62% of the month at execution and fully funded once the conversion proceeds are deposited, so complete the conversion and Hub deposit promptly. Reward accrual is capped by available inventory and does not backfill an exhausted period. The VIP does not itself perform or guarantee the off-chain conversion.

No markets are added, so no Prime score-update round is triggered. The Normal Timelock owns the PLP and already holds the required PLP ACM permission. No grants, upgrades, Treasury funding or market parameter changes are included.

#### References

- December community proposal: TBD
- [VIP-679: November allocation and Hub share rewards](https://app.venus.io/#/governance/proposal/679?chainId=56)
- [VIP-665: October allocation and conversion route](https://app.venus.io/#/governance/proposal/665?chainId=56)

#### Voting options

- **For**: Execute the proposal
- **Against**: Do not execute the proposal
- **Abstain**: Abstain from voting`,
      forDescription: "I agree that Venus Protocol should proceed with this proposal",
      againstDescription: "I do not think that Venus Protocol should proceed with this proposal",
      abstainDescription: "I am indifferent to whether Venus Protocol proceeds or not",
    },
    ProposalType.REGULAR,
  );

export default vip686;
