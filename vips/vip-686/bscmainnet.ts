import { parseUnits } from "ethers/lib/utils";
import { batch } from "src/auxiliaryCommandsAggregator";
import { NETWORK_ADDRESSES } from "src/networkAddresses";
import { LzChainId, ProposalType } from "src/types";
import { makeProposal } from "src/utils";

import { SWAP_HELPER } from "../vip-576/bscmainnet";
import { DEVIATION_SENTINEL, KEEPER_ADDRESS as OLD_EBRAKE_KEEPER } from "../vip-590/bscmainnet";
import { ARBITRUMONE_DEVIATION_SENTINEL } from "../vip-616/addresses/arbitrumone";
import { BASEMAINNET_DEVIATION_SENTINEL } from "../vip-616/addresses/basemainnet";
import { ETHEREUM_DEVIATION_SENTINEL } from "../vip-616/addresses/ethereum";
import { DEVIATION_BOUNDED_ORACLE, KEEPER as OLD_DBO_KEEPER } from "../vip-617/bscmainnet";
import { KEEPER as OLD_PRIME_V2_KEEPER, PRIME_LEADERBOARD, PRIME_V2 } from "../vip-637/bscmainnet";
import { CENTRIFUGE_SOURCE_USDC, CENTRIFUGE_SOURCE_USDT, KEEPER as OLD_CENTRIFUGE_KEEPER } from "../vip-666/bscmainnet";
import { HUB_NAV_SENTINEL } from "../vip-673/permissions-bscmainnet";
import { BSTOCK_PAUSE_SENTINEL } from "../vip-680/bscmainnet";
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
// VIP-686 [Multi-Chain]: list a new Noon Capital sUSN Fixed-Term Institutional Loan Vault, price sUSN from Stork
// without Stork's 1-hour age check, and move five backend keeper and signer addresses to new keys.
//
// Terms are the "Noon sUSN Institution fixed-term vault check list" Notion page of 2026-12-09. VIP-684 closed the
// VIP-683 vault on 2026-12-02, and the Critical Guardian closed the VIP-684 one on 2026-12-07; neither is on the Hub.
// ===================================================================================================

export { OLD_SUSN_STORK_FEED };

// sUSN_StorkChainlinkAdapter_Unsafe, oracle repo: the VIP-683 adapter with Stork's unchecked getter
// (getTemporalNumericValueUnsafeV1), so only the ChainlinkOracle's maxStalePeriod judges the value's age.
// Deployed at block 138,325,635.
export const SUSN_STORK_FEED = "0xcd548152AFb7dea121Cc133375C9F2Fc2CC5620d";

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

// ───────────────────────────────────────────────────────────────────────────────────────────────────
// Keeper rotation: each backend keeper and signer moves to a new key, and the old address loses its rights
// ───────────────────────────────────────────────────────────────────────────────────────────────────

const { ACCESS_CONTROL_MANAGER } = NETWORK_ADDRESSES.bscmainnet;

// SwapHelper constructor argument (venus-periphery deployments/bscmainnet/SwapHelper.json); no VIP has set it since.
export const OLD_SWAP_SIGNER = "0x58C450312686B17f0A18a1072d091a0891B8b916";

export const NEW_EBRAKE_KEEPER = "0x7D4C32cB3a5a9c3134f96baF3b8b36B30C23678c";
export const NEW_DBO_KEEPER = "0x26589CA9Db3A78DFA838FfEb71069465f2110F4b";
export const NEW_PRIME_V2_KEEPER = "0x99a3997B3bA6aE507D7cAdf5c9bE47c720b7de3F";
export const NEW_SWAP_SIGNER = "0xF81D0157AFaD8c3c58CD249db9C2d8eCE32dC845";
export const NEW_CENTRIFUGE_KEEPER = "0x3c2ba3c9efa3F27A168965A19Ae902231B6bFad2";

// The trusted-keeper sentinels on BNB Chain (VIP-590, VIP-673, VIP-680)
export const BSC_SENTINELS = [DEVIATION_SENTINEL, HUB_NAV_SENTINEL, BSTOCK_PAUSE_SENTINEL];

