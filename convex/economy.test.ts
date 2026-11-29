import { DEPOSIT_POINTS } from '../src/domain/world';
import { worksMinutes } from '../src/domain/level-speed';
import { convexTest } from 'convex-test';
import { lookoutCoalPerHour } from '../src/domain/outposts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import {
  BUILDINGS,
  DEPOSITS,
  NATIONS,
  RESOURCES,
  type BuildingKey,
  type DepositKey,
  type Nation,
  type ResearchCard,
  type ResourceKey,
} from '../src/domain/ids';
import { upgradeHold } from '../src/domain/construction';
import { fr, upgradeHoldText } from '../src/i18n/fr';
import { buildingLockOf } from '../src/domain/research';
import { ledgerOf } from '../src/domain/ledger';
import type { PlayerView } from '../src/domain/player-view';
import { ADM0_BY_NATION } from '../src/domain/nations';
import {
  BUILDING_SPACING_KM,
  EXPLOITED_DEPOSITS,
  keyRefusal,
  PRODUCER_OF,
  YIELD_OF,
} from '../src/domain/economy';
import {
  BASE_CAP,
  FACTORY_LINES,
  EXTRACTION_PER_HOUR,
  HQ_LEVEL_AT_LAUNCH,
  MAX_HQ_LEVEL,
  OUTPOST_FOOD_PER_HOUR_PER_LEVEL,
  STARTING_KIT,
  OUTPOST_MAX_LEVEL,
  outpostReachKm,
  STORAGE_CAP_PER_LEVEL,
  buildCost,
  buildMinutes,
  nominalStrength,
} from './constants';
import { capitalRegionOf, foundationOwed, homeDepositsOf, regionFacts } from './regions';
import { clipToStorage, settle } from './resources';
import { cancelRaisesOf } from './outposts';
import schema from './schema';
import { decodeCoast, nearestCoast, type CoastAsset } from '../src/domain/coast';
import coastAsset from '../public/coast.json';
import projectionAsset from '../public/projection.json';
import type { Projection } from '../src/domain/world';
import { modules } from './test.setup';
import { foundSeat, joinSeat, placeHq, seatIn, unclocked, pointIn } from './seats.fixture';
import type { Seat } from './seats.fixture';

const boot = () => convexTest({ schema, modules, transactionLimits: true });

const KIT = STARTING_KIT;

/** French regions, straight out of `deposits.json` and `region-index.json`. */
const MARNE = 'FRA-5323'; //  food
const MOSELLE = 'FRA-5328'; // coal, inland
const ANJOU = 'FRA-5321'; // iron
const PAS_DE_CALAIS = 'FRA-5334'; // coal, coastal
const ARDENNES = 'FRA-5268'; // nothing at all
const JURA = 'FRA-5312'; // food
const RUHR = 'DEU-1572'; // German
const KENT = 'GBR-3409'; // coastal, across the Channel

/** Calais harbour, 800 m from the Pas-de-Calais's open-sea coast (#221) — a sea cell of the
 *  routing grid, as the real shore often is. The old point, forty kilometres inland, took a quay
 *  off the grid's coarse coast. */
const CALAIS_SHORE = { lon: 1.85, lat: 50.97 };
/** The Channel off Calais, still claimed for the Pas-de-Calais (`pointInRegion`): water, and
 *  3,7 km from the coast. */
const OFF_CALAIS = { lon: 1.8, lat: 51.0 };
/** The same, on the other side of the Channel: a legal coast, the wrong country. */
const ENGLISH_SHORE = { lon: -1.95, lat: 50.85 };
const MOSELLE_POINT = pointIn(MOSELLE);

/**
 * **Une saison lancée, et rien de posé** — l'état réel d'un joueur à la première minute depuis la
 * décision 1b du 13/09. Tout ce qui mesure une économie passe par `launchedSeason`, qui pose le
 * quartier général aussitôt ; ce qui mesure la **pose elle-même** part d'ici.
 */
async function launchedWithoutHq(t: ReturnType<typeof boot>, nation = 'france') {
  const { seat, code } = await foundSeat(t, 'Pierre', 0.5);
  const guest = await joinSeat(t, code, 'Léa');
  await t.mutation(api.players.reserveNation, { ...seat, nation });
  await t.mutation(api.players.declareReady, { ...seat, ready: true });
  // Two seats, two flags: the guest takes anything but the one under test.
  await t.mutation(api.players.reserveNation, {
    ...guest,
    nation: nation === 'ussr' ? 'japan' : 'ussr',
  });
  await t.mutation(api.players.declareReady, { ...guest, ready: true });
  await t.mutation(api.seasons.launch, seat);
  await unclocked(t);
  return seat;
}

/**
 * La même, quartier général posé sur la capitale — là où la saison le plantait jusqu'au 13/09.
 * Rien d'autre ne se bâtit avant lui (`HQ_FIRST`), donc toute suite qui mesure autre chose le
 * veut debout, et au même endroit qu'avant pour que ses chiffres disent la même chose.
 */
async function launchedSeason(t: ReturnType<typeof boot>, nation = 'france') {
  const seat = await launchedWithoutHq(t, nation);
  await placeHq(t, seat);
  await disbandTheGift(t, seat);
  return seat;
}

/**
 * **The company the launch hands out, taken back** (`seasons.endow`, 25/08). What this file
 * measures is an economy, and the endowment eats: cleared at the door, so a figure here still
 * says what the ground produces. The gift itself is under test in `off-season.test.ts`.
 */
async function disbandTheGift(t: ReturnType<typeof boot>, seat: Seat) {
  await t.run(async (ctx) => {
    const player = await seatIn(ctx, seat);
    const held = await ctx.db
      .query('troops')
      .withIndex('byPlayer', (q) => q.eq('playerId', player._id))
      .collect();
    for (const troop of held) await ctx.db.delete(troop._id);
  });
}

/**
 * Puts a building up without paying for it or waiting for the construction. What is under test
 * here is what a standing building *does*; what it takes to raise one is tested through the
 * mutation, in the refusals below.
 */
async function raise(
  t: ReturnType<typeof boot>,
  seat: Seat,
  key: BuildingKey,
  regionId: string,
  level = 1,
  foundation = true,
) {
  await t.run(async (ctx) => {
    const player = await seatIn(ctx, seat);
    await ctx.db.insert('buildings', {
      seasonId: player.seasonId,
      playerId: player._id,
      key,
      regionId,
      point: pointIn(regionId),
      level,
      /** Une exploitation de fondation verse seule le débit de son niveau 1 : on mesure ici ce débit, pas le tas (ADR 0041). */
      ...(foundation ? { foundationMark: true as const } : {}),
    });
  });
}

/** Puts a stock where the test needs it. Reaching a ceiling by waiting is not an option: a
 *  single settlement window clamps the inputs at their own ceiling first, so an arsenal left
 *  alone for a week converts less than the same arsenal read every hour. */
async function fill(t: ReturnType<typeof boot>, seat: Seat, key: ResourceKey, stock: number) {
  await t.run(async (ctx) => {
    const player = await seatIn(ctx, seat);
    const row = (
      await ctx.db
        .query('resources')
        .withIndex('byPlayer', (q) => q.eq('playerId', player._id))
        .collect()
    ).find((candidate) => candidate.key === key);
    if (!row) throw new Error(`no ${key} row`);
    await ctx.db.patch(row._id, { stock });
  });
}

/** The headquarters is not raised, it is promoted: one already stands on the capital. */
/** Hands the player research cards, as if they had come to their end. */
async function research(
  t: ReturnType<typeof boot>,
  seat: Seat,
  cards: ReadonlyArray<ResearchCard>,
) {
  await t.run(async (ctx) => {
    const player = await seatIn(ctx, seat);
    await ctx.db.patch(player._id, { researched: [...cards] });
  });
}

async function promoteHq(t: ReturnType<typeof boot>, seat: Seat, level: number) {
  await t.run(async (ctx) => {
    const player = await seatIn(ctx, seat);
    const hq = (
      await ctx.db
        .query('buildings')
        .withIndex('byPlayer', (q) => q.eq('playerId', player._id))
        .collect()
    ).find((building) => building.key === 'hq');
    if (!hq) throw new Error('no headquarters');
    await ctx.db.patch(hq._id, { level });
  });
}

describe('exploitation', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('feeds the nation from the deposit under the building, and from nothing else', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'farm', MARNE);
    vi.advanceTimersByTime(2 * 3_600_000);

    const view = await t.query(api.view.playerView, seat);
    expect(view.me.resources.food.ratePerHour).toBe(EXTRACTION_PER_HOUR.food);
    expect(view.me.resources.food.stock).toBe(KIT.food + 2 * EXTRACTION_PER_HOUR.food);
    // The farm sits on food; it produces nothing of what the region does not hold.
    expect(view.me.resources.coal.stock).toBe(KIT.coal);
  });

  it('gives the mine the resource of its ground — coal on coal, steel on iron', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'mine', MOSELLE);
    await raise(t, seat, 'mine', ANJOU);
    await fill(t, seat, 'steel', 0);
    vi.advanceTimersByTime(3_600_000);

    const view = await t.query(api.view.playerView, seat);
    expect(view.me.resources.coal.ratePerHour).toBe(EXTRACTION_PER_HOUR.coal);
    // Iron is the ground, steel what comes up (ADR 0028 §1).
    expect(view.me.resources.steel.ratePerHour).toBe(EXTRACTION_PER_HOUR.iron);
    expect(view.me.resources.steel.stock).toBe(EXTRACTION_PER_HOUR.iron);
  });
});

describe('what the industry window reads', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const chainOf = (view: { me: { chains: ReadonlyArray<{ by: string }> } }, key: string) => {
    const chain = view.me.chains.find((candidate) => candidate.by === key);
    if (!chain) throw new Error(`no chain served for ${key}`);
    return chain;
  };

  /** « Pourquoi mes munitions ne montent plus » a une réponse, et c'est un nom de ressource. */
  it('names the coal an arsenal runs out of', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'arsenal', MOSELLE);
    await t.mutation(api.industry.order, { ...seat, chain: 'arsenal', quantity: KIT.coal });
    // The coal the lot was sized on, spent elsewhere since.
    await fill(t, seat, 'coal', 2);
    vi.advanceTimersByTime(5 * 3_600_000);

    const view = await t.query(api.view.playerView, seat);
    expect(view.me.resources.coal.stock).toBe(0);
    expect(chainOf(view, 'arsenal')).toMatchObject({ state: 'starved', missing: 'coal' });
  });

  it('calls a full output overflowing, not starved', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'arsenal', MOSELLE);
    await fill(t, seat, 'ammunition', BASE_CAP);
    await t.mutation(api.industry.order, { ...seat, chain: 'arsenal', quantity: 10 });
    vi.advanceTimersByTime(3_600_000);

    const view = await t.query(api.view.playerView, seat);
    expect(view.me.resources.ammunition.stock).toBe(view.me.resources.ammunition.cap);
    expect(chainOf(view, 'arsenal')).toMatchObject({ state: 'overflowing', missing: null });
  });

  /**
   * **Le débit servi est celui que la chaîne tient, pas celui des mines seules.** Le client
   * extrapole un stock entre deux lectures avec ce nombre : servi l'accroissement nu, les
   * munitions restaient gelées à « 0 / h » pendant que l'arsenal tournait.
   */
  it('serves the rate the chains hold, not the mines alone', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'arsenal', MOSELLE);
    await fill(t, seat, 'coal', 100);
    await t.mutation(api.industry.order, { ...seat, chain: 'arsenal', quantity: 60 });
    vi.advanceTimersByTime(3_600_000);

    const view = await t.query(api.view.playerView, seat);
    const cast = FACTORY_LINES.ammunition.perHourPerLevel;
    expect(chainOf(view, 'arsenal')).toMatchObject({ state: 'running' });
    // Ce que l'arsenal sort, et ce qu'il prélève : un charbon et un acier par munition.
    expect(view.me.resources.ammunition.ratePerHour).toBe(cast);
    expect(view.me.resources.coal.ratePerHour).toBe(-cast);
    expect(view.me.resources.steel.ratePerHour).toBe(-cast);
    // Le registre de chaque réserve se ferme sur ce débit : une seule source pour le bandeau et le ticket.
    for (const resource of RESOURCES)
      expect(ledgerOf(view as unknown as PlayerView, resource).balance).toBeCloseTo(
        view.me.resources[resource].ratePerHour,
      );
  });

  /** Un arsenal qui ne peut rien poser ne prélève rien non plus : le joueur lirait sinon une
   *  saignée qui n'a pas lieu. */
  it('takes nothing off the reserves while the output has nowhere to go', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'arsenal', MOSELLE);
    await fill(t, seat, 'ammunition', BASE_CAP);
    await t.mutation(api.industry.order, { ...seat, chain: 'arsenal', quantity: 10 });
    vi.advanceTimersByTime(3_600_000);

    const view = await t.query(api.view.playerView, seat);
    expect(chainOf(view, 'arsenal')).toMatchObject({ state: 'overflowing' });
    expect(view.me.resources.ammunition.ratePerHour).toBe(0);
    expect(view.me.resources.coal.ratePerHour).toBe(0);
  });

  /** An absent chain is information; an absent line is a hole. */
  it('serves the chain even when nothing is built, extinguished', async () => {
    const t = boot();
    const seat = await launchedSeason(t);

    const view = await t.query(api.view.playerView, seat);
    expect(view.me.chains.map((chain) => chain.by)).toEqual(['arsenal']);
    for (const chain of view.me.chains) {
      expect(chain).toMatchObject({ state: 'off', perHour: 0, level: 0 });
    }
  });

  it('reports the site of every exploitation, mute ones included', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'farm', MARNE, 1, false);
    await raise(t, seat, 'mine', ARDENNES); // no deposit at all under it

    const view = await t.query(api.view.playerView, seat);
    expect(view.me.extraction).toEqual([
      {
        buildingId: expect.any(String),
        key: 'farm',
        regionId: MARNE,
        level: 1,
        deposit: 'food',
        perHour: EXTRACTION_PER_HOUR.food,
        // Sans marque de fondation (#549), tout s'entasse (ADR 0041).
        nationalPerHour: 0,
        heapPerHour: EXTRACTION_PER_HOUR.food,
        linked: true,
        share: 1,
      },
      // Le sol national est toujours relié (ADR 0020 §6) : ce zéro-là est celui du gisement
      // absent, et le site le dit à côté — muet n'est pas coupé.
      {
        buildingId: expect.any(String),
        key: 'mine',
        regionId: ARDENNES,
        level: 1,
        deposit: null,
        perHour: 0,
        nationalPerHour: 0,
        heapPerHour: 0,
        linked: true,
        share: 1,
      },
    ]);
    // And the mute mine adds nothing to the national rate it is listed beside.
    expect(view.me.resources.steel.ratePerHour).toBe(0);
    expect(view.me.resources.coal.ratePerHour).toBe(0);
  });

  /**
   * The verdict is read an hour ahead, never off the window just settled: a player who just
   * paid for something reads zero minutes, where nothing was asked of any chain — and every
   * one of them would report as running.
   */
  it('still names the missing input right after a spend has reset the window', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'arsenal', MOSELLE);
    await t.mutation(api.industry.order, { ...seat, chain: 'arsenal', quantity: KIT.coal });
    await fill(t, seat, 'coal', 2);
    await promoteHq(t, seat, 2);
    vi.advanceTimersByTime(20 * 3_600_000);
    // The barracks, not the farm: the farm belongs to the foundation, and a free placement
    // spends nothing — so it would reset no window.
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'barracks',
      regionId: MARNE,
      point: pointIn(MARNE),
    });

    const view = await t.query(api.view.playerView, seat);
    expect(chainOf(view, 'arsenal')).toMatchObject({ state: 'starved', missing: 'coal' });
  });
});

