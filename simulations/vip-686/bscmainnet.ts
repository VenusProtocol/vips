import { SnapshotRestorer, takeSnapshot, time } from "@nomicfoundation/hardhat-network-helpers";
import { SignerWithAddress } from "@nomiclabs/hardhat-ethers/signers";
import { expect } from "chai";
import { BigNumber, Contract } from "ethers";
import { defaultAbiCoder, hexZeroPad, keccak256, parseUnits, solidityPack } from "ethers/lib/utils";
import { ethers } from "hardhat";
import { NETWORK_ADDRESSES } from "src/networkAddresses";
import { expectEvents, initMainnetUser } from "src/utils";
import { forking, testVip } from "src/vip-framework";
import { bypassStalePrices } from "src/vip-framework/oracleStaleness";

import { SWAP_HELPER } from "../../vips/vip-576/bscmainnet";
import { KEEPER_ADDRESS as OLD_EBRAKE_KEEPER } from "../../vips/vip-590/bscmainnet";
import { DEVIATION_BOUNDED_ORACLE, KEEPER as OLD_DBO_KEEPER } from "../../vips/vip-617/bscmainnet";
import { KEEPER as OLD_PRIME_V2_KEEPER, PRIME_LEADERBOARD, PRIME_V2 } from "../../vips/vip-637/bscmainnet";
import {
  CENTRIFUGE_SOURCE_USDC,
  CENTRIFUGE_SOURCE_USDT,
  KEEPER as OLD_CENTRIFUGE_KEEPER,
} from "../../vips/vip-666/bscmainnet";
import {
  ADAPTER_FRV,
  INSTITUTIONAL_VAULT_CONTROLLER,
  INSTITUTION_NAME,
  INSTITUTION_OPERATOR,
  LIQUIDATION_ADAPTER,
  LIQUIDATOR_BOT,
  MAX_STALE_PERIOD,
  OPS_FUND_MULTISIG,
  STORK,
  SUSN,
  SUSN_STORK_FEED_ID,
  U,
  U_FRV_SOURCE,
  NOON_VAULT as VIP_683_VAULT,
} from "../../vips/vip-683/bscmainnet";
import vip686, {
  BSC_SENTINELS,
  CENTRIFUGE_CLAIM_SIGNATURES,
  CORE_COMPTROLLER,
  DBO_KEEPER_SIGNATURES,
  FDUSD_BORROW_CAP,
  FDUSD_SUPPLY_CAP,
  FIXED_APY,
  IDEAL_COLLATERAL_AMOUNT,
  LATE_PENALTY_RATE,
  LIQUIDATION_INCENTIVE,
  LIQUIDATION_THRESHOLD,
  LOCK_DURATION,
  MARGIN_AMOUNT,
  MARGIN_RATE,
  MAX_BORROW_CAP,
  MIN_BORROW_CAP,
  MIN_SUPPLIER_DEPOSIT,
  NEW_CENTRIFUGE_KEEPER,
  NEW_DBO_KEEPER,
  NEW_EBRAKE_KEEPER,
  NEW_PRIME_V2_KEEPER,
  NEW_SWAP_SIGNER,
  NOON_VAULT,
  OLD_SUSN_STORK_FEED,
  OLD_SWAP_SIGNER,
  OPEN_DURATION,
  PRIME_LEADERBOARD_SEEDING_SIGNATURES,
  PRIME_V2_KEEPER_SIGNATURES,
  RESERVE_FACTOR,
  SETTLEMENT_WINDOW,
  SUSN_STORK_FEED,
  VAULT_NAME,
  VAULT_SYMBOL,
  VFDUSD,
} from "../../vips/vip-686/bscmainnet";
import ACM_ABI from "../vip-654/abi/accessControlManager.json";
import CHAINLINK_ORACLE_ABI from "../vip-675/abi/ChainlinkOracle.json";
import COMPTROLLER_ABI from "../vip-683/abi/Comptroller.json";
import ERC20_ABI from "../vip-683/abi/ERC20.json";
import FRV_SOURCE_ABI from "../vip-683/abi/FRVSource.json";
import HUB_ABI from "../vip-683/abi/Hub.json";
import POSITION_TOKEN_ABI from "../vip-683/abi/InstitutionPositionToken.json";
import VAULT_ABI from "../vip-683/abi/InstitutionalLoanVault.json";
import CONTROLLER_ABI from "../vip-683/abi/InstitutionalVaultController.json";
import RESILIENT_ORACLE_ABI from "../vip-683/abi/ResilientOracle.json";
import SENTINEL_ABI from "./abi/Sentinel.json";
import STORK_ADAPTER_ABI from "./abi/StorkChainlinkAdapter.json";
import SWAP_HELPER_ABI from "./abi/SwapHelper.json";