// The DeviationSentinel on each remote chain (VIP-616), each checking setTrustedKeeper on that chain's ACM
export const REMOTE_DEVIATION_SENTINELS = [
  { sentinel: ETHEREUM_DEVIATION_SENTINEL, dstChainId: LzChainId.ethereum },
  { sentinel: ARBITRUMONE_DEVIATION_SENTINEL, dstChainId: LzChainId.arbitrumone },
  { sentinel: BASEMAINNET_DEVIATION_SENTINEL, dstChainId: LzChainId.basemainnet },
];

// DeviationBoundedOracle keeper functions (VIP-617)
export const DBO_KEEPER_SIGNATURES = [
  "updateMinPrice(address,uint128)",
  "updateMaxPrice(address,uint128)",
  "exitProtectionMode(address)",
  "syncPriceBoundsAndProtections((address,uint8,uint256)[])",
];

// PrimeV2 cycle functions (VIP-637)
export const PRIME_V2_KEEPER_SIGNATURES = [
  "issue(address)",
  "issueBatch(address[])",
  "burn(address)",
  "burnBatch(address[])",
  "recordCycleSnapshot(uint256)",
];

// PrimeLeaderboard seeding functions (VIP-637): revoked from the old keeper, not granted again, since
// stakersInitialized is true and both now revert
export const PRIME_LEADERBOARD_SEEDING_SIGNATURES = [
  "initializeStakers(address[],uint256[],uint64[])",
  "finalizeInitialization()",
];

// YieldGroupCentrifuge claim functions, on the USDT (VIP-661) and USDC (VIP-666) Centrifuge sources
export const CENTRIFUGE_CLAIM_SIGNATURES = [
  "claimDeposit(address)",
  "claimRedeem(address)",
  "claimCancelDeposit(address)",
  "claimCancelRedeem(address)",
];

const giveCallPermission = (contract: string, signature: string, account: string) => ({
  target: ACCESS_CONTROL_MANAGER,
  signature: "giveCallPermission(address,string,address)",
  params: [contract, signature, account],
});

const revokeCallPermission = (contract: string, signature: string, account: string) => ({
  target: ACCESS_CONTROL_MANAGER,
  signature: "revokeCallPermission(address,string,address)",
  params: [contract, signature, account],
});

