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

export const CHAINLINK_ORACLE = NETWORK_ADDRESSES.bscmainnet.CHAINLINK_ORACLE;
// Prices USDe from the USDT/USD feed; it is the USDe MAIN oracle on the ResilientOracle.
export const USDT_CHAINLINK_ORACLE = "0x22Dc2BAEa32E95AB07C2F5B8F63336CbF61aB6b8";
export const USDE = "0x5d3a1Ff2b6BAb83b63cd9AD0787074081a52ef34";

// Current feed, its Chainlink SVR counterpart (18 decimals) and the unchanged maxStalePeriod.
export const SVR_FEEDS = [
  {
    symbol: "BCH",
    oracle: CHAINLINK_ORACLE,
    asset: "0x8fF795a6F4D97E7887C79beA79aba5cc76444aDf",
    oldFeed: "0x43d80f616DAf0b0B42a928EeD32147dC59027D41",
    svrFeed: "0x472750d4112edbf65162f43b1c8f8e92486b6798",
    maxStalePeriod: 1200,
  },
  {
    symbol: "DAI",
    oracle: CHAINLINK_ORACLE,
    asset: "0x1AF3F329e8BE154074D8769D1FFa4eE058B1DBc3",
    oldFeed: "0x132d3C0B1D2cEa0BC552588063bdBb210FDeecfA",
    svrFeed: "0xb82310f6ae632c8c7016d3dbf2a997ca5039292a",
    maxStalePeriod: 1200,
  },
  {
    symbol: "FDUSD",
    oracle: CHAINLINK_ORACLE,
    asset: "0xc5f0f7b66764F6ec8C8Dff7BA683102295E16409",
    oldFeed: "0x390180e80058A8499930F0c13963AD3E0d86Bfc9",
    svrFeed: "0x4214a460f33767e9b5516b694f9948cdef3ee927",
    maxStalePeriod: 86700,
  },
  {
    symbol: "FIL",
    oracle: CHAINLINK_ORACLE,
    asset: "0x0D8Ce2A99Bb6e3B7Db580eD848240e4a0F9aE153",
    oldFeed: "0xE5dbFD9003bFf9dF5feB2f4F445Ca00fb121fb83",
    svrFeed: "0x26d77e724ae4394d7719a2cbf56008f0b3ae6886",
    maxStalePeriod: 1200,
  },
  {
    symbol: "LINK",
    oracle: CHAINLINK_ORACLE,
    asset: "0xF8A0BF9cF54Bb92F17374d9e9A321E6a111a51bD",
    oldFeed: "0xca236E327F629f9Fc2c30A4E95775EbF0B89fac8",
    svrFeed: "0x933458f222023b7e9f0ab2194e30d7accfe3603d",
    maxStalePeriod: 900,
  },
  {
    symbol: "USD1",
    oracle: CHAINLINK_ORACLE,
    asset: "0x8d0D000Ee44948FC98c9B98A4FA4921476f08B0d",
    oldFeed: "0xaD8b4e59A7f25B68945fAf0f3a3EAF027832FFB0",
    svrFeed: "0xee7fb910b9c5e80a40106c8f00ad26de1c94a0c8",
    maxStalePeriod: 86700,
  },
  {
    symbol: "USDe (MAIN, USDT/USD)",
    oracle: USDT_CHAINLINK_ORACLE,
    asset: USDE,
    oldFeed: "0xB97Ad0E74fa7d920791E90258A6E2085088b4320",
    svrFeed: "0xb631F3Cb6B3a5EebF72C97e30c377de061C6a87c",
    maxStalePeriod: 1200,
  },
  {
    symbol: "USDe (PIVOT, USDe/USD)",
    oracle: CHAINLINK_ORACLE,
    asset: USDE,
    oldFeed: "0x10402B01cD2E6A9ed6DBe683CbC68f78Ff02f8FC",
    svrFeed: "0x3e4e13c77d86d22d63c4062a70e7e89a854d5ee4",
    maxStalePeriod: 86700,
  },
  {
    symbol: "sUSDe (PIVOT, sUSDe/USDe exchange rate)",
    oracle: CHAINLINK_ORACLE,
    asset: "0x211Cc4DD073734dA055fbF44a2b4667d5E5fE5d2",
    oldFeed: "0x1a269eA1b209DA2c12bDCDab22635C9e6C5028B2",
    svrFeed: "0x31d1b9c8aEAE40deb49320030d1253060d2410BE",
    maxStalePeriod: 93600,
  },
];

