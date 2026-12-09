import { parseUnits } from "ethers/lib/utils";
import { ProposalType } from "src/types";
import { makeProposal } from "src/utils";

import {
  ADAPTER_FRV,
  CHAINLINK_ORACLE,
  INSTITUTIONAL_VAULT_CONTROLLER,
  INSTITUTION_NAME,
  INSTITUTION_OPERATOR,
  LIQUIDATION_ADAPTER,
  LIQUIDATOR_BOT,
  MAX_STALE_PERIOD,
  SUSN_STORK_FEED as OLD_SUSN_STORK_FEED,
  OPS_FUND_MULTISIG,
  POSITION_TOKEN_ID,
  STORK,
  SUSN,
  SUSN_STORK_FEED_ID,
  U,
  U_FRV_SOURCE,
} from "../vip-683/bscmainnet";

// ===================================================================================================
// VIP-686 [BNB Chain]: list a new Noon Capital sUSN Fixed-Term Institutional Loan Vault, and price sUSN from Stork
// without Stork's 1-hour age check.
//
// Terms are the "Noon sUSN Institution fixed-term vault check list" Notion page of 2026-12-09. VIP-683 and VIP-684
// listed the earlier Noon vaults; both were cancelled and closed on 2026-12-07 and are no longer Hub resources.
// ===================================================================================================

export { OLD_SUSN_STORK_FEED };

// sUSN_StorkChainlinkAdapter_Unsafe, oracle repo: the VIP-683 adapter with Stork's unchecked getter
// (getTemporalNumericValueUnsafeV1), so only the ChainlinkOracle's maxStalePeriod judges the value's age.
// PLACEHOLDER until it is deployed on BNB Chain: replace with the deployed address before proposing.
export const SUSN_STORK_FEED = "0x000000000000000000000000000000000000dEaD";

// controller.predictVaultAddress(INSTITUTION_OPERATOR) at institutionNonce 2 (VIP-683 used 0, VIP-684 used 1), from
// the current vaultImplementation. Execution precondition: until this VIP executes, no other vault may be created for
// this operator (createVault is also held by the Fast-track Timelock and the Critical Guardian) and vaultImplementation
// must not change. Either moves the vault to another address, and addResource on that empty address reverts the VIP.
export const NOON_VAULT = "0x920E4A51643F2ff4679025ec0f759858d82a9a30";

export const FIXED_APY = 600; // 6% (bps)
export const RESERVE_FACTOR = parseUnits("0.1", 18); // 10% -> 5.4% supply APY
export const MIN_BORROW_CAP = parseUnits("10", 18);
export const MAX_BORROW_CAP = parseUnits("150000", 18);
export const MIN_SUPPLIER_DEPOSIT = 0;
export const OPEN_DURATION = 86400; // 1 day
export const LOCK_DURATION = 2592000; // 30 days
export const SETTLEMENT_WINDOW = 259200; // 3 days

export const IDEAL_COLLATERAL_AMOUNT = parseUnits("172812", 18);
export const MARGIN_RATE = parseUnits("0.0001", 18); // 0.01%
export const MARGIN_AMOUNT = IDEAL_COLLATERAL_AMOUNT.mul(MARGIN_RATE).div(parseUnits("1", 18)); // 17.2812 sUSN

export const LIQUIDATION_THRESHOLD = parseUnits("0.86", 18);
export const LIQUIDATION_INCENTIVE = parseUnits("1.1", 18); // 10% bonus
export const LATE_PENALTY_RATE = parseUnits("1.1", 18); // 10% late penalty

export const VAULT_NAME = "FRV Noon sUSN 09DEC2026 30";
export const VAULT_SYMBOL = "FRV-nn-09DEC2026-30";

export const vaultConfig = [
  U, // supplyAsset
  FIXED_APY, // fixedAPY (bps)
  RESERVE_FACTOR, // reserveFactor
  MIN_BORROW_CAP, // minBorrowCap
  MAX_BORROW_CAP, // maxBorrowCap
  MIN_SUPPLIER_DEPOSIT, // minSupplierDeposit
  OPEN_DURATION, // openDuration
  LOCK_DURATION, // lockDuration
  SETTLEMENT_WINDOW, // settlementWindow
];
export const instConfig = [
  SUSN, // collateralAsset
  IDEAL_COLLATERAL_AMOUNT, // idealCollateralAmount
  MARGIN_RATE, // marginRate
  INSTITUTION_OPERATOR, // institutionOperator
  POSITION_TOKEN_ID, // positionTokenId (overwritten)
];
export const riskConfig = [
  LIQUIDATION_THRESHOLD, // liquidationThreshold
  LIQUIDATION_INCENTIVE, // liquidationIncentive
  LATE_PENALTY_RATE, // latePenaltyRate
];

