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
// less is owed and the difference stays in the Store for Q1 (~226 XVS per day early). Rechecked on 2026-12-28:
// the Store was still empty and the speed unchanged at block 141,951,500, so the linear estimate holds.
export const XVS_SHORTFALL_GRANT = parseUnits("48432", 18);

// Q1 2027 Base Reward allocation: 308.7 XVS/day × 90 days (6 Jan – 5 Apr 2027).
export const XVS_Q1_BASE_GRANT = parseUnits("27783", 18);

export const XVS_GRANT_AMOUNT = XVS_SHORTFALL_GRANT.add(XVS_Q1_BASE_GRANT); // 76,215 XVS

// New XVS Vault reward speed: 308.7 XVS/day, the base allocation only.
// 308.7 / 192,000 blocks/day (repo convention) = 0.0016078125 XVS per block.
export const NEW_XVS_VAULT_SPEED = parseUnits("0.0016078125", 18);

// ---------------------------------------------------------------------------------------------------
// Fallback oracles for wBETH, asBNB and slisBNB (BNB Chain Core).
// ---------------------------------------------------------------------------------------------------

export const WBETH = "0xa2E3356610840701BDf5611a53974510Ae27E2e1";
export const ASBNB = "0x77734e70b6E88b4d82fE632a168EDf6e700912b6";
export const SLISBNB = "0xB0b84D294e0C75A6abe60171b70edEb2EFd14A1B";
export const ETH = "0x2170Ed0880ac9A755fd29B2688956BD959F933F8";
export const SLISBNB_STAKE_MANAGER = "0x1adB950d8bB3dA4bE104211D5AB038628e477fE6";

// TODO(SC): NOT DEPLOYED YET. Placeholders: the CREATE addresses of deployer 0x9b0A3EAE7f174937d31745B710BbeA68e9D1BEf7
// at nonces 121–123 (BSC block 141,951,241), in the order of the oracle repo's
// deploy/32-deploy-bnb-lst-redstone-fallback-oracles.ts. They hold only if that deployer sends exactly these three
// deployments next. Replace them with the addresses in oracle deployments/bscmainnet/{WBETH,SlisBNB,AsBNB}RedStoneOracle.json
// before proposing; the simulation checks how each contract is wired.
// wBETH.exchangeRate() × RedStone ETH/USD
export const WBETH_REDSTONE_ORACLE = "0xac864Ac409035828ab7f5b6886B8091c7DF84Faa";
// StakeManager.convertSnBnbToBnb(1e18) × RedStone BNB/USD
export const SLISBNB_REDSTONE_ORACLE = "0x0aF4D77e82007772A2dF96F3Af60946312f13Aa2";
// asBNB minter.convertToTokens(1e18) × SLISBNB_REDSTONE_ORACLE
export const ASBNB_REDSTONE_ORACLE = "0x2a0e20Fad44A17aE2e8f86F1Af54126e7985c6F2";

export const FALLBACK_ROLE = 2; // ResilientOracle OracleRole: MAIN 0, PIVOT 1, FALLBACK 2

export const FALLBACK_ORACLES = [
  { symbol: "wBETH", asset: WBETH, oracle: WBETH_REDSTONE_ORACLE },
  { symbol: "slisBNB", asset: SLISBNB, oracle: SLISBNB_REDSTONE_ORACLE },
  { symbol: "asBNB", asset: ASBNB, oracle: ASBNB_REDSTONE_ORACLE },
];

// Same pattern as the THE fallback in VIP-642. The Normal Timelock holds both permissions on the ResilientOracle.
const fallbackOracleCommands = () =>
  FALLBACK_ORACLES.flatMap(({ asset, oracle }) => [
    {
      target: bscmainnet.RESILIENT_ORACLE,
      signature: "setOracle(address,address,uint8)",
      params: [asset, oracle, FALLBACK_ROLE],
    },
    {
      target: bscmainnet.RESILIENT_ORACLE,
      signature: "enableOracle(address,uint8,bool)",
      params: [asset, FALLBACK_ROLE, true],
    },
  ]);

