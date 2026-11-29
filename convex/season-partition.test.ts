import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { api } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import type { LonLat } from '../src/domain/geo';
import { landCostOf } from '../src/domain/movement-orders';
import { DETECTION_RANGE_KM, nominalStrength, routeMinutes } from './constants';
import { ARCHIVE_TABLES, DIAGNOSTIC_TABLES, GAME_TABLES, IDENTITY_TABLES } from './dev';
import { regionFacts, pointOfRegion } from './regions';
import { routeBetween } from './routes';
import schema from './schema';
import { modules } from './test.setup';
import { attacking, foundSeat, joinSeat, raiding, seatIn } from './seats.fixture';
import type { Seat } from './seats.fixture';

/**
 * **Two seasons stand at the same time, and neither may read the other.** Since the multi-game
 * lobby the production database carries several boards at once, and the skirmish will be played
 * while test games are still lying around. A sweep of `troops` or `movements` without a season
 * filter is not a balance problem, it is contamination between games: a column of one caught by
 * a garrison of another, a defence counting somebody else's soldiers, a relay from elsewhere
 * carrying a march here.
 *
 * The two guards below are the same rule read twice — once on the board, once on the source.
 */

const boot = () => convexTest({ schema, modules, transactionLimits: true });

const MARNE = 'FRA-5323'; // where the column leaves from
const PRAHOVA = 'ROU-310'; // Romanian oil, 1 800 km east — nobody's home country
const MIDDAY = new Date(2026, 7, 17, 12, 0, 0);

const pointOf = (regionId: string): LonLat => regionFacts(regionId)!.point;
const asPoint = (point: LonLat) => ({ lon: point[0], lat: point[1] });

/** A whole season of its own, launched, with its two seats named — so that a test can hold two
 *  of them at once and tell every row apart by the season it was written in. */
async function launchedSeason(t: ReturnType<typeof boot>, host: string, visitor: string) {
  const { seat, code } = await foundSeat(t, host, 0.5);
  const guest = await joinSeat(t, code, visitor);
  await t.mutation(api.players.reserveNation, { ...seat, nation: 'france' });
  await t.mutation(api.players.declareReady, { ...seat, ready: true });
  await t.mutation(api.players.reserveNation, { ...guest, nation: 'ussr' });
  await t.mutation(api.players.declareReady, { ...guest, ready: true });
  await t.mutation(api.seasons.launch, seat);
  return { seat, guest };
}

async function playerOf(t: ReturnType<typeof boot>, seat: Seat) {
  return t.run(async (ctx) => {
    const player = await seatIn(ctx, seat);
    return player;
  });
}

/** The endowment taken back, so every soldier in the case was put there by the case. */
async function disbandTheGift(t: ReturnType<typeof boot>, ...seats: ReadonlyArray<Seat>) {
  for (const seat of seats) {
    const { _id: playerId } = await playerOf(t, seat);
    await t.run(async (ctx) => {
      const held = await ctx.db
        .query('troops')
        .withIndex('byPlayer', (q) => q.eq('playerId', playerId))
        .collect();
      for (const troop of held) await ctx.db.delete(troop._id);
    });
  }
}

async function raise(t: ReturnType<typeof boot>, seat: Seat, regionId: string) {
  const { _id: playerId, seasonId } = await playerOf(t, seat);
  return t.run(async (ctx) =>
    ctx.db.insert('buildings', {
      seasonId,
      playerId,
      key: 'barracks',
      regionId,
      point: pointOfRegion(regionId),
      level: 1,
    }),
  );
}

async function form(
  t: ReturnType<typeof boot>,
  seat: Seat,
  stationedAt: Doc<'troops'>['stationedAt'],
) {
  const { _id: playerId, seasonId } = await playerOf(t, seat);
  const strength = nominalStrength('infantry', 1);
  return t.run(async (ctx) =>
    ctx.db.insert('troops', {
      seasonId,
      playerId,
      role: 'infantry',
      tier: 1,
      nominalStrength: strength,
      currentStrength: strength,
      stationedAt,
    }),
  );
}

async function plant(t: ReturnType<typeof boot>, seat: Seat, point: LonLat) {
  const { _id: playerId, seasonId } = await playerOf(t, seat);
  return t.run(async (ctx) =>
    ctx.db.insert('outposts', {
      seasonId,
      playerId,
      point: asPoint(point),
      hostCountry: 'ROU',
      level: 1,
      foundedAt: Date.now(),
      disabledUntil: null,
      immuneUntil: null,
    }),
  );
}