export const vip686 = () => {
  const meta = {
    version: "v2",
    title: "VIP-686 [BNB Chain] List the Noon Capital sUSN Fixed-Term Institutional Loan Vault",
    description: `#### Summary

If passed, this VIP will, on BNB Chain:

1. Price sUSN from Stork's feed without Stork's 1-hour age check, so the ChainlinkOracle's 3,900s limit alone judges freshness
2. List a 30-day fixed-term vault for Noon Capital: up to 150,000 U at a 6% fixed APY, collateralised by 172,812 sUSN
3. Register the vault as a resource of the U Liquidity Hub

#### sUSN oracle

VIP-683 priced sUSN through the StorkChainlinkAdapter ${OLD_SUSN_STORK_FEED}, which reads Stork (${STORK}, feed ${SUSN_STORK_FEED_ID}) with Stork's own 1-hour age check. The feed is pushed hourly, about 20 seconds after its value turns one hour old, so every sUSN price read reverted for those seconds each hour, blocking drawdown, collateral withdrawal during Lock and liquidations.

The new adapter ${SUSN_STORK_FEED} reads the same feed without that check. The ChainlinkOracle keeps its 3,900s maxStalePeriod for sUSN: one hourly push plus 5 minutes. Between 16 November and 9 December 2026 the value was at most 3,624 seconds old when the next push landed. sUSN stays priced by the ChainlinkOracle alone on the ResilientOracle.

#### Vault terms

- Vault: ${NOON_VAULT} · Share: ${VAULT_NAME} (${VAULT_SYMBOL})
- Loan asset: U (${U}) · Collateral: sUSN (${SUSN})
- Institution operator: ${INSTITUTION_OPERATOR}
- Fixed APY: 6% · Reserve factor: 10% (5.4% supply APY)
- Borrow cap: min 10 U / max 150,000 U · Minimum supplier deposit: none
- Open: 1 day · Lock: 30 days · Settlement window: 3 days
- Collateral: 172,812 sUSN (≈ $214,287 at $1.24) · Margin rate: 0.01% (17.2812 sUSN)
- Liquidation threshold: 86% · Liquidation incentive: 10% · Late penalty: 10%

At the full drawdown the loan is ≈70% of the collateral value. With the coupon (≈150,740 U) it reaches the 86% threshold if sUSN falls ≈18%, to ≈$1.014. The 80% margin call (≈$1.090) is monitored off-chain.

The liquidator bot ${LIQUIDATOR_BOT} and the Venus Operational Fund Multisig ${OPS_FUND_MULTISIG} are already whitelisted on the LiquidationAdapter (${LIQUIDATION_ADAPTER}) for every institutional vault.

**Liquidity Hub.** The vault becomes a resource of the U Hub's FRV source (${U_FRV_SOURCE}) behind the AdapterFRV ${ADAPTER_FRV}.

**Considerations.**

- The 0.01% margin lets Noon open the vault with 17.2812 sUSN and deposit the rest during the 1-day Open period. If the collateral is incomplete when Open ends and at least 10 U was raised, the vault fails: lenders get their U back without interest and share the margin (≈ $21).
- USN is valued at $1, so a USN depeg would not lower sUSN's price. Noon issues sUSN and borrows against it.
- If the feed goes over 3,900 seconds without a push, sUSN pricing reverts until the next push.
- Noon can pause sUSN on BNB Chain or blacklist any address, the vault included.
- Precondition: until execution, no other vault may be created for ${INSTITUTION_OPERATOR} and the vault implementation must not change.

#### Actions

1. Point sUSN's ChainlinkOracle (${CHAINLINK_ORACLE}) feed at the new adapter: setTokenConfig(sUSN, ${SUSN_STORK_FEED}, ${MAX_STALE_PERIOD}).
2. Create the Noon Capital vault on the InstitutionalVaultController (${INSTITUTIONAL_VAULT_CONTROLLER}): createVault(...).
3. Register the vault on the U Hub's FRV source: addResource(${NOON_VAULT}, ${ADAPTER_FRV}).

The Normal Timelock already holds every function this VIP calls.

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
      // Before createVault, which reverts unless the ResilientOracle prices sUSN.
      {
        target: CHAINLINK_ORACLE,
        signature: "setTokenConfig((address,address,uint256))",
        params: [[SUSN, SUSN_STORK_FEED, MAX_STALE_PERIOD]],
      },
      {
        target: INSTITUTIONAL_VAULT_CONTROLLER,
        signature:
          "createVault((address,uint256,uint256,uint256,uint256,uint256,uint40,uint40,uint40)," +
          "(address,uint256,uint256,address,uint256),(uint256,uint256,uint256),string,string,string)",
        params: [vaultConfig, instConfig, riskConfig, VAULT_NAME, VAULT_SYMBOL, INSTITUTION_NAME],
      },
      {
        target: U_FRV_SOURCE,
        signature: "addResource(address,address)",
        params: [NOON_VAULT, ADAPTER_FRV],
      },
    ],
    meta,
    ProposalType.REGULAR,
  );
};

export default vip686;
