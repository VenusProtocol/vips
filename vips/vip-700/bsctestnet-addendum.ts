import { ProposalType } from "src/types";
import { makeProposal } from "src/utils";

import {
  ACCESS_CONTROL_MANAGER,
  ALLOWED_ROUTERS,
  BTCB,
  CORE,
  FEE_RATE_BPS,
  GUARDIAN,
  HUB,
  HUB_USDT,
  MAX_ORACLE_DEVIATION_BPS,
  MIN_AMOUNT_PER_BUY,
  NORMAL_TIMELOCK,
  U,
  USDC,
  USDT,
  WBNB,
  vBTC,
  vU,
  vUSDC,
  vWBNB,
} from "./bsctestnet";

export const SMART_DCA = "0x55C571844021044F1E57d0D019e1d0A9541dc1e0"; // redeployed SmartDCA proxy

// Every ACM-checked function of the redeployed SmartDCA; on testnet both accounts get all of them
export const SMART_DCA_PERMISSIONS = [
  "addPair(address,address,uint8,address,uint8,address)",
  "setYieldSource(uint32,uint8,uint8,address)",
  "setPairEnabled(uint32,bool)",
  "setPairPaused(uint32,bool)",
  "setMinAmountPerBuy(address,uint256)",
  "setBuyBounds(uint8,uint8)",
  "setKeeper(address,bool)",
  "setAllowedRouter(address,bool)",
  "setSwapHelper(address)",
  "setMaxSlippage(uint16)",
  "setMaxOracleDeviation(uint16)",
  "setForceBuyMaxDeviation(uint16)",
  "setFeeRate(uint16)",
  "setMaxFeeRate(uint16)",
  "setReserve(address)",
  "sweepToken(address,address)",
  "pause()",
  "unpause()",
  "forceBuy(uint32,uint256,uint256)",
];

// Pairs, ids 1 to 6 in this order. Params: stable, asset, stable source kind, stable source, asset source kind, asset source
export const PAIRS: [string, string, number, string, number, string][] = [
  [USDT, BTCB, HUB, HUB_USDT, CORE, vBTC],
  [USDT, WBNB, HUB, HUB_USDT, CORE, vWBNB],
  [USDC, BTCB, CORE, vUSDC, CORE, vBTC],
  [USDC, WBNB, CORE, vUSDC, CORE, vWBNB],
  [U, BTCB, CORE, vU, CORE, vBTC],
  [U, WBNB, CORE, vU, CORE, vWBNB],
];

export const vip700TestnetAddendum = () => {
  const meta = {
    version: "v2",
    title: "VIP-684 Addendum [BNB Chain Testnet] Configure the redeployed Smart DCA",
    description: `#### Summary

Smart DCA was redeployed on BNB Chain Testnet. This proposal applies the VIP-684 configuration to the new contract, with the ACM permissions of its new admin functions.

#### Actions

1. Accept ownership of the new [Smart DCA](https://testnet.bscscan.com/address/${SMART_DCA}) by the Normal Timelock.
2. Grant the 19 Smart DCA admin functions to the Normal Timelock and the Guardian.
3. Set the minimum amount per buy for USDT, USDC and U to 10 tokens.
4. Set the fee on yield to 0.
5. Set the oracle band on keeper swaps to 1%, as on mainnet.
6. Add the 6 pairs. USDT waits in the USDT Liquidity Hub, USDC and U in their Core pool markets, and the bought assets in their Core pool markets.
7. Add the Guardian as the keeper.
8. Allow the PancakeSwap V3 router and the 5 tokens in keeper swaps.

#### Notes

- Testnet only.
- Compared with VIP-684, the new contract drops \`setFallbackRoute\`, \`setFallbackSlippage\` and \`setMaxParts\`, takes \`forceBuy(uint32,uint256,uint256)\`, and adds \`setForceBuyMaxDeviation\`, \`setPairPaused\` and \`setSwapHelper\`. No \`forceBuy\` route is set.
- The \`forceBuy\` band stays at the deployed 0.1%.`,
    forDescription: "I agree that Venus Protocol should proceed with this proposal",
    againstDescription: "I do not think that Venus Protocol should proceed with this proposal",
    abstainDescription: "I am indifferent to whether Venus Protocol proceeds or not",
  };

  return makeProposal(
    [
      // 1. Ownership
      { target: SMART_DCA, signature: "acceptOwnership()", params: [] },

      // 2. ACM permissions
      ...[NORMAL_TIMELOCK, GUARDIAN].flatMap(account =>
        SMART_DCA_PERMISSIONS.map(sig => ({
          target: ACCESS_CONTROL_MANAGER,
          signature: "giveCallPermission(address,string,address)",
          params: [SMART_DCA, sig, account],
        })),
      ),

      // 3. Minimum amount per buy, before addPair: it reverts for a stable without one
      ...MIN_AMOUNT_PER_BUY.map(({ stable, amount }) => ({
        target: SMART_DCA,
        signature: "setMinAmountPerBuy(address,uint256)",
        params: [stable, amount],
      })),

      // 4. Fee on yield
      { target: SMART_DCA, signature: "setFeeRate(uint16)", params: [FEE_RATE_BPS] },

      // 5. Oracle band on keeper swaps
      { target: SMART_DCA, signature: "setMaxOracleDeviation(uint16)", params: [MAX_ORACLE_DEVIATION_BPS] },

      // 6. Pairs
      ...PAIRS.map(params => ({
        target: SMART_DCA,
        signature: "addPair(address,address,uint8,address,uint8,address)",
        params,
      })),

      // 7. Keeper
      { target: SMART_DCA, signature: "setKeeper(address,bool)", params: [GUARDIAN, true] },

      // 8. Keeper swap allowlist
      ...ALLOWED_ROUTERS.map(router => ({
        target: SMART_DCA,
        signature: "setAllowedRouter(address,bool)",
        params: [router, true],
      })),
    ],
    meta,
    ProposalType.REGULAR,
  );
};

export default vip700TestnetAddendum;