const svrConfigs = (oracle: string) =>
  SVR_FEEDS.filter(f => f.oracle === oracle).map(f => [f.asset, f.svrFeed, f.maxStalePeriod]);

const svrTable = SVR_FEEDS.map(
  f =>
    `| ${f.symbol} | [${f.oldFeed}](https://bscscan.com/address/${f.oldFeed}) | [${f.svrFeed}](https://bscscan.com/address/${f.svrFeed}) |`,
).join("\n");

export const COMPTROLLER = NETWORK_ADDRESSES.bscmainnet.UNITROLLER;

// Core pool cap changes from the Core Pool Parameter Review (BNB Chain), November 2026.
// Amounts are in underlying tokens; every underlying below has 18 decimals. A side that is not
// listed keeps its current cap. Old caps are the on-chain values at BSC block 137167421.
type CapChange = { old: string; new: string };
export const CAP_CHANGES: { symbol: string; vToken: string; supply?: CapChange; borrow?: CapChange }[] = [
  {
    symbol: "BNB",
    vToken: "0xA07c5b74C9B40447a954e1466938b865b6BBea36",
    supply: { old: "1400000", new: "1000000" },
    borrow: { old: "2008000", new: "280000" },
  },
  {
    symbol: "WBNB",
    vToken: "0x6bCa74586218dB34cdB402295796b79663d816e9",
    supply: { old: "1400000", new: "1000000" },
    borrow: { old: "2008000", new: "280000" },
  },
  {
    symbol: "BTCB",
    vToken: "0x882C173bC7Ff3b7786CA16dfeD3DFFfb9Ee7847B",
    supply: { old: "12000", new: "9100" },
    borrow: { old: "3531", new: "2200" },
  },
  {
    symbol: "ETH",
    vToken: "0xf508fCD89b8bd15579dc79A6827cB4686A3592c8",
    supply: { old: "72000", new: "37000" },
    borrow: { old: "37000", new: "21000" },
  },
  {
    symbol: "USDT",
    vToken: "0xfD5840Cd36d94D7229439859C0112a4185BC0255",
    supply: { old: "600000000", new: "310000000" },
    borrow: { old: "450000000", new: "220000000" },
  },
  {
    symbol: "USDC",
    vToken: "0xecA88125a5ADbe82614ffC12D0DB554E2e2867C8",
    supply: { old: "180000000", new: "78000000" },
    borrow: { old: "324000000", new: "49000000" },
  },
  {
    symbol: "U",
    vToken: "0x3d5E269787d562b74aCC55F18Bd26C5D09Fa245E",
    borrow: { old: "210000000", new: "40000000" },
  },
  {
    symbol: "FDUSD",
    vToken: "0xC4eF4229FEc74Ccfe17B2bdeF7715fAC740BA0ba",
    supply: { old: "30000000", new: "4500000" },
    borrow: { old: "20000000", new: "4500000" },
  },
  {
    symbol: "USD1",
    vToken: "0x0C1DA220D301155b87318B90692Da8dc43B67340",
    supply: { old: "4000000", new: "520000" },
    borrow: { old: "4000000", new: "520000" },
  },
  {
    symbol: "sUSDe",
    vToken: "0x699658323d58eE25c69F1a29d476946ab011bD18",
    supply: { old: "4000000", new: "3000000" },
  },
  {
    symbol: "USDe",
    vToken: "0x74ca6930108F775CC667894EEa33843e691680d7",
    borrow: { old: "1600000", new: "41000" },
  },
  {
    symbol: "CAKE",
    vToken: "0x86aC3974e2BD0d60825230fa6F355fF11409df5c",
    supply: { old: "24000000", new: "20000000" },
    borrow: { old: "19200000", new: "240000" },
  },
  {
    symbol: "SOL",
    vToken: "0xBf515bA4D1b52FFdCeaBF20d31D705Ce789F2cEC",
    supply: { old: "72000", new: "36000" },
    borrow: { old: "18000", new: "9100" },
  },
  {
    symbol: "SolvBTC",
    vToken: "0xf841cb62c19fCd4fF5CD0AaB5939f3140BaaC3Ea",
    supply: { old: "3000", new: "2000" },
    borrow: { old: "20", new: "3.2" },
  },
  {
    symbol: "xSolvBTC",
    vToken: "0xd804dE60aFD05EE6B89aab5D152258fD461B07D5",
    supply: { old: "1200", new: "830" },
  },
  {
    symbol: "asBNB",
    vToken: "0xCC1dB43a06d97f736C7B045AedD03C6707c09BDF",
    supply: { old: "150000", new: "30000" },
  },
  {
    symbol: "UNI",
    vToken: "0x27FF564707786720C71A2e5c1490A63266683612",
    supply: { old: "2200000", new: "160000" },
  },
  {
    symbol: "LINK",
    vToken: "0x650b940a1033B8A1b1873f78730FcFC73ec11f1f",
    supply: { old: "300000", new: "140000" },
  },
  {
    symbol: "DAI",
    vToken: "0x334b3eCB4DCa3593BCCC3c7EBD1A1C1d1780FBF1",
    supply: { old: "4000000", new: "1600000" },
    borrow: { old: "7500000", new: "850000" },
  },
];