describe('storage', () => {
  it('raises all five resource ceilings', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    const before = await t.query(api.view.playerView, seat);
    expect(before.me.resources.steel.cap).toBe(BASE_CAP);

    await raise(t, seat, 'warehouse', MOSELLE);

    const after = await t.query(api.view.playerView, seat);
    expect(after.me.resources.steel.cap).toBe(BASE_CAP + STORAGE_CAP_PER_LEVEL);
    for (const key of RESOURCES) {
      expect(after.me.resources[key].cap).toBe(BASE_CAP + STORAGE_CAP_PER_LEVEL);
    }
  });

  /**
   * **A ceiling adds up over sites** — the doctrine `totalLevelOf` carries, and the one the
   * troop ceiling reads too. What reads the best instance alone is a *gate*: the headquarters
   * cap and the tier gates.
   */
  it('adds the levels of every store, so two at one are worth one at two', async () => {
    const spread = boot();
    const scattered = await launchedSeason(spread);
    await raise(spread, scattered, 'warehouse', MOSELLE);
    await raise(spread, scattered, 'warehouse', ARDENNES);

    const stacked = boot();
    const tall = await launchedSeason(stacked);
    await raise(stacked, tall, 'warehouse', MOSELLE, 2);

    const twoSites = await spread.query(api.view.playerView, scattered);
    const oneSite = await stacked.query(api.view.playerView, tall);
    expect(twoSites.me.resources.steel.cap).toBe(oneSite.me.resources.steel.cap);
    expect(twoSites.me.resources.steel.cap).toBe(BASE_CAP + 2 * STORAGE_CAP_PER_LEVEL);
  });
});

/**
 * **The two halves of the ceiling, held together** (ADR 0017). A reading never rogne what is
 * held, and losing the store takes the surplus once. Tested side by side on purpose: separated,
 * one of the two eventually gets written to contradict the other.
 */
describe('what a ceiling bounds', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** Removes the store, then clips — that order is the contract of `clipToStorage`. */
  async function raze(t: ReturnType<typeof boot>, seat: Seat, key: BuildingKey) {
    return t.run(async (ctx) => {
      const player = await seatIn(ctx, seat);
      const store = (
        await ctx.db
          .query('buildings')
          .withIndex('byPlayer', (q) => q.eq('playerId', player._id))
          .collect()
      ).find((building) => building.key === key);
      if (!store) throw new Error(`no ${key}`);
      await ctx.db.delete(store._id);
      return clipToStorage(ctx, player._id, Date.now());
    });
  }

  it('leaves a stock above its ceiling alone, reading after reading', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    /**
     * A stock can sit above the ceiling of a nation without a warehouse — a kit that opens
     * higher, a warehouse razed, a delivery that lands. What matters is that the difference stays
     * the player's until he spends it. Posé ici plutôt que lu sur la dotation : celle-ci est
     * descendue à `BASE_CAP` le 14/09 (`STARTING_STEEL`), et une règle ne doit pas cesser d'être
     * couverte parce qu'un chiffre voisin a bougé.
     */
    const above = BASE_CAP + 120;
    await fill(t, seat, 'steel', above);

    vi.advanceTimersByTime(10 * 3_600_000);
    await t.run(async (ctx) => {
      const player = await seatIn(ctx, seat);
      await settle(ctx, player._id, Date.now());
    });

    const view = await t.query(api.view.playerView, seat);
    expect(view.me.resources.steel.cap).toBe(BASE_CAP);
    expect(view.me.resources.steel.stock).toBe(above);
  });

  it('takes the surplus the instant the capacity falls, and takes it once', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'warehouse', MOSELLE);
    const held = BASE_CAP + STORAGE_CAP_PER_LEVEL;
    for (const key of RESOURCES) await fill(t, seat, key, held);

    const lost = await raze(t, seat, 'warehouse');
    expect(lost.steel).toBe(held - BASE_CAP);
    for (const key of RESOURCES) expect(lost[key]).toBe(STORAGE_CAP_PER_LEVEL);

    const after = await t.query(api.view.playerView, seat);
    expect(after.me.resources.steel.cap).toBe(BASE_CAP);
    expect(after.me.resources.steel.stock).toBe(BASE_CAP);

    // Once, and not by instalments: ten hours later the reading takes nothing more.
    vi.advanceTimersByTime(10 * 3_600_000);
    const later = await t.query(api.view.playerView, seat);
    expect(later.me.resources.steel.stock).toBe(BASE_CAP);
  });

  it('takes nothing when the capacity that falls was not holding anything', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'warehouse', MOSELLE);
    await fill(t, seat, 'steel', BASE_CAP - 100);

    const lost = await raze(t, seat, 'warehouse');
    expect(RESOURCES.every((key) => lost[key] === 0)).toBe(true);

    const after = await t.query(api.view.playerView, seat);
    expect(after.me.resources.steel.stock).toBe(BASE_CAP - 100);
  });
});

