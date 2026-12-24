import { parseUnits } from "ethers/lib/utils";
import { NETWORK_ADDRESSES } from "src/networkAddresses";
import { ProposalType } from "src/types";
import { makeProposal } from "src/utils";

const { ACCESS_CONTROL_MANAGER, NORMAL_TIMELOCK, GUARDIAN } = NETWORK_ADDRESSES.bscmainnet;

export { ACCESS_CONTROL_MANAGER, NORMAL_TIMELOCK, GUARDIAN };

// SmartDCA proxy and its Lens, from venus-periphery deploy/031-deploy-smart-dca.ts
export const SMART_DCA = "0x70693408E501ad31D5F6015039404434e293C240";
export const SMART_DCA_LENS = "0xd713F0148936c7Aeb63F382126e564B8189C2cE5";

export const OPERATORS: string[] = ["0x83f426233B358A36953F6951161E76FB7c866a7A"];
// Venus team Safe where 1 signature is enough, so a pause does not wait for more signers
export const PAUSER = "0xCCa5a587eBDBe80f23c8610F2e53B03158e62948";
export const KEEPERS: string[] = ["0xe9621B9837A0Ff1333db579d5385Fdde88385B07"];
// PCS Aggregator, the only address a keeper swap may call or approve. The mainnet /find-swap API routes every pair through it
export const ALLOWED_ROUTERS: string[] = ["0x2f68417A18dA681589F4eA64B9Cc9839209acfF7"];

// Tokens, all 18 decimals on BNB Chain
export const USDT = "0x55d398326f99059fF775485246999027B3197955";
export const USDC = "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d";
export const U = "0xcE24439F2D9C6a2289F741120FE202248B666666";
export const BTCB = "0x7130d2A12B9BCbFAe4f2634d864A1Ee1Ce3Ead9c";
export const ETH = "0x2170Ed0880ac9A755fd29B2688956BD959F933F8";
export const WBNB = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";

// Yield sources: stables wait in their Liquidity Hub, bought assets in their Core pool market
export const HUB_USDT = "0x18AfDACF30F8671021dec4b78297E39d2FE87226"; // vhUSDT
export const HUB_USDC = "0x9D2D9592cF8DFbf59107fAab703d08494BE14617"; // vhUSDC
export const HUB_U = "0x0e5AA174d4F31b757a237eb1999DE151596788B0"; // vhU
export const vBTC = "0x882C173bC7Ff3b7786CA16dfeD3DFFfb9Ee7847B";
export const vETH = "0xf508fCD89b8bd15579dc79A6827cB4686A3592c8";
export const vWBNB = "0x6bCa74586218dB34cdB402295796b79663d816e9";

// ISmartDCA.SourceKind
export const HUB = 1;
export const CORE = 2;

// Pairs, ids 1 to 9 in this order. Params: stable, asset, stable source kind, stable source, asset source kind, asset source
export const PAIRS: [string, string, number, string, number, string][] = [
  [USDT, BTCB, HUB, HUB_USDT, CORE, vBTC],
  [USDT, ETH, HUB, HUB_USDT, CORE, vETH],
  [USDT, WBNB, HUB, HUB_USDT, CORE, vWBNB],
  [USDC, BTCB, HUB, HUB_USDC, CORE, vBTC],
  [USDC, ETH, HUB, HUB_USDC, CORE, vETH],
  [USDC, WBNB, HUB, HUB_USDC, CORE, vWBNB],
  [U, BTCB, HUB, HUB_U, CORE, vBTC],
  [U, ETH, HUB, HUB_U, CORE, vETH],
  [U, WBNB, HUB, HUB_U, CORE, vWBNB],
];

// 10 tokens per buy, the v1 launch value from the PRD; must be above 0 or addPair reverts
export const MIN_AMOUNT_PER_BUY = [USDT, USDC, U].map(stable => ({ stable, amount: parseUnits("10", 18) }));

// Fee on yield, in bps. Equals the deploy default, set so the result does not depend on how the proxy was deployed
export const FEE_RATE_BPS = 0;

// Most a keeper swap's minOut can be below the oracle value of its part, in bps. Equals the deploy default
export const MAX_ORACLE_DEVIATION_BPS = 100;

// ACM: who holds which ACM-checked SmartDCA function
const FORCE_BUY = "forceBuy(uint32,uint256,uint256)";

const OPERATOR_PERMISSIONS = [FORCE_BUY, "setFeeRate(uint16)", "setMaxSlippage(uint16)"];

const PAUSER_PERMISSIONS = ["pause()", "setPairPaused(uint32,bool)"];

