import { describe, expect, it } from 'vitest';
import {
  EXTRACTION_PER_HOUR,
  LISTENING_COAL_PER_HOUR,
  LISTENING_STATION_RADIUS_KM,
  MAX_HQ_LEVEL,
  STORAGE_CAP_PER_LEVEL,
} from '../../convex/constants';
import { buildingSheetOf } from './building-sheet';
import type { LonLat } from './geo';
import type { BuildingKey } from './ids';
import { levelGain } from './level-speed';
import type { Building, PlayerView } from './player-view';

const HOUR = 3_600_000;
const LOADED_AT = 100 * HOUR;
const REGION = 'FRA-5328';

const building = (key: BuildingKey, over: Partial<Building> = {}): Building => ({
  id: `${key}-1`,
  key,
  name: key,
  regionId: REGION,
  point: [6.6, 49.04],
  level: 1,
  nextLevelCost: { steel: 20 },
  nextLevelMinutes: 30,
  cappedByHq: false,
  ...over,
});

type Over = {
  readonly buildings: ReadonlyArray<Building>;
  readonly mode?: PlayerView['mode'];
  readonly extraction?: ReadonlyArray<Partial<PlayerView['me']['extraction'][number]>>;
  readonly chains?: ReadonlyArray<unknown>;
  readonly linked?: boolean;
  readonly defeated?: boolean;
  readonly hqLevel?: number;
  readonly queue?: ReadonlyArray<unknown>;
  readonly listeningSilent?: boolean;
};

const viewOf = (over: Over): PlayerView =>
  ({
    mode: over.mode ?? 'mondiale',
    loadedAt: LOADED_AT,
    me: {
      defeated: over.defeated ?? false,
      hqLevel: over.hqLevel ?? 3,
      buildings: over.buildings,
      construction: null,
      constructionQueue: over.queue ?? [],
      outposts: [],
      extraction: over.extraction ?? [],
      chains: over.chains ?? [],
      regions: [{ id: REGION, name: 'Moselle', linked: over.linked ?? true }],
      upkeep: { listeningSilent: over.listeningSilent ?? false },
      unlinkedShare: 0,
      resources: Object.fromEntries(
        ['steel', 'coal', 'food', 'oil', 'ammunition'].map((key) => [
          key,
          { stock: 1000, ratePerHour: 0, cap: 1000 },
        ]),
      ),
    },
  }) as unknown as PlayerView;

const sheet = (over: Over, id: string) => buildingSheetOf(viewOf(over), id, LOADED_AT);