describe('placement', () => {
  it('refuses a mine where there is no deposit', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await expect(
      t.mutation(api.constructions.start, {
        ...seat,
        building: 'mine',
        regionId: ARDENNES,
        point: pointIn(ARDENNES),
      }),
    ).rejects.toThrow('DEPOSIT_REQUIRED');
  });

  /**
   * **A point, never a region** (ADR 0029). Everything below is read off the point aimed at: the
   * coast of a port, the deposit of a mine, the spacing to the player's other buildings.
   */
  describe('the point aimed at', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('refuses a port inland and takes it on the shore', async () => {
      const t = boot();
      const seat = await launchedSeason(t);
      await promoteHq(t, seat, 2);
      await expect(
        t.mutation(api.constructions.start, {
          ...seat,
          building: 'port',
          regionId: MOSELLE,
          point: MOSELLE_POINT,
        }),
      ).rejects.toThrow('NOT_COASTAL');
      await t.mutation(api.constructions.start, {
        ...seat,
        building: 'port',
        regionId: PAS_DE_CALAIS,
        point: CALAIS_SHORE,
      });
    });

    /** **Un port se pose à quai de la côte** (#221), pas au large. */
    it('refuses a port off the coast', async () => {
      const t = boot();
      const seat = await launchedSeason(t);
      await promoteHq(t, seat, 2);
      await expect(
        t.mutation(api.constructions.start, {
          ...seat,
          building: 'port',
          regionId: PAS_DE_CALAIS,
          point: OFF_CALAIS,
        }),
      ).rejects.toThrow('NOT_COASTAL');
    });

    /**
     * **Un joueur sans port n'est jamais enfermé chez lui** (#653, ADR 0029 et ADR 0004). Ses ports
     * et ses avant-postes perdus, il garde son sol national, qui ne se perd jamais, et un port se
     * repose sur toute côte de ce sol. Ailleurs, sans avant-poste pour porter le point, non.
     */
    it('lets a player who lost every port and outpost found a port on their home coast', async () => {
      const t = boot();
      const seat = await launchedSeason(t);
      await promoteHq(t, seat, 2);
      await raise(t, seat, 'port', PAS_DE_CALAIS);
      await t.run(async (ctx) => {
        const player = await seatIn(ctx, seat);
        const ports = await ctx.db
          .query('buildings')
          .withIndex('byPlayer', (q) => q.eq('playerId', player._id))
          .collect();
        for (const port of ports.filter((building) => building.key === 'port'))
          await ctx.db.delete(port._id);
        const outposts = await ctx.db
          .query('outposts')
          .withIndex('byPlayer', (q) => q.eq('playerId', player._id))
          .collect();
        for (const outpost of outposts) await ctx.db.delete(outpost._id);
      });
      for (const key of RESOURCES) await fill(t, seat, key, BASE_CAP);

      const coast = decodeCoast(coastAsset as CoastAsset, projectionAsset as unknown as Projection);
      const kent = nearestCoast(coast, [1.3, 51.13], 30, KENT)!.lonLat;
      await expect(
        t.mutation(api.constructions.start, {
          ...seat,
          building: 'port',
          regionId: KENT,
          point: { lon: kent[0], lat: kent[1] },
        }),
      ).rejects.toThrow('OUT_OF_OUTPOST_REACH');

      await t.mutation(api.constructions.start, {
        ...seat,
        building: 'port',
        regionId: PAS_DE_CALAIS,
        point: CALAIS_SHORE,
      });
    });

    /** **Sur l'eau, seul un port se pose** (#224) : la terre se lit à la précision de l'atlas,
     *  donc le centre de Naples, Venise et Calais, que la grille de 25 km noie, sont à terre ; le
     *  golfe, lui, est de l'eau. */
    it.each([
      ['italy', 'ITA-5397', { lon: 14.25, lat: 40.85 }],
      ['italy', 'ITA-5461', { lon: 12.3397, lat: 45.4341 }],
      ['france', PAS_DE_CALAIS, { lon: 1.858, lat: 50.951 }],
    ] as const)(
      'lets %s raise a barracks on the land of %s the grid drowns',
      async (nation, regionId, point) => {
        const t = boot();
        const seat = await launchedSeason(t, nation);
        await promoteHq(t, seat, 2);
        await t.mutation(api.constructions.start, {
          ...seat,
          building: 'barracks',
          regionId,
          point,
        });
      },
    );

    /** **Un lac de la grille n'est pas l'eau du refus** : la maille range le centre de Cleveland
     *  et Lausanne dans le lac Érié et le Léman, la carte les dessine à terre. Seule la mer
     *  refuse. */
    it('lets a barracks stand on the shore the grid files under a lake', async () => {
      const t = boot();
      const usa = await launchedSeason(t, 'usa');
      await promoteHq(t, usa, 2);
      await t.mutation(api.constructions.start, {
        ...usa,
        building: 'barracks',
        regionId: 'USA-3550',
        point: { lon: -81.69, lat: 41.5 },
      });

      const other = boot();
      const france = await launchedSeason(other);
      await promoteHq(other, france, 2);
      const lausanne = { lon: 6.63, lat: 46.52 };
      await other.run(async (ctx) => {
        const player = await seatIn(ctx, france);
        await ctx.db.insert('outposts', {
          seasonId: player.seasonId,
          playerId: player._id,
          point: lausanne,
          hostCountry: 'CHE',
          level: 1,
          foundedAt: Date.now(),
          disabledUntil: null,
          immuneUntil: null,
        });
      });
      await other.mutation(api.constructions.start, {
        ...france,
        building: 'barracks',
        regionId: 'CHE-3422',
        point: lausanne,
      });
    });

    /** **Le large d'un lac reste l'eau** : seule la rive, une cellule de lac qui touche la terre,
     *  porte une caserne. */
    it('refuses a barracks in the middle of Lake Erie', async () => {
      const t = boot();
      const usa = await launchedSeason(t, 'usa');
      await promoteHq(t, usa, 2);
      await expect(
        t.mutation(api.constructions.start, {
          ...usa,
          building: 'barracks',
          regionId: 'USA-3550',
          point: { lon: -81.6, lat: 41.85 },
        }),
      ).rejects.toThrow('NOT_ON_LAND');
    });

    it('refuses a barracks on the water, and says why', async () => {
      const t = boot();
      const seat = await launchedSeason(t, 'italy');
      await promoteHq(t, seat, 2);
      await expect(
        t.mutation(api.constructions.start, {
          ...seat,
          building: 'barracks',
          regionId: 'ITA-5397',
          point: { lon: 14.3, lat: 40.7 },
        }),
      ).rejects.toThrow('NOT_ON_LAND');
    });

    /** **Une île est dans sa région** (#221) : sur le raster de 25 km, Lampedusa, Key West ou
     *  Hachijō-jima n'ont pas de terre, mais leur côte est celle de leur région. Le siège de leur
     *  nation y commande un port, la porte l'accepte et le chantier le bâtit dans cette région. */
    it.each([
      ['italy', 'ITA-5417', [12.6, 35.51]],
      ['usa', 'USA-3542', [-81.8, 24.55]],
      ['japan', 'JPN-1860', [139.79, 33.1]],
    ] as const)(
      'lets %s build a port on the island coast of %s',
      async (nation, regionId, near) => {
        const coast = decodeCoast(
          coastAsset as CoastAsset,
          projectionAsset as unknown as Projection,
        );
        const shore = nearestCoast(coast, [...near], 30, regionId)!.lonLat;
        const t = boot();
        const seat = await launchedSeason(t, nation);
        await promoteHq(t, seat, 2);
        await t.mutation(api.constructions.start, {
          ...seat,
          building: 'port',
          regionId,
          point: { lon: shore[0], lat: shore[1] },
        });
        await t.finishAllScheduledFunctions(vi.runAllTimers);
        const ports = await t.run(async (ctx) => {
          const player = await seatIn(ctx, seat);
          const held = await ctx.db
            .query('buildings')
            .withIndex('byPlayer', (q) => q.eq('playerId', player._id))
            .collect();
          return held.filter((building) => building.key === 'port').map((port) => port.regionId);
        });
        expect(ports).toEqual([regionId]);
      },
    );

    it('refuses a point that does not lie in the country of its region', async () => {
      const t = boot();
      const seat = await launchedSeason(t);
      await promoteHq(t, seat, 2);
      await expect(
        t.mutation(api.constructions.start, {
          ...seat,
          building: 'port',
          regionId: PAS_DE_CALAIS,
          point: ENGLISH_SHORE,
        }),
      ).rejects.toThrow('POINT_OUTSIDE_REGION');
    });

    /** Une région revendiquée loin du point ne prend pas sa couleur (ADR 0029). */
    it('refuses a region claimed far from the point aimed at', async () => {
      const t = boot();
      const seat = await launchedSeason(t);
      await promoteHq(t, seat, 2);
      await expect(
        t.mutation(api.constructions.start, {
          ...seat,
          building: 'barracks',
          regionId: MARNE,
          point: pointIn(MOSELLE),
        }),
      ).rejects.toThrow('POINT_OUTSIDE_REGION');
    });

    /** The queue carries it, the finished building keeps it, and the view serves it: the mast
     *  stands on its point from the order to the end of the season. */
    it('travels from the queue to the standing building and out to the board', async () => {
      const t = boot();
      const seat = await launchedSeason(t);
      await promoteHq(t, seat, 2);
      for (const key of RESOURCES) await fill(t, seat, key, BASE_CAP);
      await t.mutation(api.constructions.start, {
        ...seat,
        building: 'port',
        regionId: PAS_DE_CALAIS,
        point: CALAIS_SHORE,
      });

      const queued = await t.query(api.view.playerView, seat);
      expect(queued.me.construction?.point).toEqual([CALAIS_SHORE.lon, CALAIS_SHORE.lat]);

      await vi.advanceTimersByTimeAsync(buildMinutes('port', 1) * 60_000 + 1000);
      const view = await t.query(api.view.playerView, seat);
      const port = view.me.buildings.find((building) => building.key === 'port');
      expect(port?.point).toEqual([CALAIS_SHORE.lon, CALAIS_SHORE.lat]);
    });

    /** A raise names the building by its point, and moves nothing. */
    it('raises a building at its own point, and leaves it there', async () => {
      const t = boot();
      const seat = await launchedSeason(t);
      await promoteHq(t, seat, MAX_HQ_LEVEL);
      await raise(t, seat, 'barracks', ARDENNES);
      for (const key of RESOURCES) await fill(t, seat, key, BASE_CAP);
      const started = await t.mutation(api.constructions.start, {
        ...seat,
        building: 'barracks',
        regionId: ARDENNES,
        point: pointIn(ARDENNES),
      });
      expect(started.level).toBe(2);
      await expect(
        t.mutation(api.constructions.start, {
          ...seat,
          building: 'barracks',
          regionId: ARDENNES,
          point: pointIn(ARDENNES),
        }),
      ).rejects.toThrow('ALREADY_QUEUED_HERE');
    });

    /** #673 : le QG de niveau 5 est refusé par la même fonction que lit la fiche. */
    it('refuses to raise the headquarters past its last level', async () => {
      const t = boot();
      const seat = await launchedSeason(t);
      await promoteHq(t, seat, MAX_HQ_LEVEL);
      for (const key of RESOURCES) await fill(t, seat, key, BASE_CAP);
      const hq = (await t.query(api.view.playerView, seat)).me.buildings.find(
        (building) => building.key === 'hq',
      )!;
      await expect(
        t.mutation(api.constructions.start, {
          ...seat,
          building: 'hq',
          regionId: hq.regionId,
          point: { lon: hq.point[0], lat: hq.point[1] },
        }),
      ).rejects.toThrow('MAX_LEVEL_REACHED');
    });

    /** « Trop près de l'usine : 30 km au moins » — and a region counts nothing: far enough
     *  apart, two buildings stand in the same one. */
    it(`keeps ${BUILDING_SPACING_KM} km between two buildings of the player, in any region`, async () => {
      const t = boot();
      const seat = await launchedSeason(t);
      await promoteHq(t, seat, 2);
      for (const key of RESOURCES) await fill(t, seat, key, BASE_CAP);
      const [lon, lat] = regionFacts(MARNE)!.point;
      await raise(t, seat, 'barracks', MARNE);
      const refused: Record<string, unknown> = await t
        .mutation(api.constructions.start, {
          ...seat,
          building: 'warehouse',
          regionId: MARNE,
          point: { lon: lon + 0.1, lat },
        })
        .then(() => ({}))
        .catch((error: { data: Record<string, unknown> }) => error.data);
      expect(refused).toMatchObject({
        code: 'BUILDING_TOO_CLOSE',
        near: 'barracks',
        km: BUILDING_SPACING_KM,
      });
      await t.mutation(api.constructions.start, {
        ...seat,
        building: 'warehouse',
        regionId: MARNE,
        point: { lon: lon + 0.5, lat },
      });
    });

    /** Puts another player's building on a point — what the fog hides from the player. */
    const standOther = (t: ReturnType<typeof boot>, key: BuildingKey, regionId: string) =>
      t.run(async (ctx) => {
        const other = (await ctx.db.query('players').collect()).find(
          (player) => player.nation !== 'france',
        )!;
        await ctx.db.insert('buildings', {
          seasonId: other.seasonId,
          playerId: other._id,
          key,
          regionId,
          point: pointIn(regionId),
          level: 1,
        });
      });

    const myNotices = (t: ReturnType<typeof boot>, seat: Seat) =>
      t.run(async (ctx) => {
        const player = await seatIn(ctx, seat);
        return ctx.db
          .query('notices')
          .withIndex('byPlayer', (q) => q.eq('playerId', player._id))
          .collect();
      });

    const surveyedKeys = (t: ReturnType<typeof boot>, seat: Seat, regionId: string) =>
      t.run(async (ctx) => {
        const player = await seatIn(ctx, seat);
        const row = await ctx.db
          .query('regionSightings')
          .withIndex('byPlayerRegion', (q) => q.eq('playerId', player._id).eq('regionId', regionId))
          .unique();
        return (row?.installations ?? []).map((seen) => seen.key);
      });

    /**
     * **Un gisement porte une seule exploitation** (ADR 0029 §3), et le brouillard ne se lève pas
     * à la commande : l'ordre passe, la course se tranche quand le bâtiment se tiendrait, et le
     * tenant devient un relevé. Ce qu'on a relevé, ensuite, se refuse avant le clic.
     */
    it('settles a deposit somebody already works when it would stand, and surveys the holder', async () => {
      const t = boot();
      const seat = await launchedSeason(t);
      await standOther(t, 'mine', MOSELLE);

      const placed = await t.mutation(api.constructions.start, {
        ...seat,
        building: 'mine',
        regionId: MOSELLE,
        point: pointIn(MOSELLE),
      });
      expect(placed).toMatchObject({ cost: {}, level: 0 });
      const view = await t.query(api.view.playerView, seat);
      expect(view.me.buildings.some((building) => building.key === 'mine')).toBe(false);
      expect(view.me.foundation).toContainEqual({ key: 'mine', deposit: 'coal' });
      expect(await myNotices(t, seat)).toContainEqual(
        expect.objectContaining({ kind: 'constructionCancelled', reason: 'depositTaken' }),
      );
      expect(await surveyedKeys(t, seat, MOSELLE)).toEqual(['mine']);

      await expect(
        t.mutation(api.constructions.start, {
          ...seat,
          building: 'mine',
          regionId: MOSELLE,
          point: pointIn(MOSELLE),
        }),
      ).rejects.toThrow('DEPOSIT_TAKEN');
    });

    it('refunds a paid exploitation that loses the race at the end of its works', async () => {
      const t = boot();
      const seat = await launchedSeason(t);
      await promoteHq(t, seat, 2);
      for (const key of RESOURCES) await fill(t, seat, key, BASE_CAP);
      // The coal the season owed goes down on Calais: the next coal mine is paid for.
      await t.mutation(api.constructions.start, {
        ...seat,
        building: 'mine',
        regionId: PAS_DE_CALAIS,
        point: pointIn(PAS_DE_CALAIS),
      });
      const before = (await t.query(api.view.playerView, seat)).me.resources.steel.stock;
      await t.mutation(api.constructions.start, {
        ...seat,
        building: 'mine',
        regionId: MOSELLE,
        point: pointIn(MOSELLE),
      });
      await standOther(t, 'mine', MOSELLE);

      await vi.advanceTimersByTimeAsync(buildMinutes('mine', 1) * 60_000 + 1000);
      const view = await t.query(api.view.playerView, seat);
      expect(view.me.buildings.filter((building) => building.key === 'mine')).toHaveLength(1);
      expect(view.me.resources.steel.stock).toBeGreaterThanOrEqual(before);
      expect(await myNotices(t, seat)).toContainEqual(
        expect.objectContaining({ kind: 'constructionCancelled', reason: 'depositTaken' }),
      );
      expect(await surveyedKeys(t, seat, MOSELLE)).toEqual(['mine']);
    });

    /** **Seule une exploitation tient un gisement** : une caserne adverse sur le point n'y fait rien. */
    it('lets a mine go down where another key stands on the deposit', async () => {
      const t = boot();
      const seat = await launchedSeason(t);
      await standOther(t, 'barracks', MOSELLE);
      await t.mutation(api.constructions.start, {
        ...seat,
        building: 'mine',
        regionId: MOSELLE,
        point: pointIn(MOSELLE),
      });
      const view = await t.query(api.view.playerView, seat);
      expect(view.me.buildings.some((building) => building.key === 'mine')).toBe(true);
    });
  });

  /**
   * **One headquarters level, one new question.** The catalogue is the shape of the season's
   * progression, so the refusal has to name the step that opens the line — a locked key that
   * says nothing is a key the player believes is broken.
   */
  it('refuses a tile a research card holds, and names the card', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    const refused: Record<string, unknown> = await t
      .mutation(api.constructions.start, {
        ...seat,
        building: 'airfield',
        regionId: ARDENNES,
        point: pointIn(ARDENNES),
      })
      .then(() => ({}))
      .catch((error: { data: Record<string, unknown> }) => error.data);

    expect(refused).toMatchObject({ code: 'RESEARCH_REQUIRED', card: 'aviation' });

    await research(t, seat, ['aviation']);
    const started = await t.mutation(api.constructions.start, {
      ...seat,
      building: 'airfield',
      regionId: ARDENNES,
      point: pointIn(ARDENNES),
    });
    expect(started.finishesAt).toBeGreaterThan(Date.now());
  });

  /** **Un seul Centre de recherche** (#123) : sa tuile est ouverte dès le départ, et le second,
   *  même quand le premier n'est encore qu'un chantier, est refusé. */
  it('takes one research centre from the start, and refuses a second', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'researchCenter',
      regionId: ARDENNES,
      point: pointIn(ARDENNES),
    });
    await expect(
      t.mutation(api.constructions.start, {
        ...seat,
        building: 'researchCenter',
        regionId: JURA,
        point: pointIn(JURA),
      }),
    ).rejects.toThrow('ALREADY_BUILT');
  });

  /** The refusal above, taken back: the very key the card held is placed the minute the card
   *  comes to its end, at the headquarters the season plants. */
  it('opens a tile as soon as its card is researched', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await research(t, seat, ['listening']);
    const started = await t.mutation(api.constructions.start, {
      ...seat,
      building: 'listening',
      regionId: ARDENNES,
      point: pointIn(ARDENNES),
    });
    expect(started.finishesAt).toBeGreaterThan(Date.now());
  });

  /**
   * **A season may not owe what it cannot open, to any nation.** The foundation is placed by the
   * player under every other rule, the tier included, so a key above the launch level would be
   * a debt the season is born unable to pay — silently, since nothing would ever offer it. It
   * is read over the eight grounds, because the debt is national since 25/08.
   */
  it('never owes a foundation key above the headquarters it plants', () => {
    for (const nation of NATIONS) {
      for (const { key } of foundationOwed(nation, [])) {
        expect(buildingLockOf(key, [])).toBeNull();
      }
    }
  });

  /** The panel prices its lines off the served catalogue; it must lock them off the same one. */
  it('serves the card of every key beside its price', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    const view = await t.query(api.view.playerView, seat);
    for (const key of BUILDINGS) {
      expect(view.buildCatalog[key].lockedBy).toBe(buildingLockOf(key, []));
    }
  });

  it('refuses a second headquarters', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await expect(
      t.mutation(api.constructions.start, {
        ...seat,
        building: 'hq',
        regionId: MARNE,
        point: pointIn(MARNE),
      }),
    ).rejects.toThrow('HQ_ALREADY_BUILT');
  });

  /** **Un QG capturé n'est pas le sien** (ADR 0048 §4) : l'ancien QG repris ne barre pas la pose,
   *  comme il ne la barre pas au fantôme (`spotAt.already`). */
  it('does not count a captured headquarters as his own', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await t.run(async (ctx) => {
      const hq = (await ctx.db.query('buildings').collect()).find((held) => held.key === 'hq')!;
      await ctx.db.patch(hq._id, { capturedAt: Date.now() });
    });
    const refused = await t
      .mutation(api.constructions.start, {
        ...seat,
        building: 'hq',
        regionId: ARDENNES,
        point: pointIn(ARDENNES),
      })
      .then(
        () => null,
        (error: unknown) => String(error),
      );
    expect(refused ?? '').not.toContain('HQ_ALREADY_BUILT');
  });

  /** **Le QG propre barre toujours le second** : un QG capturé à côté n'ouvre rien. */
  it('refuses a second headquarters to one who holds his own beside a captured one', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await t.run(async (ctx) => {
      const hq = (await ctx.db.query('buildings').collect()).find((held) => held.key === 'hq')!;
      await ctx.db.insert('buildings', {
        seasonId: hq.seasonId,
        playerId: hq.playerId,
        key: 'hq',
        regionId: ARDENNES,
        point: pointIn(ARDENNES),
        level: 1,
        outpostId: null,
        capturedAt: Date.now(),
      });
    });
    await expect(
      t.mutation(api.constructions.start, {
        ...seat,
        building: 'hq',
        regionId: MARNE,
        point: pointIn(MARNE),
      }),
    ).rejects.toThrow('HQ_ALREADY_BUILT');
  });

  /** Abroad without an outpost, the refusal names the reach rather than falling silent —
   *  `movements.test.ts` holds the other half, the region an outpost does open. */
  it('refuses to build outside the nation with no outpost in reach', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await promoteHq(t, seat, 2);
    await expect(
      t.mutation(api.constructions.start, {
        ...seat,
        building: 'mine',
        regionId: RUHR,
        point: pointIn(RUHR),
      }),
    ).rejects.toThrow('OUT_OF_OUTPOST_REACH');
  });

  it('refuses an unknown region', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await promoteHq(t, seat, 2);
    await expect(
      t.mutation(api.constructions.start, {
        ...seat,
        building: 'farm',
        regionId: 'XXX-1',
        point: { lon: 0, lat: 0 },
      }),
    ).rejects.toThrow('UNKNOWN_REGION');
  });
});

/**
 * **The foundation is read off the ground, not off the format** (decision of 25/08). A season
 * owes a player one extractor per resource his own country holds — and a well only where there
 * is oil, which six nations out of eight have none of. What left with the list: the
 * warehouse and the arsenal, which are decisions and not ground.
 */