const capsFor = (side: "supply" | "borrow") => {
  const changes = CAP_CHANGES.flatMap(c => {
    const change = c[side];
    return change ? [{ vToken: c.vToken, cap: parseUnits(change.new, 18) }] : [];
  });
  return [changes.map(c => c.vToken), changes.map(c => c.cap)] as const;
};
export const [SUPPLY_CAP_MARKETS, SUPPLY_CAPS] = capsFor("supply");
export const [BORROW_CAP_MARKETS, BORROW_CAPS] = capsFor("borrow");

const fmtCap = (change?: CapChange) =>
  change
    ? `${Number(change.old).toLocaleString("en-US")} → ${Number(change.new).toLocaleString("en-US")}`
    : "Unchanged";
const capTable = CAP_CHANGES.map(
  c => `| [${c.symbol}](https://bscscan.com/address/${c.vToken}) | ${fmtCap(c.supply)} | ${fmtCap(c.borrow)} |`,
).join("\n");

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
        target: CHAINLINK_ORACLE,
        signature: "setTokenConfigs((address,address,uint256)[])",
        params: [svrConfigs(CHAINLINK_ORACLE)],
      },
      {
        target: USDT_CHAINLINK_ORACLE,
        signature: "setTokenConfigs((address,address,uint256)[])",
        params: [svrConfigs(USDT_CHAINLINK_ORACLE)],
      },
      {
        target: COMPTROLLER,
        signature: "_setMarketSupplyCaps(address[],uint256[])",
        params: [SUPPLY_CAP_MARKETS, SUPPLY_CAPS],
      },
      {
        target: COMPTROLLER,
        signature: "_setMarketBorrowCaps(address[],uint256[])",
        params: [BORROW_CAP_MARKETS, BORROW_CAPS],
      },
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
      title: "VIP-686 [BNB Chain] Chainlink SVR Feeds, Core Pool Caps and December Prime Rewards Allocation",
      description: `#### Summary

This proposal moves the remaining 9 Chainlink feeds used by Venus on BNB Chain that have a live SVR (OEV) counterpart to their SVR feeds, lowers supply and borrow caps on ${
        CAP_CHANGES.length
      } Venus Core markets, and sets the December 2026 Prime rewards.

#### Chainlink SVR feeds

Chainlink requested that the remaining Venus BNB Chain markets on standard Chainlink feeds move to their SVR feeds. 13 feeds already use SVR. This proposal switches the 9 below with setTokenConfigs on the [ChainlinkOracle](https://bscscan.com/address/${CHAINLINK_ORACLE}), except USDe MAIN, which is on the [USDT ChainlinkOracle](https://bscscan.com/address/${USDT_CHAINLINK_ORACLE}) that prices USDe from the USDT/USD feed.

| Asset | Current feed | SVR feed |
| --- | --- | --- |
${svrTable}

Each SVR feed reports the same pair as the feed it replaces, is live, and was within 0.11% of it when checked on December 2, 2026. Chainlink lists the same heartbeat and deviation threshold for both, so each maxStalePeriod stays unchanged. SVR feeds use 18 decimals; ChainlinkOracle scales by each feed's decimals, as it already does for the existing SVR feeds such as USDT/USD. The ResilientOracle configuration and BoundValidator bounds are unchanged.

The sUSDe feed is the sUSDe/USDe exchange rate that the sUSDe pivot oracle reads from the ChainlinkOracle. It moves slowly and is unlikely to trigger liquidations, so it is switched for completeness.

#### Core pool supply and borrow caps

This proposal lowers supply and borrow caps on ${
        CAP_CHANGES.length
      } Venus Core markets, following the Core Pool Parameter Review (BNB Chain), November 2026 (link TBD). Most new caps are about 1.5 times each market's 90-day peak usage. BNB and WBNB are set to match each other. Markets that are winding down, deprecated or fail the liquidity test are held near their current usage to stop new inflows.

Caps are in underlying tokens and are set with _setMarketSupplyCaps and _setMarketBorrowCaps on the [Core Comptroller](https://bscscan.com/address/${COMPTROLLER}).

| Market | Supply cap | Borrow cap |
| --- | --- | --- |
${capTable}

At the time of writing, the new USD1 supply, SolvBTC supply and DAI borrow caps are below current usage. LINK, xSolvBTC, asBNB and DAI supply caps are within 5% of it. Once a cap is reached, new supply or new borrowing in that market stops. Existing positions, withdrawals, repayments and liquidations are not affected.

#### December Prime rewards

This proposal allocates approximately $104,000 of Prime rewards for December 2026: $83,200 to vhUSDT suppliers and $20,800 to vhU suppliers in Venus Core (vvhUSDT and vvhU), the same markets as November. It implements the December community proposal (link TBD). The total stays within the $115,500 budget with a buffer of about 10%. Rewards are paid in the Hub shares vhUSDT and vhU, as set up in [VIP-679](https://app.venus.io/#/governance/proposal/679?chainId=56).

##### Actions

1. Move 51,500 USDT and 21,300 U from the PrimeLiquidityProvider (PLP) to the Normal Timelock, approve only those amounts to the corresponding Hubs, and deposit them with the PLP as the share receiver. These operations execute atomically; the received shares remain in the PLP for distribution.
2. Transfer 32,200 U from the PLP to the [same conversion recipient used in VIP-679](https://bscscan.com/address/${DEV_RECIPIENT}). After conversion into USDT, the recipient must deposit the proceeds into the USDT Hub (${VHUSDT}) with receiver set to the PLP (${PLP}). Returning plain USDT does not fund vhUSDT rewards. This conversion and deposit are separate operations after VIP execution.
3. Set the new share distribution speeds:

- **vhUSDT**: ${VHUSDT_SPEED.toString()} raw units per block (24 decimals), approximately 82,366.69 vhUSDT over 5,760,000 blocks, worth 83,200 USDT at the snapshot
- **vhU**: ${VHU_SPEED.toString()} raw units per block (24 decimals), approximately 20,660.55 vhU over 5,760,000 blocks, worth 20,800 U at the snapshot

These speeds use each Hub's previewDeposit at block 136,971,724, on December 2, 2026. Speeds are fixed in shares and use 192,000 blocks/day for 30 days; their underlying value varies with Hub share prices. Both speeds are below the 1e24 maximum set in VIP-679.

##### Funding and execution

At block 136,971,724, the PLP held 51,721.17 USDT and 61,621.35 U, with zero USDT and U distribution speeds and nothing accrued. This allocation is 80/20 in favour of USDT while the PLP holds more U than USDT, so part of the U is converted into USDT.

At approximately 1:1 conversion, the USDT Hub receives 83,700 USDT and the U Hub 21,300 U in total, each including a 500 token buffer that does not increase reward speeds. About 221 USDT and 8,121 U remain free in the PLP. Any vhUSDT and vhU left from the November allocation at execution stays in the PLP and adds to the buffer. Recheck free balances and Hub capacity before execution; conversion costs reduce the vhUSDT buffer.

The vhU leg is fully funded at execution. The vhUSDT leg is funded for roughly 62% of the month at execution and fully funded once the conversion proceeds are deposited, so complete the conversion and Hub deposit promptly. Reward accrual is capped by available inventory and does not backfill an exhausted period. The VIP does not itself perform or guarantee the off-chain conversion.

No markets are added, so no Prime score-update round is triggered. The Normal Timelock owns the PLP and already holds the required PLP ACM permission. The Normal Timelock also holds setTokenConfig(TokenConfig) on both ChainlinkOracles, and _setMarketSupplyCaps and _setMarketBorrowCaps on the Core Comptroller. No grants, upgrades or Treasury funding are included, and no market parameters change other than the caps above.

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
