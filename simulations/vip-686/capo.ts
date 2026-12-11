import { takeSnapshot, time } from "@nomicfoundation/hardhat-network-helpers";
import { expect } from "chai";
import { BigNumber, Contract } from "ethers";
import { FormatTypes, Interface, formatUnits } from "ethers/lib/utils";
import { ethers } from "hardhat";

import { CAPO_SNAPSHOT_INTERVAL } from "../../vips/vip-683/bscmainnet";
import { CAPO_UPDATES } from "../../vips/vip-686/bscmainnet";

// SECONDS_PER_YEAR from solidity-utilities
const SECONDS_PER_YEAR = 31_536_000;

export const CAPO_ORACLE_ABI = [
  "function growthRatePerSecond() view returns (uint256)",
  "function snapshotInterval() view returns (uint256)",
  "function snapshotGap() view returns (uint256)",
  "function snapshotMaxExchangeRate() view returns (uint256)",
  "function snapshotTimestamp() view returns (uint256)",
  "function getUnderlyingAmount() view returns (uint256)",
  "function getMaxAllowedExchangeRate() view returns (uint256)",
  "function isCapped() view returns (bool)",
  "function updateSnapshot()",
  "event GrowthRateUpdated(uint256 indexed oldGrowthRatePerSecond, uint256 indexed newGrowthRatePerSecond, uint256 indexed oldSnapshotInterval, uint256 newSnapshotInterval)",
  "event SnapshotGapUpdated(uint256 indexed oldSnapshotGap, uint256 indexed newSnapshotGap)",
  "event SnapshotUpdated(uint256 indexed maxExchangeRate, uint256 indexed timestamp)",
];

// JSON form, for expectEvents
export const CAPO_ORACLE_JSON_ABI = new Interface(CAPO_ORACLE_ABI).format(FormatTypes.json) as string;

// Annual growth rates live before the VIP, in % with two decimals
const GROWTH_RATE_BEFORE: Record<string, string> = {
  sUSDe: "28.27",
  sUSDS: "16.24",
  weETHs: "4.52",
  LBTC: "2.00",
  "wstETH (Base)": "0.00",
};

type CapoState = { gap: BigNumber; snapshot: BigNumber; timestamp: BigNumber; rate: BigNumber };

const annualPct = (perSecond: BigNumber) => (+formatUnits(perSecond.mul(SECONDS_PER_YEAR), 16)).toFixed(2);

export const capoUpdatesOn = (dstChainId: number) => CAPO_UPDATES.filter(u => u.dstChainId === dstChainId);

export const capoEventCounts = (dstChainId: number) => {
  const updates = capoUpdatesOn(dstChainId);
  return [updates.length, updates.filter(u => u.reseed?.setGap).length, updates.filter(u => u.reseed).length];
};

export const describeCapoPreVip = (dstChainId: number, state: Record<string, CapoState>) => {
  const capo = (oracle: string): Contract => new ethers.Contract(oracle, CAPO_ORACLE_ABI, ethers.provider);

  describe("Pre-VIP: CAPO", () => {
    before(async () => {
      for (const { oracle } of capoUpdatesOn(dstChainId)) {
        const c = capo(oracle);
        state[oracle] = {
          gap: await c.snapshotGap(),
          snapshot: await c.snapshotMaxExchangeRate(),
          timestamp: await c.snapshotTimestamp(),
          rate: await c.getUnderlyingAmount(),
        };
      }
    });

    for (const { name, oracle, reseed } of capoUpdatesOn(dstChainId)) {
      it(`${name}: growth rate is ${GROWTH_RATE_BEFORE[name]}%/yr`, async () => {
        expect(annualPct(await capo(oracle).growthRatePerSecond())).to.equal(GROWTH_RATE_BEFORE[name]);
      });

      if (reseed) {
        it(`${name}: the seed is the exchange rate at the fork block, the VIP's authoring block`, async () => {
          expect(await capo(oracle).getUnderlyingAmount()).to.equal(reseed.exchangeRate);
          expect((await ethers.provider.getBlock("latest")).timestamp).to.equal(reseed.timestamp);
        });

        if (!reseed.setGap) {
          it(`${name}: the gap in the reset snapshot is the current one`, async () => {
            expect(await capo(oracle).snapshotGap()).to.equal(reseed.gap);
          });
        }
      }
    }
  });
};

export const describeCapoPostVip = (dstChainId: number, state: Record<string, CapoState>) => {
  const capo = (oracle: string): Contract => new ethers.Contract(oracle, CAPO_ORACLE_ABI, ethers.provider);

  describe("Post-VIP: CAPO", () => {
    for (const { name, oracle, annualGrowthRate, reseed } of capoUpdatesOn(dstChainId)) {
      // The live rate is not read here: LBTC's exchange-rate feed goes stale over the governance warp.
      it(`${name}: sets the new growth rate with the 30-day interval, and does not cap the pre-VIP rate`, async () => {
        const c = capo(oracle);
        expect(await c.growthRatePerSecond()).to.equal(annualGrowthRate.div(SECONDS_PER_YEAR));
        expect(await c.snapshotInterval()).to.equal(CAPO_SNAPSHOT_INTERVAL);
        expect(await c.getMaxAllowedExchangeRate()).to.be.gt(state[oracle].rate);
      });

      if (!reseed) {
        it(`${name}: leaves the snapshot and its gap unchanged`, async () => {
          const c = capo(oracle);
          expect(await c.snapshotGap()).to.equal(state[oracle].gap);
          expect(await c.snapshotMaxExchangeRate()).to.equal(state[oracle].snapshot);
          expect(await c.snapshotTimestamp()).to.equal(state[oracle].timestamp);
        });
        continue;
      }

      it(`${name}: resets the snapshot to the seed rate plus the gap, at the seed time`, async () => {
        const c = capo(oracle);
        expect(await c.snapshotGap()).to.equal(reseed.gap);
        expect(await c.snapshotMaxExchangeRate()).to.equal(reseed.exchangeRate.add(reseed.gap));
        expect(await c.snapshotTimestamp()).to.equal(reseed.timestamp);
      });

      // Skipped where the oracle's own exchange-rate feed goes stale over the 30-day warp (Base wstETH).
      it(`${name}: the next scheduled refresh keeps the gap`, async function () {
        const c = capo(oracle);
        const restore = await takeSnapshot();
        await time.increaseTo(reseed.timestamp + CAPO_SNAPSHOT_INTERVAL + 1);
        try {
          await c.getUnderlyingAmount();
        } catch {
          await restore.restore();
          this.skip();
        }
        await c.connect((await ethers.getSigners())[0]).updateSnapshot();
        const rate = await c.getUnderlyingAmount();
        expect(await c.snapshotMaxExchangeRate()).to.equal(rate.add(reseed.gap));
        await restore.restore();
      });
    }
  });
};