describe('the foundation a nation is owed', () => {
  it('owes France its headquarters, its two mines and its farm, and no well', () => {
    expect(foundationOwed('france', [])).toEqual([
      { key: 'hq', deposit: null },
      { key: 'mine', deposit: 'iron' },
      { key: 'mine', deposit: 'coal' },
      { key: 'farm', deposit: 'food' },
    ]);
  });

  /** The one ground that holds all four: the United States is the only nation whose foundation
   *  carries a well, alongside the Soviet Union. */
  it('owes the United States the same, plus the well its oil carries', () => {
    expect(foundationOwed('usa', [])).toEqual([
      { key: 'hq', deposit: null },
      { key: 'mine', deposit: 'iron' },
      { key: 'mine', deposit: 'coal' },
      { key: 'farm', deposit: 'food' },
      { key: 'oilWell', deposit: 'oil' },
    ]);
  });

  /** Kamaishi, added on 25/08: without it Japan held no iron at all and, with looting not coded,
   *  had no road to any — an unplayable nation rather than a shaped one. */
  it('owes Japan three extractors now that its iron exists, and still no well', () => {
    expect(foundationOwed('japan', []).map((due) => due.key)).toEqual([
      'hq',
      'mine',
      'mine',
      'farm',
    ]);
  });

  /**
   * **The criterion, not the case.** Japan was the one nation known short; what has to hold is
   * that no playable ground lacks a dry resource — a nation is never annexed (ADR 0004), so a
   * missing deposit at home is a missing deposit for the whole season.
   */
  it('leaves no playable nation short of iron, coal or bread', () => {
    for (const nation of NATIONS) {
      const held = homeDepositsOf(nation);
      for (const deposit of DEPOSITS) {
        if (deposit === 'oil') continue; // the one deliberate gap of the map, and the fuse
        expect({ nation, deposit, held: held.has(deposit) }).toEqual({
          nation,
          deposit,
          held: true,
        });
      }
    }
  });

  /** A nation still choosing its flag owes nothing: the lobby reads a player before he has one,
   *  and an empty debt is the honest answer rather than a throw. */
  it('owes nothing to a seat that has not taken a nation', () => {
    expect(foundationOwed(null, [])).toEqual([]);
  });

  /** A key held on several regions consumes one debt each time — two mines are two placements,
   *  and the third is paid for like anything else. */
  it('lets a standing key settle one debt at a time', () => {
    expect(foundationOwed('france', [{ key: 'mine', deposit: 'iron' }])).toEqual([
      { key: 'hq', deposit: null },
      { key: 'mine', deposit: 'coal' },
      { key: 'farm', deposit: 'food' },
    ]);
    expect(
      foundationOwed('france', [
        { key: 'hq', deposit: null },
        { key: 'mine', deposit: 'iron' },
        { key: 'mine', deposit: 'coal' },
        { key: 'farm', deposit: 'food' },
      ]),
    ).toEqual([]);
    expect(
      foundationOwed('france', [
        { key: 'barracks', deposit: null },
        { key: 'warehouse', deposit: null },
      ]),
    ).toEqual(foundationOwed('france', []));
  });

  /**
   * **Une dette est un couple, pas une clé** : deux mines posées sur du charbon ne soldent que
   * la dette du charbon. Comptée par clé, la mine de fer se payait ensuite 500 d'acier, et le
   * joueur restait sans la ressource qui fait tout le reste.
   */
  it('settles a debt on its deposit and on no other', () => {
    expect(
      foundationOwed('france', [
        { key: 'mine', deposit: 'coal' },
        { key: 'mine', deposit: 'coal' },
      ]),
    ).toEqual([
      { key: 'hq', deposit: null },
      { key: 'mine', deposit: 'iron' },
      { key: 'farm', deposit: 'food' },
    ]);
    expect(
      foundationOwed('france', [
        { key: 'mine', deposit: 'coal' },
        { key: 'mine', deposit: 'iron' },
      ]),
    ).toEqual([
      { key: 'hq', deposit: null },
      { key: 'farm', deposit: 'food' },
    ]);
  });

  /** Un extracteur posé là où il n'y a rien à extraire n'existe pas — et s'il existait, il ne
   *  solderait rien : la dette nomme un gisement. */
  it('settles nothing on ground that carries no deposit', () => {
    expect(foundationOwed('france', [{ key: 'mine', deposit: null }])).toEqual(
      foundationOwed('france', []),
    );
  });

  /** The warehouse and the arsenal are paid for now — they are what a player
   *  decides to do with his ground, never what the ground carries. */
  it('owes no warehouse or arsenal to anybody', () => {
    for (const nation of NATIONS) {
      const owed = foundationOwed(nation, []).map((due) => due.key);
      for (const key of ['warehouse', 'arsenal'] as const) {
        expect(owed).not.toContain(key);
      }
    }
  });
});

/**
 * **The foundation of a format.** What the season owes the player is placed by him — the region
 * is the one decision of the opening — and what it takes back is the price and the wait on what
 * is not one. The measure this answers: on the fifteen buildings, twelve first moves used to be
 * fatal, because the smallest set that works cost 110 steel against a kit of 100.
 */
describe('the foundation the season owes', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** The first free region a key may go up on, read exactly as the panel reads it. */
  const freeRegionFor = (
    view: {
      me: {
        regions: ReadonlyArray<{
          id: string;
          coastal: boolean;
          buildings: ReadonlyArray<unknown>;
        }>;
      };
    },
    key: BuildingKey,
    /** La dette nomme son gisement : la mine du fer ne se pose pas sur du charbon (`owedFreely`).
     *  `null` est la dette que le sol ne nomme pas — le quartier général, que n'importe quelle
     *  région libre acquitte. */
    deposit?: DepositKey | null,
  ): string | null =>
    view.me.regions.find((region) => {
      /** The deposit point that lies in the region, if any: the free spot is its own point. */
      const under = DEPOSIT_POINTS.find((point) => point.regionId === region.id)?.deposit ?? null;
      return (
        region.buildings.length === 0 &&
        keyRefusal(key, HQ_LEVEL_AT_LAUNCH, buildingLockOf(key, [])) === null &&
        (deposit === undefined || deposit === null || under === deposit) &&
        (EXPLOITED_DEPOSITS[key] === undefined
          ? key !== 'port'
          : under !== null && EXPLOITED_DEPOSITS[key]!.includes(under))
      );
    })?.id ?? null;

  /** What France is owed: iron, coal and bread — and no well, since the country has
   *  no oil. Every test of this file plays France, so this is the reading list. */
  const FRENCH_FOUNDATION = [
    { key: 'mine', deposit: 'iron' },
    { key: 'mine', deposit: 'coal' },
    { key: 'farm', deposit: 'food' },
  ] as const;

  /** Places what the season **still** owes, one key at a time, and hands back what it cost. */
  async function placeFoundation(t: ReturnType<typeof boot>, seat: Seat) {
    const bills: Array<Record<string, number>> = [];
    // The widest ground of the eight is owed four, and the loop is a guard, not a count.
    for (let guard = 0; guard < 8; guard += 1) {
      const view = await t.query(api.view.playerView, seat);
      const due = view.me.foundation[0];
      if (due === undefined) break;
      const regionId = freeRegionFor(view, due.key, due.deposit);
      if (regionId === null) throw new Error(`nowhere to place ${due.key}`);
      const { cost } = await t.mutation(api.constructions.start, {
        ...seat,
        building: due.key,
        regionId,
        point: pointIn(regionId),
      });
      bills.push(cost as Record<string, number>);
    }
    return bills;
  }

  it('stands whole once placed, for nothing and with nothing to wait for', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    const opening = await t.query(api.view.playerView, seat);
    expect(opening.me.foundation).toEqual(FRENCH_FOUNDATION);

    const bills = await placeFoundation(t, seat);

    const view = await t.query(api.view.playerView, seat);
    expect(bills.every((bill) => Object.keys(bill).length === 0)).toBe(true);
    expect(view.me.foundation).toEqual([]);
    expect(view.me.construction).toBeNull();
    expect(view.me.buildings).toHaveLength(FRENCH_FOUNDATION.length + 1);
    for (const { key } of FRENCH_FOUNDATION) {
      expect(view.me.buildings.map((building) => building.key)).toContain(key);
    }
    // Not one unit spent, the steel of the kit included — and it survives the ceiling of a
    // nation that has not placed its warehouse yet.
    expect(view.me.resources.steel.stock).toBe(KIT.steel);
  });

  /**
   * **Une dette de socle est un couple, et la pose lit le gisement de la région visée.** La
   * France doit deux mines, l'une au fer et l'autre au charbon : comptée par clé, deux mines
   * posées sur du charbon soldaient les deux, et le fer se payait ensuite 500 d'acier — le
   * joueur restait coincé sur la ressource qui fait tout le reste.
   */
  it('offers one mine per deposit and bills the second on the same ground', async () => {
    const t = boot();
    const seat = await launchedSeason(t);

    const offered = await t.mutation(api.constructions.start, {
      ...seat,
      building: 'mine',
      regionId: MOSELLE,
      point: pointIn(MOSELLE),
    });
    expect(offered.cost).toEqual({});
    expect(offered.finishesAt).toBe(Date.now());

    const billed = await t.mutation(api.constructions.start, {
      ...seat,
      building: 'mine',
      regionId: PAS_DE_CALAIS,
      point: pointIn(PAS_DE_CALAIS),
    });
    expect(billed.cost).toEqual(buildCost('mine', 1));
    expect(billed.finishesAt).toBeGreaterThan(Date.now());

    // The debt of the iron is untouched by two placements on coal, and it is still offered.
    const view = await t.query(api.view.playerView, seat);
    expect(view.me.foundation).toContainEqual({ key: 'mine', deposit: 'iron' });
    const iron = await t.mutation(api.constructions.start, {
      ...seat,
      building: 'mine',
      regionId: ANJOU,
      point: pointIn(ANJOU),
    });
    expect(iron.cost).toEqual({});
  });

  /**
   * **The lock belongs to the construction, not to the placement.** Playtest of 19/08: a paid
   * building launched before the offered mines, and "one construction at a time" then froze three
   * placements that cost nothing, wait for nothing and open no site of their own. The rule
   * still holds where it means something — the bill below.
   */
  it('places what the season owes while a paid construction runs', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await promoteHq(t, seat, 2);
    const paid = await t.mutation(api.constructions.start, {
      ...seat,
      building: 'barracks',
      regionId: ARDENNES,
      point: pointIn(ARDENNES),
    });
    expect(paid.finishesAt).toBeGreaterThan(Date.now());
    const spent = (await t.query(api.view.playerView, seat)).me.resources.steel.stock;

    const placed = await t.mutation(api.constructions.start, {
      ...seat,
      building: 'farm',
      regionId: JURA,
      point: pointIn(JURA),
    });
    expect(placed.cost).toEqual({});
    expect(placed.finishesAt).toBe(Date.now());

    const view = await t.query(api.view.playerView, seat);
    expect(view.me.buildings.map((building) => building.key)).toContain('farm');
    expect(view.me.resources.steel.stock).toBe(spent);
    // The paid site is untouched: what moved is what the offered placement is allowed to skip.
    expect(view.me.construction?.key).toBe('barracks');
  });

  /**
   * The hole the global lock used to hide. A running site stands nowhere yet, so the spacing
   * reads the queue too: an offered placement beside it would stand two buildings at one place
   * once the `finish` lands (ADR 0029).
   */
  it('keeps an offered placement away from a construction that is rising', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await promoteHq(t, seat, 2);
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'barracks',
      regionId: ARDENNES,
      point: pointIn(ARDENNES),
    });
    const [lon, lat] = regionFacts(ARDENNES)!.point;
    await expect(
      t.mutation(api.constructions.start, {
        ...seat,
        building: 'warehouse',
        regionId: ARDENNES,
        point: { lon: lon + 0.05, lat },
      }),
    ).rejects.toThrow('BUILDING_TOO_CLOSE');
  });

  /**
   * **A free placement never enters the queue.** It costs nothing, waits for nothing and opens
   * no site, so it has no rank, no bill and no turn — whatever the queue behind it is doing.
   */
  it('keeps an offered placement out of the queue, however long the queue is', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await promoteHq(t, seat, 2);
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'barracks',
      regionId: ARDENNES,
      point: pointIn(ARDENNES),
    });
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'warehouse',
      regionId: JURA,
      point: pointIn(JURA),
    });

    const placed = await t.mutation(api.constructions.start, {
      ...seat,
      building: 'farm',
      regionId: MARNE,
      point: pointIn(MARNE),
    });
    expect(placed).toMatchObject({ cost: {}, rank: null, finishesAt: Date.now() });

    const view = await t.query(api.view.playerView, seat);
    expect(view.me.buildings.map((building) => building.key)).toContain('farm');
    // The queue is exactly what it was: the offered placement passed beside it.
    expect(view.me.construction?.key).toBe('barracks');
    expect(view.me.constructionQueue.map((entry) => entry.key)).toEqual(['warehouse']);
  });

  /**
   * **No fatal first move.** Whatever a player builds first — and he may build anything the
   * ground takes — the foundation is still his to place afterwards. The ceiling is the only
   * refusal that can stand in the way, and it is the one the headquarters answers: hence the
   * guard rail below, which says the format leaves room for both.
   */
  it('stays reachable after any legal first placement', async () => {
    for (const first of BUILDINGS) {
      if (first === 'hq') continue; // a second headquarters is refused, and it is not a first move
      const t = boot();
      const seat = await launchedSeason(t);
      const opening = await t.query(api.view.playerView, seat);
      const regionId = freeRegionFor(opening, first);
      if (regionId === null) continue; // nothing in France takes it: not a first move either

      // A bill the kit cannot cover is not a first move: the season refuses it before the
      // player can make it. Anything else the server refuses would be a hole, and fails here.
      const paid = await t
        .mutation(api.constructions.start, {
          ...seat,
          building: first,
          regionId,
          point: pointIn(regionId),
        })
        .then(
          () => true,
          (refusal: { data?: { code?: string } }) => {
            if (refusal.data?.code !== 'INSUFFICIENT_RESOURCE') throw refusal;
            return false;
          },
        );
      if (!paid) continue;
      // A paid first move opens a construction, and one construction at a time is the rule —
      // so the placements below wait for it exactly as a player would.
      vi.advanceTimersByTime(24 * 3_600_000);
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      await promoteHq(t, seat, MAX_HQ_LEVEL);

      const bills = await placeFoundation(t, seat);
      expect(bills.every((bill) => Object.keys(bill).length === 0)).toBe(true);
      const view = await t.query(api.view.playerView, seat);
      expect(view.me.foundation).toEqual([]);
    }
    /** Quatorze saisons lancées bout à bout, et chacune pose désormais ses objectifs
     *  neutres (17/09) : le budget par défaut est celui d'un cas, pas d'une quinzaine. */
  }, 60_000);
});

/**
 * **Le quartier général se pose, il n'est plus planté** (décision 1b du 13/09, révision des ADR
 * 0015 et 0017 §2). Ce qui a rouvert la question : un gisement sous
 * le QG est un gisement perdu — c'est au joueur de choisir ce qu'il sacrifie.
 */