describe('buildingSheetOf', () => {
  it('has a sheet for the seven families only, and none in Blitz', () => {
    const all = (['barracks', 'port', 'airfield', 'researchCenter'] as const).map((key) =>
      sheet({ buildings: [building(key)] }, `${key}-1`),
    );
    expect(all).toEqual([null, null, null, null]);
    expect(sheet({ buildings: [building('farm')], mode: 'blitz' }, 'farm-1')).toBeNull();
    expect(sheet({ buildings: [] }, 'farm-1')).toBeNull();
  });

  it('says name, place, level, and the network for what produces', () => {
    const farm = building('farm', { name: 'Ferme de Metz', level: 2 });
    const read = sheet({ buildings: [farm], linked: false }, 'farm-1');
    expect(read).toMatchObject({
      name: 'Ferme de Metz',
      regionName: 'Moselle',
      level: 2,
      network: 'unlinked',
    });
    expect(sheet({ buildings: [building('hq')] }, 'hq-1')?.network).toBeNull();
  });

  it('says the integrity and the hour it comes back, and a captured building', () => {
    const struck = building('mine', {
      integrity: 'damaged',
      restoresAt: LOADED_AT + HOUR,
      captured: true,
    });
    expect(sheet({ buildings: [struck] }, 'mine-1')).toMatchObject({
      integrity: { state: 'damaged', restoresAt: LOADED_AT + HOUR },
      captured: true,
    });
    expect(sheet({ buildings: [building('mine')] }, 'mine-1')).toMatchObject({
      integrity: null,
      captured: false,
    });
  });

  describe('a mine over a deposit', () => {
    const mine = building('mine', {
      level: 2,
      heap: { amount: 100, cap: 288, resource: 'steel' },
    });
    const extraction = [
      {
        buildingId: 'mine-1',
        deposit: 'iron' as const,
        nationalPerHour: 0,
        heapPerHour: 12,
        perHour: 12,
      },
    ];

    it('yields to its heap, with the heap, its ceiling and when it is full', () => {
      const read = sheet({ buildings: [mine], extraction }, 'mine-1')!;
      expect(read.yields).toEqual([{ resource: 'steel', perHour: 12, to: 'heap' }]);
      expect(read.heap).toMatchObject({ amount: 100, cap: 288, full: false });
      expect(read.heap?.fullInMs).toBe((188 / 12) * HOUR);
    });

    it('gains one more level of the deposit an hour', () => {
      const read = sheet({ buildings: [mine], extraction }, 'mine-1')!;
      expect(read.next).toMatchObject({
        level: 3,
        cost: { steel: 20 },
        minutes: 30,
        gain: { kind: 'perHour', resource: 'steel', amount: EXTRACTION_PER_HOUR.iron },
      });
    });

    it('says a foundation beyond level one pays its stock part alone, beside the heap', () => {
      const foundation = { ...mine, foundationMark: true as const };
      const both = [{ ...extraction[0]!, nationalPerHour: 6 }];
      const read = sheet({ buildings: [foundation], extraction: both }, 'mine-1')!;
      expect(read.yields).toEqual([
        { resource: 'steel', perHour: 6, to: 'stock', alone: true },
        { resource: 'steel', perHour: 12, to: 'heap' },
      ]);
    });

    it('reads a full heap as stopped, with no time left to fill', () => {
      const full = { ...mine, heap: { ...mine.heap!, amount: 288, fullSince: LOADED_AT - HOUR } };
      const read = sheet({ buildings: [full], extraction }, 'mine-1')!;
      expect(read.heap).toMatchObject({ full: true, stoppedSince: LOADED_AT - HOUR });
      expect(read.heap?.fullInMs).toBeNull();
    });
  });

  it('speeds up what the headquarters builds, and caps at the last level', () => {
    const hq = building('hq', { level: 2 });
    const read = sheet({ buildings: [hq] }, 'hq-1')!;
    expect(read.levelGain).toBe(levelGain(2));
    expect(read.next?.gain).toEqual({ kind: 'speed', percent: levelGain(3) });
    const top = building('hq', { level: MAX_HQ_LEVEL });
    const last = sheet({ buildings: [top], hqLevel: MAX_HQ_LEVEL }, 'hq-1')!;
    expect(last.next).toBeNull();
    expect(last.raise).toEqual({ hold: { kind: 'maxLevel', maximum: MAX_HQ_LEVEL } });
  });

  it('gives a warehouse what it holds and what a level adds', () => {
    const read = sheet({ buildings: [building('depot', { level: 2 })] }, 'depot-1')!;
    expect(read.storage).toBe(2 * STORAGE_CAP_PER_LEVEL);
    expect(read.next?.gain).toEqual({ kind: 'storage', amount: STORAGE_CAP_PER_LEVEL });
  });

  describe('an arsenal', () => {
    const chain = (level: number, order: { ordered: number; produced: number } | null) => ({
      by: 'arsenal',
      output: 'ammunition',
      level,
      perHour: 8 * level,
      nominalPerHour: 8 * level,
      order,
    });

    it('yields by its own level and shows the lot only when it is the only arsenal', () => {
      const arsenal = building('arsenal', { level: 2 });
      const only = sheet(
        { buildings: [arsenal], chains: [chain(2, { ordered: 100, produced: 40 })] },
        'arsenal-1',
      )!;
      expect(only.yields).toEqual([{ resource: 'ammunition', perHour: 16, to: 'stock' }]);
      expect(only.lot).toEqual({ ordered: 100, produced: 40 });
      expect(only.next?.gain).toEqual({ kind: 'perHour', resource: 'ammunition', amount: 8 });
      const shared = sheet(
        { buildings: [arsenal], chains: [chain(3, { ordered: 100, produced: 40 })] },
        'arsenal-1',
      )!;
      expect(shared.lot).toBeNull();
      expect(shared.yields[0]?.perHour).toBeCloseTo(16);
    });

    it('shows no lot once delivered', () => {
      const read = sheet(
        {
          buildings: [building('arsenal')],
          chains: [chain(1, { ordered: 100, produced: 100 })],
        },
        'arsenal-1',
      )!;
      expect(read.lot).toBeNull();
    });
  });

  it('gives a listening post its radius and coal, and whether it is silent', () => {
    const read = sheet(
      { buildings: [building('listening')], listeningSilent: true },
      'listening-1',
    );
    expect(read?.listening).toEqual({
      radiusKm: LISTENING_STATION_RADIUS_KM,
      coalPerHour: LISTENING_COAL_PER_HOUR,
      silent: true,
    });
  });

  describe('the raise', () => {
    const entry = (point: LonLat, minutesLeft?: number) => ({
      id: 'c',
      name: 'x',
      key: 'farm' as const,
      outpostId: null,
      regionId: REGION,
      regionName: 'Moselle',
      point,
      level: 2,
      specialty: null,
      respecialize: false,
      ...(minutesLeft === undefined ? {} : { minutesLeft }),
    });

    it('is the hold of upgradeHold: nothing, the ceiling under the headquarters, or the queue', () => {
      const farm = building('farm');
      expect(sheet({ buildings: [farm] }, 'farm-1')?.raise).toEqual({ hold: null });
      const capped = building('farm', { cappedByHq: true });
      expect(sheet({ buildings: [capped] }, 'farm-1')?.raise).toEqual({
        hold: { kind: 'cappedByHq' },
      });
      const queued = sheet({ buildings: [farm], queue: [entry(farm.point)] }, 'farm-1')!;
      expect(queued.raise).toEqual({ hold: { kind: 'alreadyQueued' } });
    });

    it('ranks the site’s work by its point, never by its region', () => {
      const farm = building('farm');
      const mine = building('mine', { point: [7, 49.5] });
      const queue = [entry(mine.point), entry(farm.point)];
      const read = sheet({ buildings: [farm, mine], queue }, 'farm-1')!;
      expect(read.work).toEqual({ rank: 1, minutesLeft: null, frozen: false });
      expect(sheet({ buildings: [building('farm')] }, 'farm-1')?.work).toBeNull();
    });

    it('is read-only for a defeated player, with no order', () => {
      const read = sheet({ buildings: [building('farm')], defeated: true }, 'farm-1')!;
      expect(read.raise).toBeNull();
      expect(read.next).not.toBeNull();
    });
  });
});