describe('a season reads its own board and no other', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(MIDDAY);
  });
  afterEach(() => vi.useRealTimers());

  it('lets nothing from a second season meet, watch or carry a column of the first', async () => {
    const t = boot();
    const here = await launchedSeason(t, 'Pierre', 'Léa');
    const elsewhere = await launchedSeason(t, 'Camille', 'Nour');
    await disbandTheGift(t, here.seat, here.guest, elsewhere.seat, elsewhere.guest);

    /**
     * **Everything the other season could contaminate this one with**, planted on the very road
     * the column is about to walk and in the very region it is walking at: a garrison to answer
     * the arrival, a manned outpost and a camp to catch it on the way, a lookout to file
     * a sighting on it, and two points in liaison to carry it faster than it should go.
     */
    const road = routeBetween(pointOf(MARNE), pointOf(PRAHOVA), 'land', landCostOf(['infantry']))!;
    const halfway = road.points[Math.floor(road.points.length / 2)]!;

    const theirBarracks = await raise(t, elsewhere.guest, PRAHOVA);
    const theirGarrison = await form(t, elsewhere.guest, theirBarracks);
    const theirOutpost = await plant(t, elsewhere.guest, halfway);
    const theirSentries = await form(t, elsewhere.guest, theirOutpost);
    const theirCamp = await form(t, elsewhere.guest, asPoint(halfway));
    await plant(t, elsewhere.guest, halfway);
    await plant(t, elsewhere.seat, halfway);
    await plant(t, elsewhere.seat, halfway);

    const barracks = await raise(t, here.seat, MARNE);
    const troop = await form(t, here.seat, barracks);
    const sent = await attacking(t, {
      ...here.seat,
      origin: { kind: 'building', buildingId: barracks },
      troopIds: [troop],
      target: { kind: 'region', regionId: PRAHOVA },
    });

    /** **A relay of another game does not shorten this road.** The trip is priced at what the
     *  route costs and nothing else — an acceleration would be the quietest of the three leaks,
     *  since nothing on the board would say where the hours went. */
    expect(sent.minutes).toBe(routeMinutes(road.costUnits));

    await t.finishAllScheduledFunctions(vi.runAllTimers);

    const theirs = new Set([
      (await playerOf(t, elsewhere.seat))._id,
      (await playerOf(t, elsewhere.guest))._id,
    ]);
    const engagements = await t.run(async (ctx) => ctx.db.query('engagements').collect());
    const sightings = await t.run(async (ctx) => ctx.db.query('sightings').collect());

    // Not one pass, and not one relevé: the other season never saw a thing.
    expect(engagements).toHaveLength(0);
    expect(sightings.filter((row) => theirs.has(row.playerId))).toHaveLength(0);

    // The column walked, found nobody, and came home whole.
    const back = await t.run(async (ctx) => ctx.db.get(troop));
    expect(back!.currentStrength).toBe(nominalStrength('infantry', 1));
    expect(back!.stationedAt).toBe(barracks);

    // And nothing of theirs was touched — no losses, no point put out of service.
    for (const troopId of [theirGarrison, theirSentries, theirCamp]) {
      const kept = await t.run(async (ctx) => ctx.db.get(troopId));
      expect(kept!.currentStrength).toBe(nominalStrength('infantry', 1));
    }
    expect((await t.run(async (ctx) => ctx.db.get(theirOutpost)))!.disabledUntil).toBeNull();
  });

  /**
   * **An id is not a border.** A seat reads outpost ids off its own engagements, and an account
   * may sit at two tables: naming a point of the other season in an order of this one used to
   * march this season's column at it, fight its garrison and put it out of service. It is
   * answered as an id nobody knows — in the order and in its preview alike, which would
   * otherwise hand back the point's position for free.
   */
  it('refuses an order aimed at an outpost of another season', async () => {
    const t = boot();
    const here = await launchedSeason(t, 'Pierre', 'Léa');
    const elsewhere = await launchedSeason(t, 'Camille', 'Nour');
    await disbandTheGift(t, here.seat, here.guest, elsewhere.seat, elsewhere.guest);

    const theirOutpost = await plant(t, elsewhere.guest, pointOf(PRAHOVA));
    const barracks = await raise(t, here.seat, MARNE);
    const troop = await form(t, here.seat, barracks);
    const order = {
      ...here.seat,
      origin: { kind: 'building' as const, buildingId: barracks },
      troopIds: [troop],
    };

    await expect(
      t.mutation(api.movements.raid, { ...order, outpostId: theirOutpost }),
    ).rejects.toThrow('UNKNOWN_OUTPOST');
    await expect(
      t.mutation(api.movements.attack, {
        ...order,
        target: { kind: 'outpost', outpostId: theirOutpost },
      }),
    ).rejects.toThrow('UNKNOWN_OUTPOST');
    await expect(
      t.query(api.movements.preview, {
        ...order,
        type: 'raid',
        target: { kind: 'outpost', outpostId: theirOutpost },
      }),
    ).rejects.toThrow('UNKNOWN_OUTPOST');

    expect(await t.run(async (ctx) => ctx.db.query('movements').collect())).toHaveLength(0);

    /** The same point, surveyed from its own season, is a target like any other. */
    const theirBarracks = await raise(t, elsewhere.seat, MARNE);
    const theirTroop = await form(t, elsewhere.seat, theirBarracks);
    await raiding(t, {
      ...elsewhere.seat,
      origin: { kind: 'building', buildingId: theirBarracks },
      troopIds: [theirTroop],
      outpostId: theirOutpost,
    });
    expect(await t.run(async (ctx) => ctx.db.query('movements').collect())).toHaveLength(1);
  });

  /**
   * **The camp is sixty kilometres from the road, which is inside a sentry's reach**
   * (the infantry role range) — so the same board, played inside one season, does file the relevé the
   * case above demands not to see. Without this the first guard would pass on a game that never
   * detects anything at all.
   */
  it('still files the relevé when the sentry stands in the same season', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t, 'Pierre', 'Léa');
    await disbandTheGift(t, seat, guest);

    const road = routeBetween(pointOf(MARNE), pointOf(PRAHOVA), 'land', landCostOf(['infantry']))!;
    const halfway = road.points[Math.floor(road.points.length / 2)]!;
    await form(t, guest, asPoint(halfway));

    const barracks = await raise(t, seat, MARNE);
    const troop = await form(t, seat, barracks);
    await attacking(t, {
      ...seat,
      origin: { kind: 'building', buildingId: barracks },
      troopIds: [troop],
      target: { kind: 'region', regionId: PRAHOVA },
    });

    const watcher = (await playerOf(t, guest))._id;
    const sightings = await t.run(async (ctx) =>
      ctx.db
        .query('sightings')
        .withIndex('byPlayer', (q) => q.eq('playerId', watcher))
        .collect(),
    );
    expect(sightings).toHaveLength(1);
    expect(sightings[0]!.detector).toBe('troop');
    expect(DETECTION_RANGE_KM.infantry).toBeGreaterThan(0);
  });
});