describe('the headquarters the player puts up', () => {
  it('opens the foundation, and nothing else goes up before it', async () => {
    const t = boot();
    const seat = await launchedWithoutHq(t);

    const view = await t.query(api.view.playerView, seat);
    expect(view.me.buildings).toEqual([]);
    expect(view.me.hqLevel).toBe(0);
    expect(view.me.foundation[0]).toEqual({ key: 'hq', deposit: null });
    // La mine est offerte elle aussi, et elle attend quand même : le QG d'abord.
    await expect(
      t.mutation(api.constructions.start, {
        ...seat,
        building: 'mine',
        regionId: MOSELLE,
        point: pointIn(MOSELLE),
      }),
    ).rejects.toThrow('HQ_FIRST');
  });

  /** Gratuit, immédiat, au niveau du lancement — et il amène sa compagnie, que la dotation
   *  donnait jusqu'au 13/09. */
  it('goes down for nothing, standing at once, with the company the launch used to give', async () => {
    const t = boot();
    const seat = await launchedWithoutHq(t);
    const opening = await t.query(api.view.playerView, seat);

    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'hq',
      regionId: MARNE,
      point: pointIn(MARNE),
    });

    const view = await t.query(api.view.playerView, seat);
    expect(view.me.construction).toBeNull();
    expect(view.me.buildings).toEqual([
      expect.objectContaining({ key: 'hq', regionId: MARNE, level: HQ_LEVEL_AT_LAUNCH }),
    ]);
    expect(view.me.resources.steel.stock).toBe(opening.me.resources.steel.stock);
    expect(view.me.foundation.some((due) => due.key === 'hq')).toBe(false);
    const hq = view.me.buildings[0]!;
    expect(view.me.troops).toEqual([
      expect.objectContaining({
        role: 'infantry',
        tier: 1,
        strength: nominalStrength('infantry', 1),
      }),
      expect.objectContaining({ role: 'landTransport', tier: 1 }),
    ]);
    for (const troop of view.me.troops)
      expect(troop.stationedAt).toEqual({ kind: 'building', buildingId: hq.id });
  });

  it('is refused a second time, wherever it is aimed', async () => {
    const t = boot();
    const seat = await launchedWithoutHq(t);
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'hq',
      regionId: MARNE,
      point: pointIn(MARNE),
    });

    await expect(
      t.mutation(api.constructions.start, {
        ...seat,
        building: 'hq',
        regionId: ARDENNES,
        point: pointIn(ARDENNES),
      }),
    ).rejects.toThrow('HQ_ALREADY_BUILT');
  });

  /**
   * **Le sacrifice, exécutable.** Le QG posé sur un gisement ne l'exploite pas, mais l'espacement
   * en écarte la mine que le socle y devait. La dette du charbon reste due ailleurs plutôt que de
   * disparaître avec le gisement (ADR 0029).
   */
  it('takes a deposit if that is where the player wants it, and the mine loses it', async () => {
    const t = boot();
    const seat = await launchedWithoutHq(t);
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'hq',
      regionId: MOSELLE,
      point: pointIn(MOSELLE),
    });

    const view = await t.query(api.view.playerView, seat);
    expect(view.me.buildings).toEqual([
      expect.objectContaining({ key: 'hq', regionId: MOSELLE, level: HQ_LEVEL_AT_LAUNCH }),
    ]);
    expect(view.me.foundation).toContainEqual({ key: 'mine', deposit: 'coal' });
    await expect(
      t.mutation(api.constructions.start, {
        ...seat,
        building: 'mine',
        regionId: MOSELLE,
        point: pointIn(MOSELLE),
      }),
    ).rejects.toThrow('BUILDING_TOO_CLOSE');
    // Et le charbon se prend ailleurs : la dette suit l'espèce du gisement, pas le point perdu.
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'mine',
      regionId: PAS_DE_CALAIS,
      point: pointIn(PAS_DE_CALAIS),
    });
    expect((await t.query(api.view.playerView, seat)).me.foundation).not.toContainEqual({
      key: 'mine',
      deposit: 'coal',
    });
  });

  /** The point of the whole rule: the first construction of a season is a choice again. */
  it('lets a fresh player raise his first farm without building it first', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'farm',
      regionId: MARNE,
      point: pointIn(MARNE),
    });
  });

  it('gives every playable nation a capital that exists, at home', () => {
    for (const nation of NATIONS) {
      const facts = regionFacts(capitalRegionOf(nation));
      expect(facts?.country).toBe(ADM0_BY_NATION[nation]);
    }
  });

  /** A capital pointing nowhere would leave a player without headquarters, hence without
   *  slots and without a buildable anything — a symptom hours away from its cause. */
  it('fails loudly on a capital code that matches no region', () => {
    const broken = Object.fromEntries(NATIONS.map((nation) => [nation, 'FRA-9999'])) as Record<
      Nation,
      string
    >;
    expect(() => capitalRegionOf('france', broken)).toThrow('UNKNOWN_CAPITAL_REGION');
  });
});

/**
 * **La file de chantier prépayée** (décision du 25/08). One construction advances at once
 * (ADR 0031) — but what is behind it is a queue without a ceiling, and
 * every entry of it has already settled its bill. The objection the single site answered was a
 * queue that *promised* a stacking the server refuses; a prepaid entry promises nothing.
 *
 * It is the very patron of `recruitments` (`troops.ts`), deliberately: one model of queue in the
 * game, not two. The symmetry is asserted below rather than described.
 */
describe('the construction queue', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** Paid keys with no deposit and no coast to ask for: three sites the ground never refuses.
   *  Two of them open one level above the launch, so every test here promotes first. */
  const SITES = [
    { building: 'barracks' as const, regionId: ARDENNES, point: pointIn(ARDENNES) },
    { building: 'warehouse' as const, regionId: JURA, point: pointIn(JURA) },
    { building: 'barracks' as const, regionId: ANJOU, point: pointIn(ANJOU) },
  ];

  const steelOf = async (t: ReturnType<typeof boot>, seat: Seat) =>
    (await t.query(api.view.playerView, seat)).me.resources.steel.stock;

  /**
   * **A finished building changes the rates, and the hours before it were not worked at them.**
   * `finish` wrote the new level without settling first, so the next reading integrated the
   * *new* rate from the last settlement — the whole build time paid at the level it was still
   * short of.
   */
  it('settles the stocks before a finished level changes the rate', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await promoteHq(t, seat, 3);
    await raise(t, seat, 'farm', MARNE);
    await fill(t, seat, 'food', 0);

    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'farm',
      regionId: MARNE,
      point: pointIn(MARNE),
    });
    // A level-3 headquarters builds at 0.8² of the scale (ADR 0031).
    const minutes = Math.round(buildMinutes('farm', 2) * 0.64);
    vi.advanceTimersByTime(minutes * 60_000 + 1);
    await t.finishInProgressScheduledFunctions();

    const view = await t.query(api.view.playerView, seat);
    const hours = (minutes * 60_000 + 1) / 3_600_000;
    // The hours were worked by a level-1 farm; the level 2 only earns from here on.
    expect(view.me.resources.food.stock).toBeCloseTo(hours * EXTRACTION_PER_HOUR.food, 0);
  });

  it('bills every entry at the enqueue and runs them one at a time, in order', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await promoteHq(t, seat, 1);
    const opening = await steelOf(t, seat);

    for (const site of SITES) await t.mutation(api.constructions.start, { ...seat, ...site });

    // Not one stone laid, and the three bills are already settled.
    const spent = SITES.reduce(
      (total, site) => total + (buildCost(site.building, 1).steel ?? 0),
      0,
    );
    expect(await steelOf(t, seat)).toBe(opening - spent);

    const queued = await t.query(api.view.playerView, seat);
    expect(queued.me.construction?.key).toBe('barracks');
    expect(queued.me.constructionQueue.map((entry) => entry.key)).toEqual([
      'warehouse',
      'barracks',
    ]);

    // Only the head is dated: the followers are dated nowhere until their turn comes.
    const dated = await t.run(async (ctx) =>
      (await ctx.db.query('constructions').collect()).filter((row) => row.finishesAt !== null),
    );
    expect(dated).toHaveLength(1);

    vi.advanceTimersByTime(buildMinutes('barracks', 1) * 60_000);
    await t.finishInProgressScheduledFunctions();

    const midway = await t.query(api.view.playerView, seat);
    expect(midway.me.buildings.map((building) => building.key)).toContain('barracks');
    expect(midway.me.construction?.key).toBe('warehouse');
    expect(midway.me.constructionQueue.map((entry) => entry.key)).toEqual(['barracks']);

    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const done = await t.query(api.view.playerView, seat);
    expect(done.me.construction).toBeNull();
    expect(done.me.constructionQueue).toEqual([]);
    for (const site of SITES) {
      expect(done.me.buildings).toContainEqual(
        expect.objectContaining({ key: site.building, regionId: site.regionId, level: 1 }),
      );
    }
  });

  const datedCount = (t: ReturnType<typeof boot>) =>
    t.run(
      async (ctx) =>
        (await ctx.db.query('constructions').collect()).filter((row) => row.finishesAt !== null)
          .length,
    );

  /** **Un niveau accélère** (ADR 0031) : un QG de niveau 2 bâtit un chantier à la fois, 20 %
   *  plus vite que le barème. */
  it('runs one works at a time, sped up by the level of the headquarters', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await promoteHq(t, seat, 2);
    for (const site of SITES.slice(0, 2))
      await t.mutation(api.constructions.start, { ...seat, ...site });

    expect(await datedCount(t)).toBe(1);
    const view = await t.query(api.view.playerView, seat);
    expect(view.me.construction?.minutesLeft).toBeCloseTo(
      Math.round(buildMinutes('barracks', 1) * 0.8),
      0,
    );
    expect(view.buildCatalog.barracks.minutes).toBe(Math.round(buildMinutes('barracks', 1) * 0.8));
  });

  /** **La durée datée reste celle du départ** : le QG s'élève pendant qu'un chantier monte, la vue
   *  sert toujours la durée écrite, donc la barre de l'écran ne saute pas. */
  it('serves the length a running works was dated by, whatever the headquarters becomes', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await promoteHq(t, seat, 2);
    await t.mutation(api.constructions.start, { ...seat, ...SITES[0]! });
    const dated = worksMinutes('barracks', 1, 2);
    expect((await t.query(api.view.playerView, seat)).me.construction?.minutes).toBe(dated);

    await promoteHq(t, seat, 4);
    const view = await t.query(api.view.playerView, seat);
    expect(view.me.construction?.minutes).toBe(dated);
    expect(worksMinutes('barracks', 1, 4)).toBeLessThan(dated);
  });

  /** One entry per point, and the spacing reads the queue: two entries aiming at one place would
   *  leave two buildings on it, and the door that refuses it is the enqueue — never the start. */
  it('refuses a second entry on a point the queue already aims at', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await promoteHq(t, seat, 2);
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'barracks',
      regionId: ARDENNES,
      point: pointIn(ARDENNES),
    });
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'warehouse',
      regionId: JURA,
      point: pointIn(JURA),
    });

    // Against the head, and against a follower alike.
    await expect(
      t.mutation(api.constructions.start, {
        ...seat,
        building: 'barracks',
        regionId: ARDENNES,
        point: pointIn(ARDENNES),
      }),
    ).rejects.toThrow('ALREADY_QUEUED_HERE');
    await expect(
      t.mutation(api.constructions.start, {
        ...seat,
        building: 'barracks',
        regionId: JURA,
        point: pointIn(JURA),
      }),
    ).rejects.toThrow('ALREADY_QUEUED_HERE');
  });

  /**
   * **The second door.** An entry is accepted against the world as it stood at the enqueue; by
   * the time its turn comes the world may have taken the right back. Nothing starts on a right
   * that no longer exists — the entry is cancelled, refunded whole, and said in the journal.
   *
   * Steel is the reserve read here on purpose: a fresh nation stands no mine on iron, so
   * nothing produces any, and every unit of it that moves is a bill or a refund.
   */
  it('cancels a head whose right has gone, refunds it whole and files a notice', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await promoteHq(t, seat, 2);
    const opening = await steelOf(t, seat);
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'barracks',
      regionId: ARDENNES,
      point: pointIn(ARDENNES),
    });
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'warehouse',
      regionId: JURA,
      point: pointIn(JURA),
    });

    // The follower's ground goes under the queue: the building below is put up without paying,
    // and what is under test is what the *start* of the follower does about it.
    await raise(t, seat, 'listening', JURA);

    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const after = await t.query(api.view.playerView, seat);
    expect(after.me.buildings.map((building) => building.key)).toContain('barracks');
    // The follower never rose, and its matter came back whole — only the head's bill stands.
    expect(after.me.constructionQueue).toEqual([]);
    expect(after.me.construction).toBeNull();
    expect(after.me.buildings.filter((building) => building.regionId === JURA)).toHaveLength(1);
    expect(await steelOf(t, seat)).toBe(opening - (buildCost('barracks', 1).steel ?? 0));

    // The head that did rise files its own line: the journal owes a player the site he built
    // as much as the one the world took back.
    expect(
      after.notices.map((notice) => [notice.kind, 'building' in notice ? notice.building : null]),
    ).toEqual(
      expect.arrayContaining([
        ['constructionFinished', 'barracks'],
        ['constructionCancelled', 'warehouse'],
      ]),
    );
  });

  /** The head has started and has consumed the queue's time; the follower has not, and its
   *  matter is handed back untouched — the very rule `troops.cancel` writes for a batch. */
  it('refunds a follower in full and refuses to cancel the head', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await promoteHq(t, seat, 1);
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'barracks',
      regionId: ARDENNES,
      point: pointIn(ARDENNES),
    });
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'warehouse',
      regionId: JURA,
      point: pointIn(JURA),
    });

    const before = await t.query(api.view.playerView, seat);
    const head = before.me.construction!;
    const follower = before.me.constructionQueue[0]!;

    await expect(
      t.mutation(api.constructions.cancel, { ...seat, constructionId: head.id }),
    ).rejects.toThrow('CONSTRUCTION_ALREADY_STARTED');

    const { refunded } = await t.mutation(api.constructions.cancel, {
      ...seat,
      constructionId: follower.id,
    });
    expect(refunded).toEqual(buildCost('warehouse', 1));

    const after = await t.query(api.view.playerView, seat);
    expect(after.me.constructionQueue).toEqual([]);
    expect(after.me.construction?.key).toBe('barracks');
    for (const [resource, amount] of Object.entries(refunded) as ReadonlyArray<
      [ResourceKey, number]
    >) {
      expect(after.me.resources[resource].stock).toBe(before.me.resources[resource].stock + amount);
    }
  });

  /**
   * **One model of queue, not two.** Recruitment and construction have to debit at the enqueue
   * and refund a batch that has not started, or the day one of them drifts a player will have
   * learned a rule that only holds on one screen. The two are checked against each other here
   * rather than each against a paragraph.
   */
  it('debits and refunds exactly as the recruitment queue does', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await promoteHq(t, seat, 2);
    await fill(t, seat, 'steel', 100_000);
    await fill(t, seat, 'ammunition', 100_000);
    await fill(t, seat, 'food', 100_000);
    await raise(t, seat, 'barracks', MARNE);
    // One lane: the follower measured below must wait behind the head.
    await promoteHq(t, seat, 1);
    const barracks = await t.run(
      async (ctx) =>
        (await ctx.db.query('buildings').collect()).find((row) => row.key === 'barracks')!._id,
    );

    /** What one enqueue takes and what its cancellation gives back, whichever queue it was. */
    const measure = async (enqueue: () => Promise<unknown>, withdraw: () => Promise<unknown>) => {
      const before = await t.query(api.view.playerView, seat);
      await enqueue();
      const paid = await t.query(api.view.playerView, seat);
      await withdraw();
      const back = await t.query(api.view.playerView, seat);
      return {
        debited: RESOURCES.map(
          (key) => before.me.resources[key].stock - paid.me.resources[key].stock,
        ),
        restored: RESOURCES.map(
          (key) => back.me.resources[key].stock - paid.me.resources[key].stock,
        ),
      };
    };

    // Both queues get a head first, so what is measured is a *follower* on either side.
    await t.mutation(api.troops.recruit, {
      ...seat,
      buildingId: barracks,
      role: 'infantry',
      tier: 1,
    });
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'barracks',
      regionId: ARDENNES,
      point: pointIn(ARDENNES),
    });

    const troops = await measure(
      () =>
        t.mutation(api.troops.recruit, {
          ...seat,
          buildingId: barracks,
          role: 'infantry',
          tier: 1,
        }),
      async () => {
        const waiting = await t.run(async (ctx) =>
          (await ctx.db.query('recruitments').collect()).find((row) => row.finishesAt === null),
        );
        await t.mutation(api.troops.cancel, { ...seat, recruitmentId: waiting!._id });
      },
    );
    const sites = await measure(
      () =>
        t.mutation(api.constructions.start, {
          ...seat,
          building: 'warehouse',
          regionId: JURA,
          point: pointIn(JURA),
        }),
      async () => {
        const waiting = (await t.query(api.view.playerView, seat)).me.constructionQueue[0]!;
        await t.mutation(api.constructions.cancel, {
          ...seat,
          constructionId: waiting.id as Id<'constructions'>,
        });
      },
    );

    // Same shape on both sides: something goes out at the enqueue, and all of it comes back.
    for (const queue of [troops, sites]) {
      expect(queue.debited.some((moved) => moved > 0)).toBe(true);
      expect(queue.restored).toEqual(queue.debited);
    }
  });
});