// ---------------------------------------------------------------------------------------------------
// Treasury withdrawal: 1,400,000 stablecoins to the Finance Team Recipient.
// ---------------------------------------------------------------------------------------------------

// Same Finance Team Recipient wallet as VIP-594 and VIP-648.
export const FINANCE_RECIPIENT = "0x5e7bb1f600e42bc227755527895a282f782555ec";

export const USDT = "0x55d398326f99059fF775485246999027B3197955"; // 18 decimals
export const USDC = "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d"; // 18 decimals
// Liquidity Hubs (VIP-650). Shares have 24 decimals (18 + decimalsOffset 6).
export const VHUSDT = "0x18AfDACF30F8671021dec4b78297E39d2FE87226";
export const VHUSDC = "0x9D2D9592cF8DFbf59107fAab703d08494BE14617";

export const USDT_TO_RECIPIENT = parseUnits("700000", 18);
export const USDC_TO_RECIPIENT = parseUnits("700000", 18);

// Hub shares redeemed back into the Treasury before the transfer: convertToShares(600,000) at block
// 141,950,700. At that block the Treasury held 106,411.19 USDT and 106,310.93 USDC liquid, so liquid +
// redeemed covers each 700,000 transfer with a ~6.4k USDT / ~6.3k USDC margin, which stays in the
// Treasury. Hub fees are 0 and the share price only rises with yield, so the shares buy at least
// 600,000 at execution unless a Hub source takes a loss.
// withdrawTreasuryBEP20 silently clamps to the Treasury balance, so the simulation asserts that
// liquid + previewRedeem(shares) >= 700,000 before execution. RECHECK RIGHT BEFORE PROPOSING.
export const VHUSDT_TO_REDEEM = BigNumber.from("592807801488607764066440216028");
export const VHUSDC_TO_REDEEM = BigNumber.from("591448928626676331076025052884");

const treasuryWithdrawalCommands = () =>
  [
    { hub: VHUSDT, shares: VHUSDT_TO_REDEEM, asset: USDT, amount: USDT_TO_RECIPIENT },
    { hub: VHUSDC, shares: VHUSDC_TO_REDEEM, asset: USDC, amount: USDC_TO_RECIPIENT },
  ].flatMap(({ hub, shares, asset, amount }) => [
    // Move the Hub shares to the Normal Timelock, which can redeem them (VTreasury cannot approve).
    {
      target: bscmainnet.VTREASURY,
      signature: "withdrawTreasuryBEP20(address,uint256,address)",
      params: [hub, shares, bscmainnet.NORMAL_TIMELOCK],
    },
    // Redeem every share moved, with the assets going back to the Treasury: nothing is left on the Timelock.
    {
      target: hub,
      signature: "redeem(uint256,address,address)",
      params: [shares, bscmainnet.VTREASURY, bscmainnet.NORMAL_TIMELOCK],
    },
    // Pay exactly 700,000 from the Treasury's liquid balance. The surplus stays in the Treasury.
    {
      target: bscmainnet.VTREASURY,
      signature: "withdrawTreasuryBEP20(address,uint256,address)",
      params: [asset, amount, FINANCE_RECIPIENT],
    },
  ]);