const { bscmainnet } = NETWORK_ADDRESSES;

const FORK_BLOCK = 138639800; // after the batch was seeded at index 9 (block 138,639,759)

// The VIP-684 Noon vault, closed by the Critical Guardian on 2026-12-07. VIP-684 closed the VIP-683 one.
const VIP_684_VAULT = "0x7967aA085051cFd1412E14a8Be8466bb31ee4d68";

const POSITION_TOKEN = "0x3Ed56f6937fc8549f9325405d1e8E650739647Fa";

// IVaultTypes.VaultState
const VaultState = {
  WaitingForMargin: 0,
  MarginDeposited: 1,
  Fundraising: 2,
  Lock: 4,
  PendingSettlement: 5,
  Matured: 7,
  Failed: 8,
  Closed: 10,
};

const U_WHALE = "0xF977814e90dA44bFA03b6295A0616a897441aceC";

const U_HUB = "0x0e5AA174d4F31b757a237eb1999DE151596788B0";
const U_CORE_SOURCE = "0x8A680F77A5367FA7cD33a02f51896Cb1d55159c3";
const HUB_OPERATOR = "0x83f426233B358A36953F6951161E76FB7c866a7A";
const NO_RESOURCE = ethers.constants.AddressZero;

// sUSN on BNB Chain is minted by its Hyperlane mailbox for transfers from the Ethereum sUSN vault.
const HYPERLANE_MAILBOX = "0x2971b9Aec44bE4eb673DF1B88cDB57b96eefe8a4";
const ETHEREUM_DOMAIN = 1;
const ETHEREUM_SUSN = "0xE24a3DC889621612422A64E6388927901608B91D";

// Stork stores each feed's latest value at keccak256(id . 3), packed as quantizedValue << 64 | timestampNs.
const STORK_VALUE_SLOT = keccak256(defaultAbiCoder.encode(["bytes32", "uint256"], [SUSN_STORK_FEED_ID, 3]));
// Stork's validTimePeriodSeconds on BNB Chain: its checked getter rejects older values.
const STORK_VALID_TIME_PERIOD = 3600;

const MANTISSA_ONE = parseUnits("1", 18);

// Every ACM right a rotated keeper holds: [target, signature, old keeper, new keeper]. The PrimeLeaderboard seeding
// rights are only revoked, so their new keeper is the zero address.
const ROTATED_PERMISSIONS: [string, string, string, string][] = [
  ...DBO_KEEPER_SIGNATURES.map((sig): [string, string, string, string] => [
    DEVIATION_BOUNDED_ORACLE,
    sig,
    OLD_DBO_KEEPER,
    NEW_DBO_KEEPER,
  ]),
  ...PRIME_V2_KEEPER_SIGNATURES.map((sig): [string, string, string, string] => [
    PRIME_V2,
    sig,
    OLD_PRIME_V2_KEEPER,
    NEW_PRIME_V2_KEEPER,
  ]),
  ...PRIME_LEADERBOARD_SEEDING_SIGNATURES.map((sig): [string, string, string, string] => [
    PRIME_LEADERBOARD,
    sig,
    OLD_PRIME_V2_KEEPER,
    ethers.constants.AddressZero,
  ]),
  ...[CENTRIFUGE_SOURCE_USDT, CENTRIFUGE_SOURCE_USDC].flatMap(source =>
    CENTRIFUGE_CLAIM_SIGNATURES.map((sig): [string, string, string, string] => [
      source,
      sig,
      OLD_CENTRIFUGE_KEEPER,
      NEW_CENTRIFUGE_KEEPER,
    ]),
  ),
];

// ERC4626 redemption with the vault's virtual asset/share offset of 1.
const previewRedeemAt = (shares: BigNumber, totalAssets: BigNumber, totalSupply: BigNumber): BigNumber =>
  shares.mul(totalAssets.add(1)).div(totalSupply.add(1));

// Mirrors BaseVault._computeTotalInterest.
const BPS = 10_000;
const YEAR = 365 * 24 * 60 * 60;
const termInterest = (principal: BigNumber): BigNumber =>
  principal.mul(FIXED_APY).mul(LOCK_DURATION).div(BigNumber.from(BPS).mul(YEAR));
const reserveCut = (interest: BigNumber): BigNumber => interest.mul(RESERVE_FACTOR).div(MANTISSA_ONE);

