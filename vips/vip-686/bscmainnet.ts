import { BigNumber } from "ethers";
import { formatUnits, parseUnits } from "ethers/lib/utils";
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
  CAPO_SNAPSHOT_INTERVAL,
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
// VIP-686 [BNB Chain, Ethereum, Arbitrum One, Base]: list a new Noon Capital sUSN Fixed-Term Institutional Loan Vault, price sUSN from Stork
// without Stork's 1-hour age check, move five backend keeper and signer addresses to new keys, update the CAPO
// parameters of five oracles on Ethereum and Base, and lower the BNB Chain Core FDUSD caps below usage.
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

// ───────────────────────────────────────────────────────────────────────────────────────────────────
// CAPO update on Ethereum and Base, the VIP-683 method: growth rate = highest 15-day annualised yield over the past
// year, rounded up to the next 0.5%, 2% floor (sUSDe set to 15%, as on BNB Chain). Snapshot gap = one month of growth
// at the new rate, changed only where the current gap is larger. The interval stays 30 days.
// ───────────────────────────────────────────────────────────────────────────────────────────────────

// Exchange rates below were read at these blocks, and the reset snapshots are stamped with their times.
export const ETHEREUM_CAPO_SEED_BLOCK = 26599242;
export const ETHEREUM_CAPO_SEED_TIMESTAMP = 1796899019; // 2026-12-10T10:36:59Z
export const BASEMAINNET_CAPO_SEED_BLOCK = 68543480;
export const BASEMAINNET_CAPO_SEED_TIMESTAMP = 1796899071; // 2026-12-10T10:37:51Z

const bps = (exchangeRate: BigNumber, gapBps: number) => exchangeRate.mul(gapBps).div(10000);

type CapoUpdate = {
  name: string;
  oracle: string;
  dstChainId: LzChainId;
  annualGrowthRate: BigNumber;
  // Present when the snapshot is reset to exchangeRate + gap at timestamp. setGap: the gap itself changes too.
  reseed?: { exchangeRate: BigNumber; gap: BigNumber; setGap: boolean; timestamp: number };
};

const SUSDS_SEED_RATE = BigNumber.from("1119272083050565308");
const BASE_WSTETH_SEED_RATE = BigNumber.from("1251473454955466183");

export const CAPO_UPDATES: CapoUpdate[] = [
  {
    name: "sUSDe",
    oracle: "0xaE847E81ff6dD2bdFB1fD563ccB4f848c74D2B70",
    dstChainId: LzChainId.ethereum,
    annualGrowthRate: parseUnits("0.15", 18), // from 28.27%
    reseed: {
      exchangeRate: BigNumber.from("1262679521487172805"),
      gap: BigNumber.from("27758545482379548"), // unchanged, 2.2%
      setGap: false,
      timestamp: ETHEREUM_CAPO_SEED_TIMESTAMP,
    },
  },
  {
    name: "sUSDS",
    oracle: "0xEC3865a8a5DCb8C507781DA17A38b754E3d01C50",
    dstChainId: LzChainId.ethereum,
    annualGrowthRate: parseUnits("0.045", 18), // from 16.24%
    reseed: {
      exchangeRate: SUSDS_SEED_RATE,
      gap: bps(SUSDS_SEED_RATE, 38), // from 1.27%
      setGap: true,
      timestamp: ETHEREUM_CAPO_SEED_TIMESTAMP,
    },
  },
  {
    name: "weETHs",
    oracle: "0x47F7A7f3486b08A019E0c10Af969ADC4B6E415Cd",
    dstChainId: LzChainId.ethereum,
    annualGrowthRate: parseUnits("0.04", 18), // from 4.52%
    reseed: {
      exchangeRate: BigNumber.from("1068886201704153265"),
      gap: BigNumber.from("3904016098263516"), // unchanged, 0.36%
      setGap: false,
      timestamp: ETHEREUM_CAPO_SEED_TIMESTAMP,
    },
  },
  // Snapshot refreshed on 2026-12-04, so only the growth rate changes; the 0.17% gap stays.
  {
    name: "LBTC",
    oracle: "0x54B033D102db7DD734E0Ad649463E90fFA78D853",
    dstChainId: LzChainId.ethereum,
    annualGrowthRate: parseUnits("0.025", 18), // from 2%
  },
  // CAPO is off on this oracle (no growth rate, interval or snapshot), so this is its first snapshot.
  {
    name: "wstETH (Base)",
    oracle: "0xDDD4F0836c8016E11fC6741A4886E97B3c3d20C1",
    dstChainId: LzChainId.basemainnet,
    annualGrowthRate: parseUnits("0.035", 18),
    reseed: {
      exchangeRate: BASE_WSTETH_SEED_RATE,
      gap: bps(BASE_WSTETH_SEED_RATE, 29),
      setGap: true,
      timestamp: BASEMAINNET_CAPO_SEED_TIMESTAMP,
    },
  },
];