describe('a region counts nothing (ADR 0029)', () => {
  it('takes a second building in a region that already carries one, far enough apart', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await promoteHq(t, seat, 2);
    await raise(t, seat, 'warehouse', MARNE);
    const [lon, lat] = regionFacts(MARNE)!.point;
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'barracks',
      regionId: MARNE,
      point: { lon: lon + 0.5, lat },
    });
  });

  /** Raising a level moves nothing, so neither the spacing nor the deposit has anything to say. */
  it('lets a building already there rise a level', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await promoteHq(t, seat, 2);
    await raise(t, seat, 'mine', MOSELLE);
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'mine',
      regionId: MOSELLE,
      point: pointIn(MOSELLE),
    });
  });
});

/** **Un site, c'est un sol** (ADR 0020 §10) : le sol national, ou le disque d'un avant-poste. */
describe('the ground a site reaches', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** Puts an outpost of the player on the map, at a point, at the level asked. */
  async function plantOutpost(
    t: ReturnType<typeof boot>,
    seat: Seat,
    point: { lon: number; lat: number },
    level = 1,
  ): Promise<Id<'outposts'>> {
    return t.run(async (ctx) => {
      const player = await seatIn(ctx, seat);
      return ctx.db.insert('outposts', {
        seasonId: player.seasonId,
        playerId: player._id,
        point,
        hostCountry: 'DZA',
        level,
        foundedAt: Date.now(),
        disabledUntil: null,
        immuneUntil: null,
      });
    });
  }

  /** El Tarf, on the Algerian coast: quatre régions algériennes dans la portée d'un point de
   *  **niveau un** — 120 km depuis la révision du 31/08, contre 400 avant elle — et pas un pouce
   *  de sol français alentour, donc ce que le point porte est à lui et le budget national ne lui
   *  prête rien. Ghardaïa, dans le Sahara, n'avait plus qu'elle-même à moins de cent vingt
   *  kilomètres. */
  const EL_TARF = { lon: 8.15, lat: 36.72 };
  const NEAR_EL_TARF = 'DZA-2164'; // El Tarf itself
  const ALSO_NEAR = 'DZA-2163'; // Annaba, 57 km away
  const SOUK_AHRAS = 'DZA-2222'; // 66 km away
  const GUELMA = 'DZA-2218'; // 76 km away
  /** Jijel, 158 km de la première de ses cellules : la voisine que le disque d'un point neuf
   *  n'atteint pas (révision du 17/09 — Skikda, son ancienne doublure, est à 72 km du point et
   *  n'était hors d'atteinte que par son pôle). */
  const OUT_OF_REACH = 'DZA-2165';

  /**
   * **La vue sert le cercle entier d'un point, pas la seule région de son pied** (ADR 0020 §1 :
   * là où je tiens est là où je peux bâtir). `heldOver` colorait le cercle depuis toujours,
   * quand `me.regions` n'offrait que le sol du point : le joueur voyait tenu ce sur quoi la
   * carte ne lui donnait aucune icône de construction, et le serveur, lui, acceptait déjà.
   */
  it('serves every region inside the reach of an outpost, and none beyond it', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    const outpostId = await plantOutpost(t, seat, EL_TARF, 1);

    const view = await t.query(api.view.playerView, seat);
    const served = new Map(view.me.regions.map((region) => [region.id, region]));
    for (const regionId of [NEAR_EL_TARF, ALSO_NEAR, SOUK_AHRAS, GUELMA]) {
      expect(served.get(regionId)?.site).toEqual({ outpostId });
    }
    expect(served.has(OUT_OF_REACH)).toBe(false);
  });

  /** **Un point hors service ancre encore** (ADR 0020 §10) : il ne colore plus, et c'est une
   *  autre question — ce qu'il porte reste à lui, et la vue continue de l'offrir. */
  it('serves the reach of an outpost out of service', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    const outpostId = await plantOutpost(t, seat, EL_TARF, 1);
    await t.run(async (ctx) =>
      ctx.db.patch(outpostId, { disabledUntil: Date.now() + 6 * 60 * 60 * 1000 }),
    );

    const view = await t.query(api.view.playerView, seat);
    const served = view.me.regions.find((region) => region.id === ALSO_NEAR);
    expect(served?.site).toEqual({ outpostId });
    expect(served?.linked).toBe(false);
  });

  /**
   * **An outpost destroyed leaves its buildings standing and its anchor dead** (ADR 0020 §10).
   * Nothing is re-hung anywhere — that would move an old placement into a budget its owner
   * never spent — and nothing more goes up on the ground it used to cover.
   */
  it('accepts no placement once the outpost that carried the ground is gone', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    const outpostId = await plantOutpost(t, seat, EL_TARF, 3);
    await fill(t, seat, 'steel', 100_000);
    await fill(t, seat, 'food', 100_000);
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'warehouse',
      regionId: NEAR_EL_TARF,
      point: pointIn(NEAR_EL_TARF),
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    await t.run(async (ctx) => ctx.db.delete(outpostId));

    const after = await t.query(api.view.playerView, seat);
    expect(after.me.buildings.some((building) => building.regionId === NEAR_EL_TARF)).toBe(true);
    await expect(
      t.mutation(api.constructions.start, {
        ...seat,
        building: 'warehouse',
        regionId: ALSO_NEAR,
        point: pointIn(ALSO_NEAR),
      }),
    ).rejects.toThrow('OUT_OF_OUTPOST_REACH');
  });

  /** **One rule, both ends**: a building that lost the outpost covering it is refused its raise,
   *  and the sheet says the server's own sentence before the gesture. */
  it('refuses to raise a building whose outpost is gone, and the screen says the same', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    const outpostId = await plantOutpost(t, seat, EL_TARF, 3);
    await fill(t, seat, 'steel', 100_000);
    await fill(t, seat, 'food', 100_000);
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'warehouse',
      regionId: NEAR_EL_TARF,
      point: pointIn(NEAR_EL_TARF),
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    await t.run(async (ctx) => ctx.db.delete(outpostId));

    const view = await t.query(api.view.playerView, seat);
    const stranded = view.me.buildings.find((building) => building.regionId === NEAR_EL_TARF)!;
    const hold = upgradeHold(
      { ...stranded, name: stranded.key },
      view as unknown as PlayerView,
      view.loadedAt,
    );
    expect(hold).toEqual({ kind: 'outOfReach', outpostLevels: [] });

    const refusal = await t
      .mutation(api.constructions.start, {
        ...seat,
        building: stranded.key,
        regionId: stranded.regionId,
        point: { lon: stranded.point[0], lat: stranded.point[1] },
      })
      .catch((problem: unknown) => problem);
    expect(String(refusal)).toContain('OUT_OF_OUTPOST_REACH');
    expect(upgradeHoldText(hold!)).toBe(
      fr.errors.OUT_OF_OUTPOST_REACH({ reachKm: 0, hasOutposts: false }),
    );
  });

  /**
   * **Le frein de l'expansion est le prix, puis l'entretien** (ADR 0028 §2, qui reprend ce que
   * la révision du 15/09 de l'ADR 0020 avait retiré). Un avant-poste debout mange des vivres
   * selon son niveau, et ne touche aucun autre taux.
   */
  it('eats food and burns coal by its level, and touches no other rate', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    const before = await t.query(api.view.playerView, seat);
    expect(before.me.upkeep.outposts).toBe(0);

    await plantOutpost(t, seat, EL_TARF, 3);
    const after = await t.query(api.view.playerView, seat);
    expect(after.me.upkeep.outposts).toBe(1);
    /** The point eats food by its level (ADR 0028 §2), its lookout burns coal by its level
     *  (ADR 0037 §2), and it touches no other rate. */
    expect(after.me.upkeep.outpostFoodPerHour).toBe(3 * OUTPOST_FOOD_PER_HOUR_PER_LEVEL);
    expect(after.me.upkeep.listeningCoalPerHour).toBe(lookoutCoalPerHour(3));
    for (const key of RESOURCES) {
      const eaten =
        key === 'food'
          ? after.me.upkeep.outpostFoodPerHour
          : key === 'coal'
            ? after.me.upkeep.listeningCoalPerHour
            : 0;
      expect(after.me.resources[key].ratePerHour).toBe(
        before.me.resources[key].ratePerHour - eaten,
      );
    }
  });
});

describe('the arsenal is commanded', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const chainOf = <T extends { by: string }>(
    view: { me: { chains: ReadonlyArray<T> } },
    key: string,
  ): T => {
    const chain = view.me.chains.find((candidate) => candidate.by === key);
    if (!chain) throw new Error(`no chain served for ${key}`);
    return chain;
  };

  /**
   * The defect the rule exists to correct, and nobody could see it: an arsenal at level 3 took
   * 216 steel a day from a player saving 430 for a carrier, with no way to stop it.
   */
  it('takes nothing until it is told to, and says so rather than reading as broken', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'arsenal', MOSELLE);
    vi.advanceTimersByTime(20 * 3_600_000);

    const view = await t.query(api.view.playerView, seat);
    expect(view.me.resources.steel.stock).toBe(KIT.steel);
    expect(view.me.resources.ammunition.stock).toBe(KIT.ammunition);
    expect(chainOf(view, 'arsenal')).toMatchObject({ state: 'idle', commanded: true, order: null });
  });

  it('converts exactly the lot, once, and then falls silent again', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'arsenal', MOSELLE);
    await t.mutation(api.industry.order, { ...seat, chain: 'arsenal', quantity: 12 });

    // Four hours at three an hour would make twelve; twenty hours make twelve all the same.
    vi.advanceTimersByTime(20 * 3_600_000);
    const view = await t.query(api.view.playerView, seat);
    expect(view.me.resources.ammunition.stock).toBe(KIT.ammunition + 12);
    // One coal and one steel a round (ADR 0028 §1).
    expect(view.me.resources.coal.stock).toBe(KIT.coal - 12);
    expect(view.me.resources.steel.stock).toBe(KIT.steel - 12);
    expect(chainOf(view, 'arsenal')).toMatchObject({
      state: 'idle',
      order: { ordered: 12, produced: 12 },
    });
  });

  /**
   * The figure the brief calls false: "3 / h" printed beside "à sec" is the interface telling
   * a player he is producing when he is not.
   */
  it('serves the real rate, with the nominal beside it', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'arsenal', MOSELLE);

    await fill(t, seat, 'coal', 100);

    const idle = chainOf(await t.query(api.view.playerView, seat), 'arsenal');
    expect(idle).toMatchObject({ perHour: 0, nominalPerHour: 3 });

    await t.mutation(api.industry.order, { ...seat, chain: 'arsenal', quantity: 60 });
    const running = chainOf(await t.query(api.view.playerView, seat), 'arsenal');
    expect(running).toMatchObject({ perHour: 3, nominalPerHour: 3, state: 'running' });
  });

  /** Nothing is taken in advance, so dropping a lot returns nothing — and owes nothing. */
  it('leaves the unconverted matter where it was when a lot is dropped', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'arsenal', MOSELLE);
    await fill(t, seat, 'coal', 100);
    await t.mutation(api.industry.order, { ...seat, chain: 'arsenal', quantity: 90 });
    vi.advanceTimersByTime(2 * 3_600_000);
    await t.mutation(api.industry.cancelOrder, { ...seat, chain: 'arsenal' });
    vi.advanceTimersByTime(20 * 3_600_000);

    const view = await t.query(api.view.playerView, seat);
    // Six made in two hours, and not one more after the drop.
    expect(view.me.resources.ammunition.stock).toBe(KIT.ammunition + 6);
    expect(view.me.resources.coal.stock).toBe(100 - 6);
    expect(view.me.resources.steel.stock).toBe(KIT.steel - 6);
    expect(chainOf(view, 'arsenal')).toMatchObject({ state: 'idle', order: null });
  });

  it('refuses a lot the input reserve cannot cover, and names the ceiling', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'arsenal', MOSELLE);

    await expect(
      t.mutation(api.industry.order, { ...seat, chain: 'arsenal', quantity: KIT.coal + 1 }),
    ).rejects.toThrow(/ORDER_ABOVE_RESERVE/);

    // The scarcer of the two inputs sets the ceiling: the kit holds less coal than steel.
    const view = await t.query(api.view.playerView, seat);
    expect(chainOf(view, 'arsenal').lines[0]?.maxOrder).toBe(KIT.coal);
  });

  it('refuses the oil line before its card, then runs it at three coal for one oil', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'arsenal', MOSELLE);
    await fill(t, seat, 'coal', 100);

    await expect(
      t.mutation(api.industry.order, { ...seat, chain: 'arsenal', line: 'oil', quantity: 10 }),
    ).rejects.toThrow(/RESEARCH_REQUIRED/);
    const locked = chainOf(await t.query(api.view.playerView, seat), 'arsenal');
    expect(locked.lines.find((line) => line.output === 'oil')?.lockedBy).toBe('syntheticOil');

    await research(t, seat, ['syntheticOil']);
    const oilBefore = (await t.query(api.view.playerView, seat)).me.resources.oil.stock;
    await t.mutation(api.industry.order, { ...seat, chain: 'arsenal', line: 'oil', quantity: 10 });
    vi.advanceTimersByTime(3_600_000);

    const view = await t.query(api.view.playerView, seat);
    const rate = FACTORY_LINES.oil.perHourPerLevel;
    expect(chainOf(view, 'arsenal')).toMatchObject({ output: 'oil', state: 'running' });
    expect(view.me.resources.oil.stock).toBeGreaterThanOrEqual(oilBefore + rate);
    expect(view.me.resources.coal.ratePerHour).toBe(-3 * rate);
  });

  it('stops the oil line dry of coal and says so', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'arsenal', MOSELLE);
    await research(t, seat, ['syntheticOil']);
    await fill(t, seat, 'coal', 30);
    await t.mutation(api.industry.order, { ...seat, chain: 'arsenal', line: 'oil', quantity: 10 });
    await fill(t, seat, 'coal', 0);
    vi.advanceTimersByTime(3_600_000);

    const view = await t.query(api.view.playerView, seat);
    expect(chainOf(view, 'arsenal')).toMatchObject({
      output: 'oil',
      state: 'starved',
      missing: 'coal',
    });
  });

  it('refuses to command a building that is no chain', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'farm', MARNE);

    await expect(
      t.mutation(api.industry.order, { ...seat, chain: 'farm', quantity: 10 }),
    ).rejects.toThrow(/CHAIN_NOT_COMMANDED/);
  });

  /**
   * `v.number()` admits NaN, and NaN is false against every comparison: `wanted <= 0` and
   * `wanted > maximum` both let it through, the lot was filed, and every stock became NaN — after
   * which no price could ever be refused again.
   */
  it('refuses a lot that is not a number, and leaves every stock as it was', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'arsenal', MOSELLE);

    await expect(
      t.mutation(api.industry.order, { ...seat, chain: 'arsenal', quantity: Number.NaN }),
    ).rejects.toThrow(/EMPTY_ORDER/);

    vi.advanceTimersByTime(5 * 3_600_000);
    const view = await t.query(api.view.playerView, seat);
    expect(chainOf(view, 'arsenal')).toMatchObject({ order: null });
    expect(view.me.resources.steel.stock).toBe(KIT.steel);
    expect(view.me.resources.ammunition.stock).toBe(KIT.ammunition);
  });
});