/**
 * **The static half of the rule.** The case above proves one board is sealed; nothing in it
 * stops the next mutation from sweeping a table whole again, and the leak would come back
 * silently — it costs nothing and reads as an ordinary query. So the source itself is read: a
 * `.collect()` on a table is legal only behind a `.withIndex()`, which is the one shape that
 * cannot answer outside its own range.
 *
 * `dev.ts` is the whitelist, and it is the only one: wiping the database is precisely the
 * reading that must not be filtered (ADR 0001 — a season is emptied, never migrated). Test files
 * are not scanned; they read what they wrote.
 */
describe('no table is swept whole', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const WHITELIST: ReadonlySet<string> = new Set(['dev.ts']);

  /** Recursive: `movement/` holds the heaviest sweeps of a season, and a flat listing never
   *  saw it. `_generated` is Convex's, not ours. */
  const sources = readdirSync(here, { recursive: true, encoding: 'utf-8' })
    .map((name) => name.replaceAll('\\', '/'))
    .filter((name) => name.endsWith('.ts') && !name.includes('.test.') && !name.endsWith('.d.ts'))
    .filter((name) => !name.startsWith('_generated/'))
    .filter((name) => !WHITELIST.has(name));

  /** A `.query('table')` and the call that closes it — `collect`, but also `take`, `first`,
   *  `unique` and `paginate`, which read a table just as whole when nothing narrows them — with
   *  everything chained between them, stopped at the next `.query(` so two readings in one
   *  expression cannot lend each other an index. */
  const READING =
    /\.query\(\s*'(\w+)'\s*\)((?:(?!\.query\()[\s\S])*?)\.(?:collect|take|first|unique|paginate)\(/g;

  it.each(sources)('%s reads every table through an index', (name) => {
    const source = readFileSync(join(here, name), 'utf-8');
    const unindexed = [...source.matchAll(READING)]
      .filter(([, , chained]) => !chained!.includes('.withIndex('))
      .map(([, table]) => table!);
    expect(unindexed).toEqual([]);
  });

  it('scans the server code rather than an empty list', () => {
    expect(sources).toContain('movements.ts');
    expect(sources.length).toBeGreaterThan(10);
  });

  /** `dev.reset` purges disposable games while durable identity and the archive of the final
   * editions survive. Keeping the three lists exhaustive prevents a new table from silently
   * falling on either side of that boundary. */
  it('classifies every schema table as game, identity or archive state', () => {
    expect(IDENTITY_TABLES).toEqual(['accounts', 'sessions', 'pushSubscriptions', 'authThrottle']);
    expect(ARCHIVE_TABLES).toEqual(['finalEditions', 'finalEditionReaders']);
    const durable = new Set<string>([...IDENTITY_TABLES, ...ARCHIVE_TABLES, ...DIAGNOSTIC_TABLES]);
    expect(GAME_TABLES.filter((table) => durable.has(table))).toEqual([]);
    expect(
      [...GAME_TABLES, ...IDENTITY_TABLES, ...ARCHIVE_TABLES, ...DIAGNOSTIC_TABLES].sort(),
    ).toEqual(Object.keys(schema.tables).sort());
  });
});