export const vip688 = () => {
  const meta = {
    version: "v2",
    title:
      "VIP-688 [BNB Chain] XVS Vault Q4 2026 Shortfall and Q1 2027 Rewards, LST Fallback Oracles and Treasury Withdrawal",
    description: `#### Summary

If passed, this proposal will, on BNB Chain:

- **XVS Vault**: pay XVS Vault stakers the rewards that have already accrued but that the XVS Store can no longer pay, fund the Q1 2027 Base Reward allocation, and lower the XVS Vault reward speed to the base allocation of 308.7 XVS/day.
- **Fallback oracles**: add a RedStone-based fallback oracle to wBETH, asBNB and slisBNB in the Core Pool.
- **Treasury withdrawal**: transfer 700,000 USDT and 700,000 USDC from the Venus Treasury to the Finance Team Recipient wallet [PURPOSE: TBD].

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

#### Fallback oracles for wBETH, asBNB and slisBNB

The ResilientOracle validates each Core Pool market's main price against a pivot oracle. When the two disagree beyond the asset's bound and the asset has no fallback oracle, no price is returned, and the market cannot be used until the oracles agree again. wBETH, asBNB and slisBNB have no fallback. During the market drop on 4 December 2026, the Atlas pivot stalled. Analysis by the Venus team found that wBETH had no valid price for 100 seconds, asBNB for 386 seconds and slisBNB for 373 seconds. asBNB is priced through slisBNB, so it also loses its price whenever slisBNB does.

This proposal adds a RedStone-based fallback oracle to each of the three assets:

- **wBETH**: wBETH exchange rate × RedStone ETH/USD ([WBETHOracle](https://bscscan.com/address/${WBETH_REDSTONE_ORACLE}))
- **slisBNB**: slisBNB StakeManager exchange rate × RedStone BNB/USD ([SlisBNBOracle](https://bscscan.com/address/${SLISBNB_REDSTONE_ORACLE}))
- **asBNB**: asBNB exchange rate × slisBNB exchange rate × RedStone BNB/USD ([AsBNBOracle](https://bscscan.com/address/${ASBNB_REDSTONE_ORACLE}), which takes its slisBNB price from the slisBNB fallback above)

Each fallback is a new instance of the contract the asset's main oracle already uses, with the [RedStoneOracle](https://bscscan.com/address/0x8455EFA4D7Ff63b8BFD96AdD889483Ea7d39B70a) as its USD source. As with the main oracles, it has no growth-rate cap. The exchange rates come from the same on-chain contracts the main oracles read. The RedStone [ETH/USD](https://bscscan.com/address/0x9cF19D284862A66378c304ACAcB0E857EBc3F856) and [BNB/USD](https://bscscan.com/address/0x8dd2D85C7c28F43F965AE4d9545189C7D022ED0e) feeds are the ones the RedStoneOracle already uses for the ETH and BNB fallbacks, so its configuration does not change.

The main and pivot oracles are unchanged, and so are the BoundValidator bounds (±5% for all three assets). The fallback is read only when the main and pivot prices disagree or one of them fails. In that case the ResilientOracle returns the fallback price if it agrees with the pivot. Otherwise it returns the main price if the main price agrees with the fallback.

The Venus team replayed 4 December with these fallbacks. The time without a price fell from 100 seconds to under 1 second for wBETH. For asBNB and slisBNB it fell to 43 seconds; the remaining time is when BNB itself had no valid price. From 11 November to 11 December 2026, the largest deviation of any of the three fallback prices from the main price was 0.50% (wBETH), against the 5% bound. At BNB Chain block 141,951,019 (28 December 2026), the fallback prices were within 0.09% of the main prices.

**Actions**

- **Actions 4–9**: for wBETH, slisBNB and asBNB, call \`setOracle(asset, fallback oracle, FALLBACK)\` and \`enableOracle(asset, FALLBACK, true)\` on the [ResilientOracle](https://bscscan.com/address/0x6592b5DE802159F3E74B2486b091D11a8256ab8A).

#### Treasury withdrawal: 1,400,000 stablecoins

This proposal transfers **700,000 USDT and 700,000 USDC** from the [Venus Treasury](https://bscscan.com/address/0xF322942f644A996A617BD29c16bd7d231d9F35E9) to the Finance Team Recipient wallet ([0x5e7BB1F600e42bc227755527895a282f782555ec](https://bscscan.com/address/0x5e7BB1F600e42bc227755527895a282f782555ec)) [PURPOSE: TBD]. The same wallet received the Treasury withdrawals in [VIP-594](https://app.venus.io/#/governance/proposal/594?chainId=56) and [VIP-648](https://app.venus.io/#/governance/proposal/648?chainId=56).

Since [VIP-664](https://app.venus.io/#/governance/proposal/664?chainId=56), most of the Treasury's stablecoins are held as Liquidity Hub shares. At BNB Chain block 141,950,700, the Treasury held:

- USDT: 106,411.19 liquid and 748,503.79 in the USDT Hub (vhUSDT)
- USDC: 106,310.93 liquid and 809,573.77 in the USDC Hub (vhUSDC)

**Actions**

For each token, the Normal Timelock:

- **Actions 10 and 13**: withdraw Hub shares worth ~600,000 from the Treasury: 592,807.80 vhUSDT ([USDT Hub](https://bscscan.com/address/0x18AfDACF30F8671021dec4b78297E39d2FE87226)) and 591,448.93 vhUSDC ([USDC Hub](https://bscscan.com/address/0x9D2D9592cF8DFbf59107fAab703d08494BE14617)).
- **Actions 11 and 14**: redeem all of those shares, with the Treasury as the receiver of the assets.
- **Actions 12 and 15**: transfer exactly 700,000 of the token from the Treasury to the Finance Team Recipient.

The recipient receives exactly 700,000 USDT and 700,000 USDC. At the snapshot, the redeemed amounts plus the Treasury's liquid balances exceed what is needed by ~6,400 USDT and ~6,300 USDC, and the Hub share price only rises with yield, so the surplus stays in the Treasury. No shares or tokens are left on the Normal Timelock. Afterwards the Treasury keeps ~148,500 USDT and ~209,600 USDC in the Hubs, plus its liquid surplus. Both Hubs have no redemption fee, and the redemptions are served by their Core Pool sources: Core vUSDC utilization rises from ~67.7% to ~69.1%, and vUSDT from ~66.2% to ~66.4%.

#### Security and additional considerations

- **VIP execution simulation**: in a simulation environment, we validated that all actions execute successfully and produce the expected state.
- **Permissions**: the Normal Timelock already holds every permission these calls need, including \`setOracle\` and \`enableOracle\` on the ResilientOracle, so no grants are included. Hub \`redeem\` is the standard ERC-4626 call by the share owner.
- **XVS Vault**: the simulation checks that the XVS Store receives the treasury residual plus the grant, that the speed is set to 308.7 XVS/day, and that a staker with a recorded debt is paid in full on the next claim.
- **Fallback oracles**: the simulation checks each fallback oracle's wiring and that its price is within 1% of the current price. With the pivot moved 10% away, all three assets have no price before the VIP and their main price after it. With the main oracle failing, they get the fallback price.
- **Depeg behaviour**: if one of these assets trades on chain more than 5% below its redemption rate, the main and fallback prices both follow the redemption rate and agree with each other. The ResilientOracle then returns the redemption-rate price where today it would return none. DeviationSentinel covers wBETH and slisBNB for this case, lowering their collateral factor to zero while keeping liquidations open. asBNB has no DEX pool deep enough for DeviationSentinel to monitor.
- **RedStone freshness**: the RedStone BNB/USD feed is pushed about every 60 seconds and is accepted for 100 seconds. If RedStone stops pushing, the slisBNB and asBNB fallbacks return no price, which leaves those assets in the same state as today.
- **Treasury withdrawal**: \`withdrawTreasuryBEP20\` sends at most the Treasury's balance, so before execution the simulation checks that the Treasury's liquid balance plus the redemption covers each transfer. After execution it checks that the recipient receives exactly 700,000 USDT and 700,000 USDC, that the Treasury's vhUSDT and vhUSDC balances fall by exactly the redeemed shares, and that the Normal Timelock keeps no residual shares or tokens.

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

      // 4–9. Set and enable a RedStone-based FALLBACK oracle for wBETH, slisBNB and asBNB.
      ...fallbackOracleCommands(),

      // 10–15. Treasury withdrawal: 700,000 USDT and 700,000 USDC to the Finance Team Recipient.
      ...treasuryWithdrawalCommands(),
    ],
    meta,
    ProposalType.REGULAR,
  );
};

export default vip688;