/**
 * The one door every price goes through fails closed: a stock that is not a number is not a
 * stock that covers a cost. Whatever way it got there, it must never buy.
 */
describe('a stock that is not a number buys nothing', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('refuses a construction that a NaN steel stock would have let through', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await promoteHq(t, seat, 2);
    await fill(t, seat, 'steel', Number.NaN);

    await expect(
      t.mutation(api.constructions.start, {
        ...seat,
        building: 'barracks',
        regionId: MARNE,
        point: pointIn(MARNE),
      }),
    ).rejects.toThrow(/INSUFFICIENT_RESOURCE/);
  });
});

/**
 * The map that turns a shortfall into a sentence — "jamais : aucune mine de charbon". It has
 * to name the building the two production tables actually give, or the advice sends the player
 * to raise something that yields nothing.
 */
describe('what produces what', () => {
  it('names, for each resource, the building the tables say makes it', () => {
    for (const [resource, building] of Object.entries(PRODUCER_OF) as ReadonlyArray<
      [ResourceKey, BuildingKey]
    >) {
      const deposit = DEPOSITS.find((key) => YIELD_OF[key] === resource);
      if (deposit !== undefined) {
        expect(EXPLOITED_DEPOSITS[building]).toContain(deposit);
      } else {
        expect(FACTORY_LINES.ammunition.output).toBe(resource);
      }
    }
  });
});

describe('legacy depot compatibility', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  async function legacy(
    t: ReturnType<typeof boot>,
    seat: Seat,
    level = 1,
    finishesAt: number | null = null,
  ) {
    return t.run(async (ctx) => {
      const player = await seatIn(ctx, seat);
      const id = await ctx.db.insert('constructions', {
        playerId: player._id,
        building: 'depot',
        regionId: JURA,
        point: pointIn(JURA),
        level,
        rank: 1,
        finishesAt,
      });
      return { id, playerId: player._id };
    });
  }

  it('rejects direct new depot placement without spending or queueing', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    const before = await t.query(api.view.playerView, seat);
    await expect(
      t.mutation(api.constructions.start, {
        ...seat,
        building: 'depot',
        regionId: JURA,
        point: pointIn(JURA),
      }),
    ).rejects.toThrow('UNKNOWN_BUILDING');
    const after = await t.query(api.view.playerView, seat);
    expect(after.me.resources).toEqual(before.me.resources);
    expect(after.me.construction).toBeNull();
  });

  it('adds legacy and current levels for all eight caps without clipping existing stocks', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'warehouse', MOSELLE, 2);
    await raise(t, seat, 'depot', JURA, 3);
    for (const key of RESOURCES) await fill(t, seat, key, 5000);
    const view = await t.query(api.view.playerView, seat);
    for (const key of RESOURCES) {
      expect(view.me.resources[key]).toMatchObject({ cap: 3400, stock: 5000 });
    }
    expect(view.me.buildings.find((b) => b.regionId === JURA)).toMatchObject({
      key: 'warehouse',
      level: 3,
    });
    expect(view.me.regions.find((r) => r.id === JURA)?.buildings).toEqual([
      { key: 'warehouse', level: 3 },
    ]);
  });

  it('raises a standing depot through warehouse while preserving identity, anchor and tariff', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await promoteHq(t, seat, 3);
    await fill(t, seat, 'coal', 100);
    await raise(t, seat, 'depot', JURA);
    const before = await t.run(async (ctx) => {
      const b = (await ctx.db.query('buildings').collect()).find((b) => b.key === 'depot')!;
      await ctx.db.patch(b._id, { outpostId: null });
      return (await ctx.db.get(b._id))!;
    });
    const view = await t.query(api.view.playerView, seat);
    expect(view.me.buildings.find((b) => b.id === before._id)).toMatchObject({
      key: 'warehouse',
      nextLevelCost: { steel: 60, coal: 23 },
      // 15 minutes on the scale, at 0.8² under the level-3 headquarters (ADR 0031).
      nextLevelMinutes: 10,
    });
    const started = await t.mutation(api.constructions.start, {
      ...seat,
      building: 'warehouse',
      regionId: JURA,
      point: pointIn(JURA),
    });
    expect(started).toMatchObject({ level: 2, cost: { steel: 60, coal: 23 } });
    vi.advanceTimersByTime(15 * 60_000);
    await t.finishInProgressScheduledFunctions();
    const after = await t.run((ctx) => ctx.db.get(before._id));
    expect(after).toEqual({ ...before, level: 2 });
  });

  it('starts and finishes a queued depot using its paid duration and preserves its industry value', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'warehouse',
      regionId: MOSELLE,
      point: pointIn(MOSELLE),
    });
    const { id, playerId } = await legacy(t, seat);
    const queued = await t.query(api.view.playerView, seat);
    expect(queued.me.constructionQueue[0]).toMatchObject({ key: 'warehouse' });
    vi.advanceTimersByTime(buildMinutes('warehouse', 1) * 60_000);
    await t.finishInProgressScheduledFunctions();
    const running = await t.run((ctx) => ctx.db.get(id));
    expect(running?.finishesAt).toBe(Date.now() + buildMinutes('depot', 1) * 60_000);
    vi.advanceTimersByTime(buildMinutes('depot', 1) * 60_000);
    await t.finishInProgressScheduledFunctions();
    const view = await t.query(api.view.playerView, seat);
    const building = view.me.buildings.find((b) => b.regionId === JURA)!;
    expect(building).toMatchObject({
      key: 'warehouse',
      level: 1,
      nextLevelCost: { steel: 60, coal: 23 },
      nextLevelMinutes: 15,
    });
    expect(await t.run((ctx) => ctx.db.get(building.id as Id<'buildings'>))).toMatchObject({
      key: 'warehouse',
      regionId: JURA,
      level: 1,
      outpostId: null,
    });
    /** L'édition n'est plus écrite par `publish` mais par le travail qu'il lance (13/09) : le
     *  rendez-vous et l'édition sont deux mutations, pour qu'une édition qui déborde n'emporte
     *  plus la chaîne avec elle. */
    await t.mutation(internal.press.publish, { playerId });
    await vi.advanceTimersByTimeAsync(1);
    await t.finishInProgressScheduledFunctions();
    const edition = await t.run(async (ctx) =>
      (await ctx.db.query('editions').collect()).find((e) => e.playerId === playerId),
    );
    // Headquarters (60), warehouse (30), legacy depot (40).
    expect(edition?.industry).toBe(130);
    await promoteHq(t, seat, 2);
    await fill(t, seat, 'coal', 100);
    const raised = await t.mutation(api.constructions.start, {
      ...seat,
      building: 'warehouse',
      regionId: JURA,
      point: pointIn(JURA),
    });
    expect(raised).toMatchObject({ level: 2, cost: { steel: 60, coal: 23 } });
    vi.advanceTimersByTime(buildMinutes('depot', 2) * 60_000);
    await t.finishInProgressScheduledFunctions();
    expect(await t.run((ctx) => ctx.db.get(building.id as Id<'buildings'>))).toMatchObject({
      key: 'warehouse',
      regionId: JURA,
      level: 2,
      outpostId: null,
    });
  });

  it('finishes an already running legacy raise without duplicating or moving the building', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await raise(t, seat, 'depot', JURA);
    const before = await t.run(async (ctx) =>
      (await ctx.db.query('buildings').collect()).find((b) => b.key === 'depot')!,
    );
    const { id } = await legacy(t, seat, 2, Date.now());
    await t.mutation(internal.constructions.finish, { constructionId: id });
    await t.mutation(internal.constructions.finish, { constructionId: id });
    expect(await t.run((ctx) => ctx.db.get(before._id))).toEqual({ ...before, level: 2 });
    const view = await t.query(api.view.playerView, seat);
    expect(view.me.buildings.filter((b) => b.regionId === JURA)).toHaveLength(1);
  });

  it('refunds a legacy entry at its own price when its ground is lost before it starts', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'warehouse',
      regionId: MOSELLE,
      point: pointIn(MOSELLE),
    });
    const { id } = await legacy(t, seat);
    await raise(t, seat, 'farm', JURA);
    await fill(t, seat, 'steel', 2000);
    await fill(t, seat, 'coal', 2000);
    vi.advanceTimersByTime(25 * 60_000);
    await t.finishInProgressScheduledFunctions();
    expect(await t.run((ctx) => ctx.db.get(id))).toBeNull();
    const view = await t.query(api.view.playerView, seat);
    expect(view.me.resources.steel.stock).toBe(2040);
    expect(view.me.resources.coal.stock).toBe(2015);
    expect(view.me.buildings.filter((b) => b.regionId === JURA).map((b) => b.key)).toEqual([
      'farm',
    ]);
  });

  it('refunds the exact legacy bill above capacity and refuses cancelling a running entry', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await fill(t, seat, 'steel', 2000);
    await fill(t, seat, 'coal', 2000);
    const { id } = await legacy(t, seat, 2);
    expect(await t.mutation(api.constructions.cancel, { ...seat, constructionId: id })).toEqual({
      refunded: { steel: 60, coal: 23 },
    });
    const view = await t.query(api.view.playerView, seat);
    expect(view.me.resources.steel.stock).toBe(2060);
    expect(view.me.resources.coal.stock).toBe(2023);
    const running = await legacy(t, seat, 1, Date.now() + 60_000);
    await expect(
      t.mutation(api.constructions.cancel, { ...seat, constructionId: running.id }),
    ).rejects.toThrow('CONSTRUCTION_ALREADY_STARTED');
  });
});

/**
 * **Un avant-poste se monte, comme un bâtiment** (précision du 15/09 de l'ADR 0020 §10). Le
 * niveau existait au schéma depuis toujours et rien ne l'écrivait : la fiche d'un point plein
 * disait « améliorez-le » sans qu'aucun geste ne le permette.
 *
 * Ce qui est sous test ici est la **file** — le débit, le tour, le refus, le remboursement. Ce
 * que le niveau change une fois acquis (la couleur, la portée, le relevé) est mesuré là où ces
 * choses vivent (`production.test.ts`).
 */