// ───────────────────────────────────────────────────────────────────────────────────────────────────
// FDUSD wind-down, BNB Chain Core: both caps go below current usage (≈3.27M supplied, ≈2.76M borrowed), so new
// supply and new borrowing stop. CF stays at 65%.
// ───────────────────────────────────────────────────────────────────────────────────────────────────

export const CORE_COMPTROLLER = NETWORK_ADDRESSES.bscmainnet.UNITROLLER;
export const VFDUSD = "0xC4eF4229FEc74Ccfe17B2bdeF7715fAC740BA0ba";
export const FDUSD_SUPPLY_CAP = parseUnits("3200000", 18); // from 4,500,000
export const FDUSD_BORROW_CAP = parseUnits("2700000", 18); // from 4,500,000

const pct = (rate: BigNumber) => `${+formatUnits(rate.mul(100), 18)}%`;
const capoList = CAPO_UPDATES.map(({ name, oracle, annualGrowthRate, reseed }) => {
  const snapshot = reseed
    ? `snapshot reset to ${formatUnits(reseed.exchangeRate.add(reseed.gap), 18)} (gap ${pct(
        reseed.gap.mul(parseUnits("1", 18)).div(reseed.exchangeRate),
      )}${reseed.setGap ? ", new" : ", unchanged"})`
    : "snapshot and gap unchanged";
  return `- **${name}** (${oracle}): growth rate ${pct(annualGrowthRate)}, ${snapshot}`;
}).join("\n");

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
      "VIP-686 [BNB Chain, Ethereum, Arbitrum One, Base] sUSN Oracle Fix and Noon Capital Vault, Keeper Rotation, CAPO Update and FDUSD Caps",
    description: `#### Summary

If passed, this VIP will:

1. **sUSN oracle fix and Noon Capital vault (BNB Chain)**: price sUSN from Stork without Stork's 1-hour age check, and list a 30-day fixed-term Noon Capital vault collateralised by sUSN.
2. **Keeper rotation (BNB Chain, Ethereum, Arbitrum One, Base)**: move five backend keeper and signer addresses to new keys. Each old address loses every right it held.
3. **CAPO update (Ethereum, Base) and FDUSD caps (BNB Chain)**: retune the CAPO parameters of five oracles, and lower the Core FDUSD caps below current usage.

#### 1. sUSN oracle fix and Noon Capital vault

The VIP-683 adapter ${OLD_SUSN_STORK_FEED} reads Stork (${STORK}, feed ${SUSN_STORK_FEED_ID}) with Stork's own 1-hour age check. The feed is pushed about 20 seconds after its value turns one hour old, so every sUSN price read reverted for those seconds each hour, blocking drawdown, collateral withdrawal and liquidations. The new adapter ${SUSN_STORK_FEED} reads the same feed without that check; the ChainlinkOracle's 3,900s maxStalePeriod still bounds freshness.

Vault ${NOON_VAULT} (${VAULT_NAME}): up to 150,000 U (${U}) at a 6% fixed APY (10% reserve factor), against 172,812 sUSN (${SUSN}) from ${INSTITUTION_OPERATOR}, 0.01% margin. Open 1 day, Lock 30 days, Settlement 3 days. Liquidation threshold 86%, incentive 10%, late penalty 10%: with the coupon, a full drawdown reaches the threshold if sUSN falls to ≈$1.014. The liquidator bot ${LIQUIDATOR_BOT} and the Ops Fund multisig ${OPS_FUND_MULTISIG} are already whitelisted on the LiquidationAdapter (${LIQUIDATION_ADAPTER}).

Commands:

- ChainlinkOracle (${CHAINLINK_ORACLE}).setTokenConfig(sUSN, ${SUSN_STORK_FEED}, ${MAX_STALE_PERIOD}): switch sUSN to the new adapter.
- InstitutionalVaultController (${INSTITUTIONAL_VAULT_CONTROLLER}).createVault(...): create the vault.
- U FRV source (${U_FRV_SOURCE}).addResource(${NOON_VAULT}, ${ADAPTER_FRV}): register the vault on the U Liquidity Hub.

Precondition: until execution, no other vault may be created for the operator and the vault implementation must not change, or the vault lands at another address.

#### 2. Keeper rotation

- **Emergency Brake keeper**: ${OLD_EBRAKE_KEEPER} → ${NEW_EBRAKE_KEEPER}
- **DeviationBoundedOracle keeper**: ${OLD_DBO_KEEPER} → ${NEW_DBO_KEEPER}
- **Prime V2 cycle keeper**: ${OLD_PRIME_V2_KEEPER} → ${NEW_PRIME_V2_KEEPER}
- **Swap backend signer**: ${OLD_SWAP_SIGNER} → ${NEW_SWAP_SIGNER}
- **Liquidity Hub Centrifuge claim keeper**: ${OLD_CENTRIFUGE_KEEPER} → ${NEW_CENTRIFUGE_KEEPER}

Commands:

- setTrustedKeeper(new, true) then setTrustedKeeper(old, false) on the DeviationSentinel (${DEVIATION_SENTINEL}), HubNavDeviationSentinel (${HUB_NAV_SENTINEL}) and BStockPauseSentinel (${BSTOCK_PAUSE_SENTINEL}) on BNB Chain, and on the DeviationSentinel on Ethereum (${ETHEREUM_DEVIATION_SENTINEL}), Arbitrum One (${ARBITRUMONE_DEVIATION_SENTINEL}) and Base (${BASEMAINNET_DEVIATION_SENTINEL}).
- SwapHelper (${SWAP_HELPER}).setBackendSigner(${NEW_SWAP_SIGNER}): the SwapHelper accepts one signer, so the old key stops working here.
- AccessControlManager giveCallPermission to the new key and revokeCallPermission from the old one, for: updateMinPrice, updateMaxPrice, exitProtectionMode, syncPriceBoundsAndProtections on the DeviationBoundedOracle (${DEVIATION_BOUNDED_ORACLE}); issue, issueBatch, burn, burnBatch, recordCycleSnapshot on PrimeV2 (${PRIME_V2}); claimDeposit, claimRedeem, claimCancelDeposit, claimCancelRedeem on the USDT (${CENTRIFUGE_SOURCE_USDT}) and USDC (${CENTRIFUGE_SOURCE_USDC}) Centrifuge sources. The old Prime keeper also loses initializeStakers and finalizeInitialization on the PrimeLeaderboard (${PRIME_LEADERBOARD}), not re-granted since both now revert. These 36 calls run as one AuxiliaryCommandsAggregator batch.

The backend services switch to the new keys when this VIP executes. On Ethereum, Arbitrum One and Base the old Emergency Brake keeper stays trusted until each chain's timelock delay passes.

#### 3. CAPO update and FDUSD caps

CAPO follows the BNB Chain update in VIP-683: growth rate = the highest 15-day annualised yield over the past year, rounded up to the next 0.5%, 2% floor (sUSDe 15%, as on BNB Chain). The snapshot gap is one month of growth at the new rate, changed only where the current gap is larger. The interval stays 30 days. Reset snapshots are the exchange rate at Ethereum block ${ETHEREUM_CAPO_SEED_BLOCK} / Base block ${BASEMAINNET_CAPO_SEED_BLOCK} plus the gap. Base wstETH has CAPO switched off today; this turns it on.

${capoList}

Commands, on each oracle through the Omnichain Governance Executor: setSnapshot(rate + gap, seed time) where the snapshot is reset, setGrowthRate(rate, 30 days), and setSnapshotGap for sUSDS and Base wstETH.

FDUSD is being wound down. Its caps on the Core Comptroller (${CORE_COMPTROLLER}) go below current usage (≈3.27M supplied, ≈2.76M borrowed), so new supply and borrowing stop; existing positions, withdrawals, repayments and liquidations are unaffected. CF stays at 65%.

- _setMarketSupplyCaps([vFDUSD ${VFDUSD}], [3,200,000]): from 4,500,000.
- _setMarketBorrowCaps([vFDUSD], [2,700,000]): from 4,500,000.

The Normal Timelocks already hold every function this VIP calls, on every chain.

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

      // The 36 ACM calls below would push propose() past BNB Chain's block gas limit, so they run as one aggregator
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
        { raw: true, seededIndex: 9 },
      ),

      // ────────────────────────────────────────────────────────────────
      // 10. FDUSD caps, BNB Chain Core
      // ────────────────────────────────────────────────────────────────
      {
        target: CORE_COMPTROLLER,
        signature: "_setMarketSupplyCaps(address[],uint256[])",
        params: [[VFDUSD], [FDUSD_SUPPLY_CAP]],
      },
      {
        target: CORE_COMPTROLLER,
        signature: "_setMarketBorrowCaps(address[],uint256[])",
        params: [[VFDUSD], [FDUSD_BORROW_CAP]],
      },

      // ────────────────────────────────────────────────────────────────
      // 11. CAPO, Ethereum and Base. setSnapshot precedes setGrowthRate, as in VIP-530 and VIP-659: on the Base
      //     wstETH oracle, an interval with no snapshot would let updateSnapshot() collapse the cap to the gap alone
      // ────────────────────────────────────────────────────────────────
      ...CAPO_UPDATES.flatMap(({ oracle, dstChainId, annualGrowthRate, reseed }) => [
        ...(reseed
          ? [
              {
                target: oracle,
                signature: "setSnapshot(uint256,uint256)",
                params: [reseed.exchangeRate.add(reseed.gap), reseed.timestamp],
                dstChainId,
              },
            ]
          : []),
        {
          target: oracle,
          signature: "setGrowthRate(uint256,uint256)",
          params: [annualGrowthRate, CAPO_SNAPSHOT_INTERVAL],
          dstChainId,
        },
        ...(reseed?.setGap
          ? [{ target: oracle, signature: "setSnapshotGap(uint256)", params: [reseed.gap], dstChainId }]
          : []),
      ]),
    ],
    meta,
    ProposalType.REGULAR,
  );
};

export default vip686;