forking(FORK_BLOCK, async () => {
  const controller = new ethers.Contract(INSTITUTIONAL_VAULT_CONTROLLER, CONTROLLER_ABI, ethers.provider);
  const comptroller = new ethers.Contract(CORE_COMPTROLLER, COMPTROLLER_ABI, ethers.provider);
  const vFDUSD = new ethers.Contract(
    VFDUSD,
    [
      "function totalBorrows() view returns (uint256)",
      "function getCash() view returns (uint256)",
      "function totalReserves() view returns (uint256)",
    ],
    ethers.provider,
  );
  const resilientOracle = new ethers.Contract(bscmainnet.RESILIENT_ORACLE, RESILIENT_ORACLE_ABI, ethers.provider);
  const chainlinkOracle = new ethers.Contract(bscmainnet.CHAINLINK_ORACLE, CHAINLINK_ORACLE_ABI, ethers.provider);
  const sUSN = new ethers.Contract(
    SUSN,
    [...ERC20_ABI, "function handle(uint32 origin, bytes32 sender, bytes message) payable"],
    ethers.provider,
  );
  const u = new ethers.Contract(U, ERC20_ABI, ethers.provider);
  const stork = new ethers.Contract(
    STORK,
    [
      "function getTemporalNumericValueUnsafeV1(bytes32 id) view returns ((uint64 timestampNs, int192 quantizedValue))",
      "function validTimePeriodSeconds() view returns (uint256)",
    ],
    ethers.provider,
  );
  const oldAdapter = new ethers.Contract(OLD_SUSN_STORK_FEED, STORK_ADAPTER_ABI, ethers.provider);
  const newAdapter = new ethers.Contract(SUSN_STORK_FEED, STORK_ADAPTER_ABI, ethers.provider);
  const positionToken = new ethers.Contract(POSITION_TOKEN, POSITION_TOKEN_ABI, ethers.provider);
  const frvSource = new ethers.Contract(U_FRV_SOURCE, FRV_SOURCE_ABI, ethers.provider);
  const hub = new ethers.Contract(U_HUB, HUB_ABI, ethers.provider);
  const adapterFrv = new ethers.Contract(
    ADAPTER_FRV,
    [
      "function maxWithdraw(address resource, address holder) view returns (uint256)",
      "function resourceName(address resource) view returns (string)",
    ],
    ethers.provider,
  );
  const liquidationAdapter = new ethers.Contract(
    LIQUIDATION_ADAPTER,
    [
      "function isWhitelistedLiquidator(address) view returns (bool)",
      "function isWhitelistedSettler(address) view returns (bool)",
    ],
    ethers.provider,
  );

  const acm = new ethers.Contract(bscmainnet.ACCESS_CONTROL_MANAGER, ACM_ABI, ethers.provider);
  const swapHelper = new ethers.Contract(SWAP_HELPER, SWAP_HELPER_ABI, ethers.provider);
  const primeLeaderboard = new ethers.Contract(
    PRIME_LEADERBOARD,
    ["function stakersInitialized() view returns (bool)"],
    ethers.provider,
  );

  const timelock = await initMainnetUser(bscmainnet.NORMAL_TIMELOCK, parseUnits("1"));
  const proposal = await vip686();

  let vaultsBefore: BigNumber;
  let positionTokenIdBefore: BigNumber;
  let liveRate: BigNumber;
  let fundraisingSnapshot: SnapshotRestorer;

  // Writes a Stork sUSN value stamped `age` seconds before the latest block, as an hourly push would have.
  const setStorkRate = async (rate: BigNumber, age = 0) => {
    const timestampNs = BigNumber.from((await time.latest()) - age).mul(1e9);
    await ethers.provider.send("hardhat_setStorageAt", [
      STORK,
      STORK_VALUE_SLOT,
      hexZeroPad(rate.shl(64).or(timestampNs).toHexString(), 32),
    ]);
  };

  // Mints sUSN to `to` the way a Hyperlane transfer from Ethereum does, through the inbound rate limit.
  const bridgeSUSN = async (to: string, amount: BigNumber) => {
    const mailbox = await initMainnetUser(HYPERLANE_MAILBOX, parseUnits("1"));
    const message = solidityPack(["bytes32", "uint256"], [hexZeroPad(to, 32), amount]);
    await sUSN.connect(mailbox).handle(ETHEREUM_DOMAIN, hexZeroPad(ETHEREUM_SUSN, 32), message);
  };

  before(async () => {
    vaultsBefore = await controller.allVaultsLength();
    positionTokenIdBefore = await positionToken.nextTokenId();
    liveRate = (await stork.getTemporalNumericValueUnsafeV1(SUSN_STORK_FEED_ID)).quantizedValue;

    await bypassStalePrices([U]);
  });

  describe("Pre-VIP", () => {
    it("the new adapter reads Stork's sUSN feed, in seconds and 18 decimals", async () => {
      expect(await newAdapter.STORK()).to.equal(STORK);
      expect(await newAdapter.PRICE_ID()).to.equal(SUSN_STORK_FEED_ID);
      expect(await newAdapter.decimals()).to.equal(18);
      const value = await stork.getTemporalNumericValueUnsafeV1(SUSN_STORK_FEED_ID);
      const round = await newAdapter.latestRoundData();
      expect(round.answer).to.equal(value.quantizedValue);
      expect(round.updatedAt).to.equal(value.timestampNs.div(1e9));
    });

    it("in the seconds before an hourly push, the VIP-683 adapter reverts and the new one keeps reading", async () => {
      const snapshot = await takeSnapshot();
      expect(await stork.validTimePeriodSeconds()).to.equal(STORK_VALID_TIME_PERIOD);
      await setStorkRate(liveRate, STORK_VALID_TIME_PERIOD + 20);
      await expect(oldAdapter.latestRoundData()).to.be.reverted;
      expect((await newAdapter.latestRoundData()).answer).to.equal(liveRate);
      await snapshot.restore();
    });

    it("sUSN is priced by the ChainlinkOracle alone, through the VIP-683 adapter", async () => {
      const config = await chainlinkOracle.tokenConfigs(SUSN);
      expect(config.feed).to.equal(OLD_SUSN_STORK_FEED);
      expect(config.maxStalePeriod).to.equal(MAX_STALE_PERIOD);
      const roConfig = await resilientOracle.getTokenConfig(SUSN);
      expect(roConfig.oracles).to.deep.equal([
        bscmainnet.CHAINLINK_ORACLE,
        ethers.constants.AddressZero,
        ethers.constants.AddressZero,
      ]);
      expect(roConfig.enableFlagsForOracles).to.deep.equal([true, false, false]);
    });

    it("sUSN is near the $1.24 deal price", async () => {
      expect(liveRate).to.be.closeTo(parseUnits("1.24", 18), parseUnits("0.0124", 18));
    });

    it("the earlier Noon vaults are Closed and off the U FRV source", async () => {
      for (const vault of [VIP_683_VAULT, VIP_684_VAULT]) {
        expect(await new ethers.Contract(vault, VAULT_ABI, ethers.provider).state()).to.equal(VaultState.Closed);
        expect(await frvSource.resources()).to.not.include(vault);
      }
    });

    it("NOON_VAULT is the controller's predicted vault for the operator", async () => {
      expect(await controller.institutionNonce(INSTITUTION_OPERATOR)).to.equal(2);
      expect(await controller.predictVaultAddress(INSTITUTION_OPERATOR)).to.equal(NOON_VAULT);
      expect(await ethers.provider.getCode(NOON_VAULT)).to.equal("0x");
    });

    it("both liquidators are already whitelisted for both paths", async () => {
      for (const liquidator of [LIQUIDATOR_BOT, OPS_FUND_MULTISIG]) {
        expect(await liquidationAdapter.isWhitelistedLiquidator(liquidator)).to.equal(true);
        expect(await liquidationAdapter.isWhitelistedSettler(liquidator)).to.equal(true);
      }
    });

    it("the margin is 17.2812 sUSN", async () => {
      expect(MARGIN_AMOUNT).to.equal(parseUnits("17.2812", 18));
    });

    it("U Hub's FRV yield group has room for the full 150,000 U", async () => {
      const headroom = (await hub.yieldGroupEffectiveCap(U_FRV_SOURCE)).sub(await frvSource.totalAssets());
      expect(headroom).to.be.gte(MAX_BORROW_CAP);
    });

    // createVault prices sUSN after the governance warp, which ages the Stork value past maxStalePeriod. On mainnet
    // the hourly push keeps it fresh; here sUSN is pinned at the live rate until the VIP executes.
    after(async () => {
      expect(await chainlinkOracle.prices(SUSN)).to.equal(0);
      await chainlinkOracle.connect(timelock).setDirectPrice(SUSN, liveRate);
    });
  });

  describe("Pre-VIP: keeper rotation", () => {
    it("the old Emergency Brake keeper is trusted on the three BNB Chain sentinels, the new one is not", async () => {
      for (const address of BSC_SENTINELS) {
        const sentinel = new ethers.Contract(address, SENTINEL_ABI, ethers.provider);
        expect(await sentinel.trustedKeepers(OLD_EBRAKE_KEEPER), address).to.equal(true);
        expect(await sentinel.trustedKeepers(NEW_EBRAKE_KEEPER), address).to.equal(false);
      }
    });

    it("every rotated ACM right is held by the old keeper and not by the new one", async () => {
      for (const [target, sig, oldKeeper, newKeeper] of ROTATED_PERMISSIONS) {
        expect(await acm.isAllowedToCall(oldKeeper, sig, { from: target }), `${sig} on ${target}`).to.equal(true);
        if (newKeeper !== ethers.constants.AddressZero) {
          expect(await acm.isAllowedToCall(newKeeper, sig, { from: target }), `${sig} on ${target}`).to.equal(false);
        }
      }
    });

    it("the PrimeLeaderboard is initialised, so its seeding functions are not granted again", async () => {
      expect(await primeLeaderboard.stakersInitialized()).to.equal(true);
    });

    it("the SwapHelper's backend signer is the old one", async () => {
      expect(await swapHelper.backendSigner()).to.equal(OLD_SWAP_SIGNER);
    });
  });

  describe("Pre-VIP: FDUSD", () => {
    it("FDUSD supply and borrow caps are 4.5M, CF 65%", async () => {
      expect(await comptroller.supplyCaps(VFDUSD)).to.equal(parseUnits("4500000", 18));
      expect(await comptroller.borrowCaps(VFDUSD)).to.equal(parseUnits("4500000", 18));
      expect((await comptroller.markets(VFDUSD)).collateralFactorMantissa).to.equal(parseUnits("0.65", 18));
    });

    it("current usage is above both new caps", async () => {
      const borrows = await vFDUSD.totalBorrows();
      const supplied = (await vFDUSD.getCash()).add(borrows).sub(await vFDUSD.totalReserves());
      expect(supplied).to.be.gt(FDUSD_SUPPLY_CAP);
      expect(borrows).to.be.gt(FDUSD_BORROW_CAP);
    });
  });

  testVip("VIP-686 [bscmainnet] List the Noon Capital sUSN vault and rotate keeper addresses", proposal, {
    callbackAfterExecution: async txResponse => {
      await expectEvents(txResponse, [CHAINLINK_ORACLE_ABI], ["TokenConfigAdded"], [1]);
      await expectEvents(txResponse, [CONTROLLER_ABI], ["VaultCreated"], [1]);
      await expectEvents(txResponse, [FRV_SOURCE_ABI], ["ResourceAdded", "ResourceRemoved"], [1, 0]);
      await expectEvents(txResponse, [SENTINEL_ABI], ["TrustedKeeperUpdated"], [6]);
      await expectEvents(txResponse, [SWAP_HELPER_ABI], ["BackendSignerUpdated"], [1]);
      await expectEvents(txResponse, [COMPTROLLER_ABI], ["NewSupplyCap", "NewBorrowCap"], [1, 1]);
    },
  });

  describe("Post-VIP: FDUSD", () => {
    it("sets the FDUSD supply cap to 3.2M and borrow cap to 2.7M, CF unchanged", async () => {
      expect(await comptroller.supplyCaps(VFDUSD)).to.equal(FDUSD_SUPPLY_CAP);
      expect(await comptroller.borrowCaps(VFDUSD)).to.equal(FDUSD_BORROW_CAP);
      expect((await comptroller.markets(VFDUSD)).collateralFactorMantissa).to.equal(parseUnits("0.65", 18));
    });
  });

  describe("Post-VIP: keeper rotation", () => {
    it("only the new Emergency Brake keeper is trusted on the three BNB Chain sentinels", async () => {
      for (const address of BSC_SENTINELS) {
        const sentinel = new ethers.Contract(address, SENTINEL_ABI, ethers.provider);
        expect(await sentinel.trustedKeepers(NEW_EBRAKE_KEEPER), address).to.equal(true);
        expect(await sentinel.trustedKeepers(OLD_EBRAKE_KEEPER), address).to.equal(false);
      }
    });

    it("every rotated ACM right moved from the old keeper to the new one", async () => {
      for (const [target, sig, oldKeeper, newKeeper] of ROTATED_PERMISSIONS) {
        expect(await acm.isAllowedToCall(oldKeeper, sig, { from: target }), `${sig} on ${target}`).to.equal(false);
        if (newKeeper !== ethers.constants.AddressZero) {
          expect(await acm.isAllowedToCall(newKeeper, sig, { from: target }), `${sig} on ${target}`).to.equal(true);
        }
      }
    });

    it("the SwapHelper's backend signer is the new one", async () => {
      expect(await swapHelper.backendSigner()).to.equal(NEW_SWAP_SIGNER);
    });
  });

  describe("Post-VIP", () => {
    let vault: Contract;

    before(async () => {
      vault = new ethers.Contract(await controller.allVaults(vaultsBefore), VAULT_ABI, ethers.provider);
      // Lift the sim's pin so sUSN is read from the Stork feed from here on.
      await chainlinkOracle.connect(timelock).setDirectPrice(SUSN, 0);
      await setStorkRate(liveRate);
    });

    it("prices sUSN through the new adapter, keeping the 3,900s maxStalePeriod", async () => {
      const config = await chainlinkOracle.tokenConfigs(SUSN);
      expect(config.feed).to.equal(SUSN_STORK_FEED);
      expect(config.maxStalePeriod).to.equal(MAX_STALE_PERIOD);
      expect(await resilientOracle.getPrice(SUSN)).to.equal(liveRate);
    });

    it("keeps pricing sUSN past Stork's 1-hour limit, and stops past maxStalePeriod", async () => {
      const snapshot = await takeSnapshot();
      await setStorkRate(liveRate, STORK_VALID_TIME_PERIOD + 100);
      expect(await resilientOracle.getPrice(SUSN)).to.equal(liveRate);
      await setStorkRate(liveRate, MAX_STALE_PERIOD + 1);
      await expect(resilientOracle.getPrice(SUSN)).to.be.reverted;
      await snapshot.restore();
    });

    it("creates the vault at the predicted address", async () => {
      expect(await controller.allVaultsLength()).to.equal(vaultsBefore.add(1));
      expect(vault.address).to.equal(NOON_VAULT);
      expect(await controller.isRegistered(NOON_VAULT)).to.equal(true);
      expect(await vault.state()).to.equal(VaultState.WaitingForMargin);
    });

    it("sets the loan terms", async () => {
      const config = await vault.config();
      expect(config.supplyAsset).to.equal(U);
      expect(config.fixedAPY).to.equal(FIXED_APY);
      expect(config.reserveFactor).to.equal(RESERVE_FACTOR);
      expect(config.minBorrowCap).to.equal(MIN_BORROW_CAP);
      expect(config.maxBorrowCap).to.equal(MAX_BORROW_CAP);
      expect(config.minSupplierDeposit).to.equal(MIN_SUPPLIER_DEPOSIT);
      expect(config.openDuration).to.equal(OPEN_DURATION);
      expect(config.lockDuration).to.equal(LOCK_DURATION);
      expect(config.settlementWindow).to.equal(SETTLEMENT_WINDOW);
    });

    it("sets the collateral and 0.01% margin, and mints a position NFT to the operator", async () => {
      const inst = await vault.institutionalConfig();
      expect(inst.collateralAsset).to.equal(SUSN);
      expect(inst.idealCollateralAmount).to.equal(IDEAL_COLLATERAL_AMOUNT);
      expect(inst.marginRate).to.equal(MARGIN_RATE);
      expect(inst.institutionOperator).to.equal(INSTITUTION_OPERATOR);
      expect(inst.positionTokenId).to.equal(positionTokenIdBefore);
      expect(await positionToken.vaultToTokenId(vault.address)).to.equal(inst.positionTokenId);
      expect(await positionToken.ownerOf(inst.positionTokenId)).to.equal(INSTITUTION_OPERATOR);
    });

    it("sets the risk parameters", async () => {
      const risk = await vault.riskConfig();
      expect(risk.liquidationThreshold).to.equal(LIQUIDATION_THRESHOLD);
      expect(risk.liquidationIncentive).to.equal(LIQUIDATION_INCENTIVE);
      expect(risk.latePenaltyRate).to.equal(LATE_PENALTY_RATE);
    });

    it("sets the institution name and share name/symbol", async () => {
      expect(await vault.institutionName()).to.equal(INSTITUTION_NAME);
      expect(await vault.name()).to.equal(VAULT_NAME);
      expect(await vault.symbol()).to.equal(VAULT_SYMBOL);
    });

    it("adds the vault to the U FRV source behind the AdapterFRV", async () => {
      expect(await frvSource.resources()).to.include(vault.address);
      const resourceConfig = await frvSource.resourceConfig(vault.address);
      expect(resourceConfig.registered).to.equal(true);
      expect(resourceConfig.paused).to.equal(false);
      expect(resourceConfig.adapter).to.equal(ADAPTER_FRV);
      expect(await adapterFrv.resourceName(vault.address)).to.equal(VAULT_NAME);
    });

    it("U Hub still reports its total assets", async () => {
      await hub.totalAssets();
      await frvSource.totalAssets();
    });
  });

  describe("Lifecycle: margin, then the full collateral during the Open period", () => {
    let vault: Contract;
    let operator: SignerWithAddress;
    let hubOperator: SignerWithAddress;
    let operatorSUSNBefore: BigNumber;

    const HUB_ALLOCATION = MAX_BORROW_CAP;
    const HUB_INTEREST = termInterest(HUB_ALLOCATION);
    const HUB_TOTAL_ASSETS_AT_MATURITY = HUB_ALLOCATION.add(HUB_INTEREST).sub(reserveCut(HUB_INTEREST));
    const EXPECTED_HUB_PROCEEDS = previewRedeemAt(HUB_ALLOCATION, HUB_TOTAL_ASSETS_AT_MATURITY, HUB_ALLOCATION);

    before(async () => {
      vault = new ethers.Contract(NOON_VAULT, VAULT_ABI, ethers.provider);
      operator = await initMainnetUser(INSTITUTION_OPERATOR, parseUnits("1"));
      hubOperator = await initMainnetUser(HUB_OPERATOR, parseUnits("1"));
      operatorSUSNBefore = await sUSN.balanceOf(INSTITUTION_OPERATOR);
      await bridgeSUSN(INSTITUTION_OPERATOR, IDEAL_COLLATERAL_AMOUNT);
      await sUSN.connect(operator).approve(vault.address, IDEAL_COLLATERAL_AMOUNT);
    });

    it("a deposit below the 17.2812 sUSN margin is refused", async () => {
      await expect(vault.connect(operator).depositCollateral(MARGIN_AMOUNT.sub(1))).to.be.revertedWithCustomError(
        vault,
        "InsufficientCollateral",
      );
    });

    it("operator deposits the 17.2812 sUSN margin", async () => {
      await expect(vault.connect(operator).depositCollateral(MARGIN_AMOUNT))
        .to.emit(vault, "CollateralDeposited")
        .withArgs(MARGIN_AMOUNT, MARGIN_AMOUNT);
      expect(await vault.state()).to.equal(VaultState.MarginDeposited);
    });

    it("Critical Guardian opens the vault", async () => {
      const criticalGuardian = await initMainnetUser(bscmainnet.CRITICAL_GUARDIAN, parseUnits("1"));
      await controller.connect(criticalGuardian).openVault(vault.address);
      expect(await vault.state()).to.equal(VaultState.Fundraising);
      fundraisingSnapshot = await takeSnapshot();
    });

    it("Hub operator fills the whole 150,000 U vault from Core", async () => {
      await hub
        .connect(hubOperator)
        .reallocate(
          [{ yieldGroup: U_CORE_SOURCE, resource: NO_RESOURCE, amount: HUB_ALLOCATION }],
          [{ yieldGroup: U_FRV_SOURCE, resource: vault.address, amount: HUB_ALLOCATION }],
        );
      expect(await vault.balanceOf(U_FRV_SOURCE)).to.equal(HUB_ALLOCATION);
      expect((await vault.runtime()).totalRaised).to.equal(HUB_ALLOCATION);
    });

    it("operator deposits the rest of the collateral before the Open period ends", async () => {
      const rest = IDEAL_COLLATERAL_AMOUNT.sub(MARGIN_AMOUNT);
      await vault.connect(operator).depositCollateral(rest);
      expect((await vault.institutionalRuntime()).totalCollateralDeposited).to.equal(IDEAL_COLLATERAL_AMOUNT);
      expect(await sUSN.balanceOf(vault.address)).to.equal(IDEAL_COLLATERAL_AMOUNT);
    });

    it("vault locks after the 1-day Open period, and the operator claims the 150,000 U", async () => {
      await time.increase(OPEN_DURATION + 1);
      await vault.connect(operator).updateVaultState();
      expect(await vault.state()).to.equal(VaultState.Lock);

      await setStorkRate(liveRate);
      const before = await u.balanceOf(INSTITUTION_OPERATOR);
      await vault.connect(operator).claimRaisedFunds();
      expect(await u.balanceOf(INSTITUTION_OPERATOR)).to.equal(before.add(MAX_BORROW_CAP));
      const [liquidity, shortfall] = await vault.getVaultLiquidity();
      expect(liquidity).to.be.gt(0);
      expect(shortfall).to.equal(0);
    });

    it("reads the vault's health in the seconds before an hourly push", async () => {
      await setStorkRate(liveRate, STORK_VALID_TIME_PERIOD + 20);
      const [liquidity, shortfall] = await vault.getVaultLiquidity();
      expect(liquidity).to.be.gt(0);
      expect(shortfall).to.equal(0);
      await setStorkRate(liveRate);
    });

    it("becomes liquidatable once sUSN falls below ≈$1.014, the 86% threshold with the coupon", async () => {
      const snapshot = await takeSnapshot();
      const debtUSD: BigNumber = await vault.getDebtValueUSD();
      // Price at which 86% of the collateral value equals the debt.
      const edge = debtUSD.mul(MANTISSA_ONE).mul(MANTISSA_ONE).div(IDEAL_COLLATERAL_AMOUNT.mul(LIQUIDATION_THRESHOLD));
      expect(edge).to.be.closeTo(parseUnits("1.0143", 18), parseUnits("0.005", 18));

      await setStorkRate(edge.mul(10001).div(10000));
      expect((await vault.getVaultLiquidity())[1]).to.equal(0);
      await setStorkRate(edge.mul(9999).div(10000));
      expect((await vault.getVaultLiquidity())[1]).to.be.gt(0);
      await snapshot.restore();
    });

    it("operator repays at maturity", async () => {
      await time.increase(LOCK_DURATION + 1);
      await vault.connect(operator).updateVaultState();
      expect(await vault.state()).to.equal(VaultState.PendingSettlement);

      await setStorkRate(liveRate);
      const owed = await vault.outstandingDebt();
      expect(owed).to.equal(HUB_ALLOCATION.add(HUB_INTEREST));
      const whale = await initMainnetUser(U_WHALE, parseUnits("40"));
      await u.connect(whale).transfer(INSTITUTION_OPERATOR, owed.sub(HUB_ALLOCATION));
      await u.connect(operator).approve(vault.address, owed);
      await vault.connect(operator).repay(owed);
      expect(await vault.state()).to.equal(VaultState.Matured);
    });

    it("Hub operator moves principal plus interest back to Core", async () => {
      expect(await adapterFrv.maxWithdraw(vault.address, U_FRV_SOURCE)).to.equal(EXPECTED_HUB_PROCEEDS);
      await hub
        .connect(hubOperator)
        .reallocate(
          [{ yieldGroup: U_FRV_SOURCE, resource: vault.address, amount: EXPECTED_HUB_PROCEEDS }],
          [{ yieldGroup: U_CORE_SOURCE, resource: NO_RESOURCE, amount: EXPECTED_HUB_PROCEEDS }],
        );
      expect(await vault.balanceOf(U_FRV_SOURCE)).to.equal(0);
    });

    it("operator withdraws all collateral", async () => {
      await vault.connect(operator).withdrawCollateral(IDEAL_COLLATERAL_AMOUNT);
      expect(await sUSN.balanceOf(INSTITUTION_OPERATOR)).to.equal(operatorSUSNBefore.add(IDEAL_COLLATERAL_AMOUNT));
      expect(await sUSN.balanceOf(vault.address)).to.equal(0);
    });
  });

  describe("Lifecycle: collateral not completed by the end of the Open period", () => {
    let vault: Contract;
    let operator: SignerWithAddress;
    let lender: SignerWithAddress;
    const LENDER_DEPOSIT = parseUnits("1000", 18);

    before(async () => {
      await fundraisingSnapshot.restore();
      vault = new ethers.Contract(NOON_VAULT, VAULT_ABI, ethers.provider);
      operator = await initMainnetUser(INSTITUTION_OPERATOR, parseUnits("1"));
      [, lender] = await ethers.getSigners();
      const whale = await initMainnetUser(U_WHALE, parseUnits("40"));
      await u.connect(whale).transfer(lender.address, LENDER_DEPOSIT);
      await u.connect(lender).approve(vault.address, LENDER_DEPOSIT);
      await vault.connect(lender).deposit(LENDER_DEPOSIT, lender.address);
    });

    it("vault fails and confiscates only the 17.2812 sUSN margin", async () => {
      await time.increase(OPEN_DURATION + 1);
      await expect(vault.connect(operator).updateVaultState())
        .to.emit(vault, "MarginConfiscated")
        .withArgs(MARGIN_AMOUNT);
      expect(await vault.state()).to.equal(VaultState.Failed);
      const runtime = await vault.institutionalRuntime();
      expect(runtime.institutionDefaulted).to.equal(true);
      expect(runtime.confiscatedMarginRemaining).to.equal(MARGIN_AMOUNT);
    });

    it("lender gets the deposit back without interest, plus the whole margin in sUSN", async () => {
      const shares = await vault.balanceOf(lender.address);
      const uBefore = await u.balanceOf(lender.address);
      const sUSNBefore = await sUSN.balanceOf(lender.address);
      await expect(vault.connect(lender).redeem(shares, lender.address, lender.address))
        .to.emit(vault, "MarginCompensationClaimed")
        .withArgs(lender.address, MARGIN_AMOUNT);
      expect(await u.balanceOf(lender.address)).to.equal(uBefore.add(LENDER_DEPOSIT));
      expect(await sUSN.balanceOf(lender.address)).to.equal(sUSNBefore.add(MARGIN_AMOUNT));
    });
  });
});