describe('raising an outpost', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 8, 15, 12));
  });
  afterEach(() => vi.useRealTimers());

  const PRAHOVA = 'ROU-310';
  const PRAHOVA_POINT = regionFacts(PRAHOVA)!.point;

  /** Planté à la main : ce qui est sous test est l'élévation, jamais la marche qui fonde. */
  const plant = async (t: ReturnType<typeof boot>, seat: Seat, level = 1) =>
    t.run(async (ctx) => {
      const player = await seatIn(ctx, seat);
      return ctx.db.insert('outposts', {
        seasonId: player.seasonId,
        playerId: player._id,
        point: { lon: PRAHOVA_POINT[0], lat: PRAHOVA_POINT[1] },
        hostCountry: 'ROU',
        regionId: PRAHOVA,
        level,
        foundedAt: Date.now(),
        disabledUntil: null,
        immuneUntil: null,
      });
    });

  const levelOf = async (t: ReturnType<typeof boot>, outpostId: Id<'outposts'>) =>
    (await t.run(async (ctx) => ctx.db.get(outpostId)))!.level;

  const steelOf = async (t: ReturnType<typeof boot>, seat: Seat) =>
    (await t.query(api.view.playerView, seat)).me.resources.steel.stock;

  /** #672 : l'élévation au niveau 2 coûte 98 acier (65 × 1,5) et dure 33 minutes (22 × 1,5) au QG
   *  de départ, écrits en dur pour que le barème ne se lise pas lui-même. */
  it('raises an outpost to level 2 for 98 steel and 33 minutes', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await fill(t, seat, 'steel', 1000);
    await fill(t, seat, 'coal', 1000);
    await fill(t, seat, 'food', 1000);
    const outpostId = await plant(t, seat);
    const opening = await steelOf(t, seat);

    await t.mutation(api.constructions.raiseOutpost, { ...seat, outpostId, specialty: 'store' });
    expect(await steelOf(t, seat)).toBe(opening - 98);
    const { me } = await t.query(api.view.playerView, seat);
    expect(me.construction).toMatchObject({ key: 'outpost', minutes: 33 });
  });

  /** Cas 1 et 2 : l'ordre entre dans la file, il est débité, et à son terme le point porte un
   *  niveau, un emplacement et le rayon de plus. */
  it('bills the raise at the enqueue and hands the level, the placement and the reach', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await fill(t, seat, 'steel', 1000);
    await fill(t, seat, 'coal', 1000);
    const outpostId = await plant(t, seat);
    const opening = await steelOf(t, seat);

    await t.mutation(api.constructions.raiseOutpost, { ...seat, outpostId, specialty: 'store' });
    expect(await steelOf(t, seat)).toBe(opening - (buildCost('outpost', 2).steel ?? 0));

    const queued = await t.query(api.view.playerView, seat);
    expect(queued.me.construction).toMatchObject({ key: 'outpost', outpostId });
    expect(await levelOf(t, outpostId)).toBe(1);

    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const done = await t.query(api.view.playerView, seat);
    expect(await levelOf(t, outpostId)).toBe(2);
    expect(done.me.construction).toBeNull();
    expect(done.me.outposts[0]).toMatchObject({ id: outpostId, level: 2 });
  });

  /** **Une élévation n'est pas un bâtiment** : elle ne prend pas la région de son point, donc
   *  elle n'y interdit rien — ni un chantier, ni un emplacement. */
  it('claims no ground: a construction on the point’s own region still goes through', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await fill(t, seat, 'steel', 1000);
    await fill(t, seat, 'coal', 1000);
    const outpostId = await plant(t, seat);

    await t.mutation(api.constructions.raiseOutpost, { ...seat, outpostId, specialty: 'store' });
    await expect(
      t.mutation(api.constructions.start, {
        ...seat,
        building: 'oilWell',
        regionId: PRAHOVA,
        point: pointIn(PRAHOVA),
      }),
    ).resolves.toBeDefined();
  });

  /** Cas 3 : au dernier niveau il n'y a plus rien à offrir, et le refus nomme son plafond. */
  it('refuses the raise at the last level', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await fill(t, seat, 'steel', 1000);
    await fill(t, seat, 'coal', 1000);
    const outpostId = await plant(t, seat, OUTPOST_MAX_LEVEL);

    await expect(
      t.mutation(api.constructions.raiseOutpost, { ...seat, outpostId, specialty: 'store' }),
    ).rejects.toThrow('MAX_LEVEL_REACHED');
  });

  /** Cas 4 : **on ne rénove pas sous le feu**, et une file déjà lancée **attend** — elle n'est
   *  ni annulée ni remboursée : le point revient, et le chantier est payé. */
  it('refuses a raise on a disabled point, and makes a queued one wait for it', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await fill(t, seat, 'steel', 1000);
    await fill(t, seat, 'coal', 1000);
    const outpostId = await plant(t, seat);
    const disabledUntil = Date.now() + 4 * 3_600_000;

    await t.run(async (ctx) => ctx.db.patch(outpostId, { disabledUntil }));
    await expect(
      t.mutation(api.constructions.raiseOutpost, { ...seat, outpostId, specialty: 'store' }),
    ).rejects.toThrow('OUTPOST_DISABLED');

    // Remise en service, mise en file, puis désactivation d'un point dont le chantier est en
    // tête et pas encore parti : ce que la file fait alors est attendre.
    await t.run(async (ctx) => ctx.db.patch(outpostId, { disabledUntil: null }));
    await t.mutation(api.constructions.raiseOutpost, { ...seat, outpostId, specialty: 'store' });
    await t.run(async (ctx) => {
      const head = (await ctx.db.query('constructions').collect())[0]!;
      await ctx.db.patch(head._id, { finishesAt: null });
      await ctx.db.patch(outpostId, { disabledUntil });
    });
    await t
      .mutation(api.constructions.raiseOutpost, { ...seat, outpostId, specialty: 'store' })
      .catch(() => null);
    await t.run(async (ctx) => {
      const player = await seatIn(ctx, seat);
      await ctx.runMutation(internal.constructions.resume, { playerId: player._id });
    });

    const waiting = await t.run(async (ctx) => ctx.db.query('constructions').collect());
    expect(waiting).toHaveLength(1);
    expect(waiting[0]!.finishesAt).toBeNull();
    expect(await levelOf(t, outpostId)).toBe(1);
  });

  /** Cas 5 : rien n'a commencé, donc tout se rend — et le niveau n'a pas bougé. */
  it('refunds a cancelled raise whole and leaves the level alone', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await fill(t, seat, 'steel', 1000);
    await fill(t, seat, 'coal', 1000);
    const outpostId = await plant(t, seat);
    // Un chantier de bâtiment prend la tête : derrière lui, l'élévation n'a pas commencé.
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'warehouse',
      regionId: JURA,
      point: pointIn(JURA),
    });
    const opening = await steelOf(t, seat);
    await t.mutation(api.constructions.raiseOutpost, { ...seat, outpostId, specialty: 'store' });

    const queued = await t.query(api.view.playerView, seat);
    const entry = queued.me.constructionQueue[0]!;
    expect(entry).toMatchObject({ key: 'outpost', outpostId });

    await t.mutation(api.constructions.cancel, { ...seat, constructionId: entry.id });
    expect(await steelOf(t, seat)).toBe(opening);
    expect(await levelOf(t, outpostId)).toBe(1);
  });

  /** Cas 6 : une seconde élévation attendrait un niveau que la première n'a pas atteint, donc
   *  tarifé faux — une seule à la fois, par point. */
  it('refuses a second raise of the same point while the first is queued', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await fill(t, seat, 'steel', 1000);
    await fill(t, seat, 'coal', 1000);
    const outpostId = await plant(t, seat);

    await t.mutation(api.constructions.raiseOutpost, { ...seat, outpostId, specialty: 'store' });
    await expect(
      t.mutation(api.constructions.raiseOutpost, { ...seat, outpostId, specialty: 'store' }),
    ).rejects.toThrow('OUTPOST_WORK_QUEUED');
  });

  /** La dépêche du propriétaire, et de lui seul : un point qui grandit se relève, il ne
   *  s'annonce pas (ADR 0005). */
  it('files the dispatch with the region and the level, and nothing at the neighbour', async () => {
    const t = boot();
    const seat = await launchedSeason(t);
    await fill(t, seat, 'steel', 1000);
    await fill(t, seat, 'coal', 1000);
    const outpostId = await plant(t, seat);

    await t.mutation(api.constructions.raiseOutpost, { ...seat, outpostId, specialty: 'store' });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const filed = await t.run(async (ctx) => ctx.db.query('notices').collect());
    const raised = filed.filter((notice) => notice.kind === 'outpostRaised');
    expect(raised).toHaveLength(1);
    expect(raised[0]).toMatchObject({ regionId: PRAHOVA, level: 2, hostCountry: 'ROU' });
  });

  /** Le rayon suit le niveau : c'est la table qui le dit, et rien ici ne la recopie. */
  it('opens the next radius, straight out of the level table', async () => {
    expect(outpostReachKm(2)).toBeGreaterThan(outpostReachKm(1));
  });
});

/**
 * **Au niveau 2, un avant-poste choisit son métier** (ADR 0037 §3, §7, §11) : l'élévation au
 * niveau 2 porte le choix, un point d'avant la refonte choisit une fois sans chantier ni acier, et
 * un point spécialisé change par un chantier de la file du QG, pendant lequel il agit en
 * généraliste.
 */
describe('choosing an outpost’s specialty', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 8, 15, 12));
  });
  afterEach(() => vi.useRealTimers());

  const PRAHOVA = 'ROU-310';
  const PRAHOVA_POINT = regionFacts(PRAHOVA)!.point;

  const plant = async (
    t: ReturnType<typeof boot>,
    seat: Seat,
    level: number,
    specialty?: 'general' | 'store' | 'lookout' | 'fort',
  ) =>
    t.run(async (ctx) => {
      const player = await seatIn(ctx, seat);
      return ctx.db.insert('outposts', {
        seasonId: player.seasonId,
        playerId: player._id,
        point: { lon: PRAHOVA_POINT[0], lat: PRAHOVA_POINT[1] },
        hostCountry: 'ROU',
        regionId: PRAHOVA,
        level,
        ...(specialty === undefined ? {} : { specialty }),
        foundedAt: Date.now(),
        disabledUntil: null,
        immuneUntil: null,
      });
    });

  const outpostOf = async (t: ReturnType<typeof boot>, outpostId: Id<'outposts'>) =>
    (await t.run(async (ctx) => ctx.db.get(outpostId)))!;

  const steelOf = async (t: ReturnType<typeof boot>, seat: Seat) =>
    (await t.query(api.view.playerView, seat)).me.resources.steel.stock;

  const stocked = async (t: ReturnType<typeof boot>) => {
    const seat = await launchedSeason(t);
    await fill(t, seat, 'steel', 1000);
    await fill(t, seat, 'coal', 1000);
    await fill(t, seat, 'food', 1000);
    return seat;
  };

  it('asks the raise to level 2 for its specialty, and writes it at the end', async () => {
    const t = boot();
    const seat = await stocked(t);
    const outpostId = await plant(t, seat, 1);

    await expect(
      t.mutation(api.constructions.raiseOutpost, { ...seat, outpostId }),
    ).rejects.toThrow('SPECIALTY_REQUIRED');
    await t.mutation(api.constructions.raiseOutpost, { ...seat, outpostId, specialty: 'store' });
    expect((await outpostOf(t, outpostId)).specialty).toBeUndefined();
    /** Le métier choisi se lit dès la mise en file, pas seulement à la fin du chantier. */
    expect((await t.query(api.view.playerView, seat)).me.construction).toMatchObject({
      outpostId,
      specialty: 'store',
      respecialize: false,
    });

    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await outpostOf(t, outpostId)).toMatchObject({ level: 2, specialty: 'store' });
    const raised = (await t.run(async (ctx) => ctx.db.query('notices').collect())).find(
      (notice) => notice.kind === 'outpostRaised',
    );
    expect(raised).toMatchObject({ level: 2, specialty: 'store' });
  });

  /** Décision 3 du 01/11 : un point ancien de niveau 2 sans métier monte sans choisir. */
  it('raises an old level-2 generalist to level 3 without a choice', async () => {
    const t = boot();
    const seat = await stocked(t);
    const outpostId = await plant(t, seat, 2);

    await t.mutation(api.constructions.raiseOutpost, { ...seat, outpostId, specialty: 'fort' });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const raised = await outpostOf(t, outpostId);
    expect(raised.level).toBe(3);
    expect(raised.specialty ?? 'general').toBe('general');
  });

  it('lets an old level-2 generalist choose once, without works or steel', async () => {
    const t = boot();
    const seat = await stocked(t);
    const outpostId = await plant(t, seat, 2);
    const opening = await steelOf(t, seat);

    await t.mutation(api.constructions.respecializeOutpost, {
      ...seat,
      outpostId,
      specialty: 'lookout',
    });
    expect((await outpostOf(t, outpostId)).specialty).toBe('lookout');
    expect(await steelOf(t, seat)).toBe(opening);
    expect((await t.query(api.view.playerView, seat)).me.construction).toBeNull();
  });

  it('changes a specialty by a works of the queue, acting as a generalist from its start', async () => {
    const t = boot();
    const seat = await stocked(t);
    const outpostId = await plant(t, seat, 2, 'store');
    const opening = await steelOf(t, seat);
    expect((await t.query(api.view.playerView, seat)).me.outposts[0]!.depotCapacity).toBe(1600);

    await t.mutation(api.constructions.respecializeOutpost, {
      ...seat,
      outpostId,
      specialty: 'fort',
    });
    expect(await steelOf(t, seat)).toBe(opening - 49);
    const running = await t.query(api.view.playerView, seat);
    expect(running.me.construction).toMatchObject({
      outpostId,
      specialty: 'fort',
      respecialize: true,
    });
    expect(running.me.construction!.minutes).toBe(worksMinutes('outpost', 2, HQ_LEVEL_AT_LAUNCH));
    expect(running.me.outposts[0]).toMatchObject({
      specialty: 'store',
      changingTo: 'fort',
      depotCapacity: 800,
      level: 2,
    });

    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const done = await outpostOf(t, outpostId);
    expect(done).toMatchObject({ level: 2, specialty: 'fort' });
    expect(done.changingTo).toBeUndefined();
    const notices = await t.run(async (ctx) => ctx.db.query('notices').collect());
    expect(notices.find((notice) => notice.kind === 'outpostRespecialized')).toMatchObject({
      specialty: 'fort',
    });
  });

  it('refuses a choice at level 1, the same specialty, a disabled point and a second works', async () => {
    const t = boot();
    const seat = await stocked(t);
    const young = await plant(t, seat, 1);
    const store = await plant(t, seat, 2, 'store');
    const choose = (outpostId: Id<'outposts'>, specialty: 'store' | 'fort') =>
      t.mutation(api.constructions.respecializeOutpost, { ...seat, outpostId, specialty });

    await expect(choose(young, 'store')).rejects.toThrow('SPECIALTY_AT_LEVEL_TWO');
    await expect(choose(store, 'store')).rejects.toThrow('SPECIALTY_HELD');
    await t.run(async (ctx) => ctx.db.patch(store, { disabledUntil: Date.now() + 3_600_000 }));
    await expect(choose(store, 'fort')).rejects.toThrow('OUTPOST_DISABLED');
    await t.run(async (ctx) => ctx.db.patch(store, { disabledUntil: null }));
    await choose(store, 'fort');
    await expect(choose(store, 'fort')).rejects.toThrow('OUTPOST_WORK_QUEUED');
    await expect(
      t.mutation(api.constructions.raiseOutpost, { ...seat, outpostId: store }),
    ).rejects.toThrow('OUTPOST_WORK_QUEUED');
  });

  /** Ce qui n'a pas commencé revient entier, à la facture du changement et non d'une élévation. */
  it('refunds a cancelled change at its own bill, and leaves the specialty alone', async () => {
    const t = boot();
    const seat = await stocked(t);
    const outpostId = await plant(t, seat, 2, 'lookout');
    await t.mutation(api.constructions.start, {
      ...seat,
      building: 'warehouse',
      regionId: JURA,
      point: pointIn(JURA),
    });
    const opening = await steelOf(t, seat);
    await t.mutation(api.constructions.respecializeOutpost, {
      ...seat,
      outpostId,
      specialty: 'store',
    });
    const entry = (await t.query(api.view.playerView, seat)).me.constructionQueue[0]!;
    expect(entry).toMatchObject({ outpostId, specialty: 'store', respecialize: true });
    expect((await outpostOf(t, outpostId)).changingTo).toBeUndefined();

    await t.mutation(api.constructions.cancel, { ...seat, constructionId: entry.id });
    expect(await steelOf(t, seat)).toBe(opening);
    expect((await outpostOf(t, outpostId)).specialty).toBe('lookout');
  });

  /** Décision 2 du 01/11 : capturé, le point garde son métier ; le changement en cours est
   *  annulé et l'ancien métier reste. */
  it('cancels a running change when the point is taken, and keeps the old specialty', async () => {
    const t = boot();
    const seat = await stocked(t);
    const outpostId = await plant(t, seat, 2, 'lookout');
    await t.mutation(api.constructions.respecializeOutpost, {
      ...seat,
      outpostId,
      specialty: 'fort',
    });
    expect((await outpostOf(t, outpostId)).changingTo).toBe('fort');

    await t.run(async (ctx) => {
      const player = await seatIn(ctx, seat);
      await cancelRaisesOf(ctx, player._id, (await ctx.db.get(outpostId))!, Date.now());
    });
    const kept = await outpostOf(t, outpostId);
    expect(kept.specialty).toBe('lookout');
    expect(kept.changingTo).toBeUndefined();
  });
});