export const vip686 = () => {
  const meta = {
    version: "v2",
    title:
      "VIP-686 [Multi-Chain] List the Noon Capital sUSN Fixed-Term Institutional Loan Vault and Rotate Keeper Addresses",
    description: `#### Summary

If passed, this VIP will, on BNB Chain:

1. Price sUSN from Stork's feed without Stork's 1-hour age check, so the ChainlinkOracle's 3,900s limit alone judges freshness
2. List a 30-day fixed-term vault for Noon Capital: up to 150,000 U at a 6% fixed APY, collateralised by 172,812 sUSN
3. Register the vault as a resource of the U Liquidity Hub

And it will move five keeper and signer addresses run by Venus backend services to new keys, on BNB Chain and, for the Emergency Brake keeper, also on Ethereum, Arbitrum One and Base. Each old address loses every right it held.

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

#### Keeper rotation

| Role | Old address | New address |
| --- | --- | --- |
| Emergency Brake keeper | ${OLD_EBRAKE_KEEPER} | ${NEW_EBRAKE_KEEPER} |
| DeviationBoundedOracle keeper | ${OLD_DBO_KEEPER} | ${NEW_DBO_KEEPER} |
| Prime V2 cycle keeper | ${OLD_PRIME_V2_KEEPER} | ${NEW_PRIME_V2_KEEPER} |
| Swap backend signer | ${OLD_SWAP_SIGNER} | ${NEW_SWAP_SIGNER} |
| Liquidity Hub Centrifuge claim keeper | ${OLD_CENTRIFUGE_KEEPER} | ${NEW_CENTRIFUGE_KEEPER} |

Each new address receives exactly the rights the old one uses, and the old one loses them in the same step:

- **Emergency Brake keeper**: trusted keeper of the DeviationSentinel (${DEVIATION_SENTINEL}), HubNavDeviationSentinel (${HUB_NAV_SENTINEL}) and BStockPauseSentinel (${BSTOCK_PAUSE_SENTINEL}) on BNB Chain, and of the DeviationSentinel on Ethereum (${ETHEREUM_DEVIATION_SENTINEL}), Arbitrum One (${ARBITRUMONE_DEVIATION_SENTINEL}) and Base (${BASEMAINNET_DEVIATION_SENTINEL}).
- **DeviationBoundedOracle keeper**: updateMinPrice, updateMaxPrice, exitProtectionMode and syncPriceBoundsAndProtections on the DeviationBoundedOracle (${DEVIATION_BOUNDED_ORACLE}).
- **Prime V2 cycle keeper**: issue, issueBatch, burn, burnBatch and recordCycleSnapshot on PrimeV2 (${PRIME_V2}). The old keeper also loses initializeStakers and finalizeInitialization on the PrimeLeaderboard (${PRIME_LEADERBOARD}); the new one does not get them, because the leaderboard is initialised and both functions now revert.
- **Swap backend signer**: the backendSigner of the SwapHelper (${SWAP_HELPER}), the one key whose signature the SwapHelper accepts for a swap.
- **Liquidity Hub Centrifuge claim keeper**: claimDeposit, claimRedeem, claimCancelDeposit and claimCancelRedeem on the USDT (${CENTRIFUGE_SOURCE_USDT}) and USDC (${CENTRIFUGE_SOURCE_USDC}) Centrifuge sources.

#### Actions

1. Point sUSN's ChainlinkOracle (${CHAINLINK_ORACLE}) feed at the new adapter: setTokenConfig(sUSN, ${SUSN_STORK_FEED}, ${MAX_STALE_PERIOD}).
2. Create the Noon Capital vault on the InstitutionalVaultController (${INSTITUTIONAL_VAULT_CONTROLLER}): createVault(...).
3. Register the vault on the U Hub's FRV source: addResource(${NOON_VAULT}, ${ADAPTER_FRV}).
4. On each of the three BNB Chain sentinels: setTrustedKeeper(${NEW_EBRAKE_KEEPER}, true), then setTrustedKeeper(${OLD_EBRAKE_KEEPER}, false).
5. On the DeviationSentinel on Ethereum, Arbitrum One and Base, through the Omnichain Governance Executor: the same two calls.
6. On the SwapHelper: setBackendSigner(${NEW_SWAP_SIGNER}).
7. On the AccessControlManager, for each of the four DeviationBoundedOracle keeper functions: giveCallPermission to ${NEW_DBO_KEEPER}, revokeCallPermission from ${OLD_DBO_KEEPER}.
8. On the AccessControlManager, for each of the five PrimeV2 cycle functions: giveCallPermission to ${NEW_PRIME_V2_KEEPER}, revokeCallPermission from ${OLD_PRIME_V2_KEEPER}; then revokeCallPermission of the two PrimeLeaderboard seeding functions from ${OLD_PRIME_V2_KEEPER}.
9. On the AccessControlManager, for each of the four claim functions on each Centrifuge source: giveCallPermission to ${NEW_CENTRIFUGE_KEEPER}, revokeCallPermission from ${OLD_CENTRIFUGE_KEEPER}.

Steps 7 to 9 (34 calls) run as one batch of the AuxiliaryCommandsAggregator, which holds the AccessControlManager's admin role only while the batch runs.

The Normal Timelock already holds every function this VIP calls on BNB Chain, and setTrustedKeeper on each remote DeviationSentinel.

#### Notes

- The keepers' backend services switch to the new keys when this VIP executes. Until they do, the services sign with keys that no longer hold any right, and the keeper jobs on these contracts fail without effect.
- The SwapHelper accepts one signer at a time, so swaps signed with the old key revert from step 6 until the backend signs with the new key.
- The Risk Steward and interest accrual keeper is rotated off chain: the functions it calls are open to any caller, so it holds no right to move.
- The remote chains apply step 5 after their own timelock delay, so on Ethereum, Arbitrum One and Base the old Emergency Brake keeper stays trusted until then.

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

      // ────────────────────────────────────────────────────────────────
      // 4. Emergency Brake keeper, BNB Chain: DeviationSentinel, HubNavDeviationSentinel, BStockPauseSentinel
      // ────────────────────────────────────────────────────────────────
      ...BSC_SENTINELS.flatMap(sentinel => [
        { target: sentinel, signature: "setTrustedKeeper(address,bool)", params: [NEW_EBRAKE_KEEPER, true] },
        { target: sentinel, signature: "setTrustedKeeper(address,bool)", params: [OLD_EBRAKE_KEEPER, false] },
      ]),

      // ────────────────────────────────────────────────────────────────
      // 5. Emergency Brake keeper, Ethereum, Arbitrum One and Base: DeviationSentinel
      // ────────────────────────────────────────────────────────────────
      ...REMOTE_DEVIATION_SENTINELS.flatMap(({ sentinel, dstChainId }) => [
        {
          target: sentinel,
          signature: "setTrustedKeeper(address,bool)",
          params: [NEW_EBRAKE_KEEPER, true],
          dstChainId,
        },
        {
          target: sentinel,
          signature: "setTrustedKeeper(address,bool)",
          params: [OLD_EBRAKE_KEEPER, false],
          dstChainId,
        },
      ]),

      // ────────────────────────────────────────────────────────────────
      // 6. Swap backend signer: owner-only, so outside the batch. SwapHelper accepts one signer, so the old one's
      //    signatures stop here
      // ────────────────────────────────────────────────────────────────
      { target: SWAP_HELPER, signature: "setBackendSigner(address)", params: [NEW_SWAP_SIGNER] },

      // The 34 ACM calls below would push propose() past BNB Chain's block gas limit, so they run as one aggregator
      // batch. Calls on the ACM itself need no grant to the aggregator.
      batch(
        [
          // ────────────────────────────────────────────────────────────────
          // 7. DeviationBoundedOracle keeper (8 calls)
          // ────────────────────────────────────────────────────────────────
          ...DBO_KEEPER_SIGNATURES.flatMap(sig => [
            giveCallPermission(DEVIATION_BOUNDED_ORACLE, sig, NEW_DBO_KEEPER),
            revokeCallPermission(DEVIATION_BOUNDED_ORACLE, sig, OLD_DBO_KEEPER),
          ]),

          // ────────────────────────────────────────────────────────────────
          // 8. Prime V2 cycle keeper (12 calls)
          // ────────────────────────────────────────────────────────────────
          ...PRIME_V2_KEEPER_SIGNATURES.flatMap(sig => [
            giveCallPermission(PRIME_V2, sig, NEW_PRIME_V2_KEEPER),
            revokeCallPermission(PRIME_V2, sig, OLD_PRIME_V2_KEEPER),
          ]),
          ...PRIME_LEADERBOARD_SEEDING_SIGNATURES.map(sig =>
            revokeCallPermission(PRIME_LEADERBOARD, sig, OLD_PRIME_V2_KEEPER),
          ),

          // ────────────────────────────────────────────────────────────────
          // 9. Liquidity Hub Centrifuge claim keeper, on the USDT and USDC Centrifuge sources (16 calls)
          // ────────────────────────────────────────────────────────────────
          ...CENTRIFUGE_CLAIM_SIGNATURES.flatMap(sig => [
            giveCallPermission(CENTRIFUGE_SOURCE_USDT, sig, NEW_CENTRIFUGE_KEEPER),
            revokeCallPermission(CENTRIFUGE_SOURCE_USDT, sig, OLD_CENTRIFUGE_KEEPER),
          ]),
          ...CENTRIFUGE_CLAIM_SIGNATURES.flatMap(sig => [
            giveCallPermission(CENTRIFUGE_SOURCE_USDC, sig, NEW_CENTRIFUGE_KEEPER),
            revokeCallPermission(CENTRIFUGE_SOURCE_USDC, sig, OLD_CENTRIFUGE_KEEPER),
          ]),
        ],
        { raw: true },
      ),
    ],
    meta,
    ProposalType.REGULAR,
  );
};

export default vip686;