// Held by both the Normal Timelock and the Guardian
const SHARED_PERMISSIONS = [
  "addPair(address,address,uint8,address,uint8,address)",
  "setYieldSource(uint32,uint8,uint8,address)",
  "setPairEnabled(uint32,bool)",
  "setPairPaused(uint32,bool)",
  "setMinAmountPerBuy(address,uint256)",
  "setBuyBounds(uint8,uint8)",
  "setMaxSlippage(uint16)",
  "setMaxOracleDeviation(uint16)",
  "setForceBuyMaxDeviation(uint16)",
  "setFeeRate(uint16)",
  "setKeeper(address,bool)",
  "setAllowedRouter(address,bool)",
  "sweepToken(address,address)",
  "pause()",
  "unpause()",
];

// Normal Timelock only
const TIMELOCK_ONLY_PERMISSIONS = ["setSwapHelper(address)", "setMaxFeeRate(uint16)", "setReserve(address)"];

export const PERMISSIONS: { account: string; signatures: string[] }[] = [
  { account: NORMAL_TIMELOCK, signatures: [...SHARED_PERMISSIONS, ...TIMELOCK_ONLY_PERMISSIONS] },
  { account: GUARDIAN, signatures: [...SHARED_PERMISSIONS, FORCE_BUY] },
  ...OPERATORS.map(account => ({ account, signatures: OPERATOR_PERMISSIONS })),
  { account: PAUSER, signatures: PAUSER_PERMISSIONS },
];

export const vip687 = () => {
  const meta = {
    version: "v2",
    title: "VIP-687 [BNB Chain] Activate Smart DCA",
    description: `#### Summary

If passed, this VIP switches on Smart DCA on BNB Chain. A user deposits USDT, USDC or U once and Smart DCA buys BTCB, ETH or WBNB with it once a month, over 2 to 60 months. Until each buy the stable earns yield in its Liquidity Hub, and the asset bought earns yield in the Core pool until the user takes it out.

All plans of a pair buy together in one monthly round on the 15th at 00:00 UTC+8, through the Venus swap API, and each swap is checked against the Resilient Oracle price.

#### Actions

1. Accept ownership of [Smart DCA](https://bscscan.com/address/${SMART_DCA}) by the Normal Timelock.
2. Grant the Smart DCA admin functions:
   - Normal Timelock: every function except forceBuy (18).
   - Guardian: pause and unpause, the pair, yield source, minimum, buy count, fee, slippage, oracle and forceBuy band settings, the keepers and allowed routers, sweepToken, and forceBuy (16).
   - Operator: forceBuy, setFeeRate and setMaxSlippage (3).
   - 1-Sign-Pauser: pause and setPairPaused (2).
3. Set the minimum amount per buy for USDT, USDC and U to 10 tokens.
4. Set the fee on yield to 0.
5. Set the oracle band on keeper swaps to 1%.
6. Add the 9 pairs (USDT, USDC and U, each buying BTCB, ETH and WBNB). Each stable waits in its Liquidity Hub (vhUSDT, vhUSDC, vhU) and each bought asset in its Core pool market (vBTC, vETH, vWBNB).
7. Add the keepers that run the monthly rounds.
8. Allow the [PCS Aggregator](https://bscscan.com/address/${ALLOWED_ROUTERS[0]}) in keeper swaps.

#### Notes

- forceBuy is held by the Guardian and the Operator, not the Normal Timelock. It fills a round at the oracle price when the keeper has not settled it 24 hours after the buy time. A timelock call is public once queued, so a fill at a known price could be front-run.
- Settings not changed here keep their deployed values: maximum fee 20%, keeper slippage 0.1%, forceBuy band 0.1%, 2 to 60 buys.
- New pairs can be added later with addPair without touching existing ones.

#### Deployed contracts (BNB Chain)

- SmartDCA (proxy): [${SMART_DCA}](https://bscscan.com/address/${SMART_DCA})
- SmartDCALens: [${SMART_DCA_LENS}](https://bscscan.com/address/${SMART_DCA_LENS})

#### References

- [SmartDCA source (venus-periphery#114)](https://github.com/VenusProtocol/venus-periphery/pull/114)
- [VIP simulation](https://github.com/VenusProtocol/vips/pull/797)
- [Audit (Sherlock)](https://sherlock-files.ams3.digitaloceanspaces.com/reports/2026.12.24%20-%20Final%20-%20Venus%20Protocol%20Collaborative%20Audit%20Report%201798099496.pdf)`,
    forDescription: "I agree that Venus Protocol should proceed with this proposal",
    againstDescription: "I do not think that Venus Protocol should proceed with this proposal",
    abstainDescription: "I am indifferent to whether Venus Protocol proceeds or not",
  };

  return makeProposal(
    [
      // 1. Ownership
      { target: SMART_DCA, signature: "acceptOwnership()", params: [] },

      // 2. ACM permissions
      ...PERMISSIONS.flatMap(({ account, signatures }) =>
        signatures.map(sig => ({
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

      // 7. Keepers
      ...KEEPERS.map(keeper => ({
        target: SMART_DCA,
        signature: "setKeeper(address,bool)",
        params: [keeper, true],
      })),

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

export default vip687;
