import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import type { UnitRole } from '../src/domain/ids';
import { nominalStrength } from './constants';
import { startLanes } from './troops';
import { push } from '../src/domain/push';
import { heldOver } from './holding';
import { reassessDetection } from './movement/detection';
import { forgetMovements, walkHome } from './movement/arrival';
import { insertMovement, servingOf } from './movement/forces';
import { allRegions, foundationOwedBy, regionFacts, pointOfRegion } from './regions';
import { distanceKm } from '../src/domain/geo';
import schema from './schema';
import { modules } from './test.setup';
import {
  campsAroundAFullPass,
  foundSeat,
  holdPoint,
  joinSeat,
  placeHq,
  plantGuet,
  seatIn,
  surveyRegion,
} from './seats.fixture';
import type { Seat } from './seats.fixture';

const boot = () => convexTest({ schema, modules, transactionLimits: true });
type Bench = ReturnType<typeof boot>;

/** Les colonnes qui desservent un point, lues dans leur table (#640). */
const servedBy = (t: Bench, outpostId: Id<'outposts'>) =>
  t.run(async (ctx) => (await servingOf(ctx, outpostId)).map((row) => row.movementId));
const HOUR = 3_600_000;
const MIDDAY = Date.UTC(2026, 8, 9, 12);
const MARNE = 'FRA-5323';
const PSKOV = 'RUS-2335';
const PRAHOVA = 'ROU-310';
const NO_REST = { startMinutes: 0, endMinutes: 0 };

async function launchedSeason(t: Bench) {
  const { seat, code } = await foundSeat(t, 'Pierre', 0.5);
  const guest = await joinSeat(t, code, 'Léa');
  await t.mutation(api.players.reserveNation, { ...seat, nation: 'france' });
  await t.mutation(api.players.declareReady, { ...seat, ready: true });
  await t.mutation(api.players.reserveNation, { ...guest, nation: 'ussr' });
  await t.mutation(api.players.declareReady, { ...guest, ready: true });
  await t.mutation(api.seasons.launch, seat);
  await placeHq(t, seat);
  await placeHq(t, guest);
  await restWindow(t, guest, NO_REST);
  return { seat, guest };
}

const playerOf = (t: Bench, seat: Seat) => t.run((ctx) => seatIn(ctx, seat));

async function restWindow(t: Bench, seat: Seat, window: Doc<'players'>['restWindow']) {
  const player = await playerOf(t, seat);
  await t.run((ctx) => ctx.db.patch(player._id, { restWindow: window }));
}

async function building(
  t: Bench,
  seat: Seat,
  regionId: string,
  level = 2,
  key: Doc<'buildings'>['key'] = 'barracks',
) {
  const player = await playerOf(t, seat);
  return t.run((ctx) =>
    ctx.db.insert('buildings', {
      seasonId: player.seasonId,
      playerId: player._id,
      key,
      regionId,
      point: pointOfRegion(regionId),
      level,
      outpostId: null,
    }),
  );
}

async function troop(
  t: Bench,
  seat: Seat,
  role: UnitRole,
  stationedAt: Doc<'troops'>['stationedAt'],
) {
  const player = await playerOf(t, seat);
  const strength = nominalStrength(role, 1);
  return t.run((ctx) =>
    ctx.db.insert('troops', {
      seasonId: player.seasonId,
      playerId: player._id,
      role,
      tier: 1,
      nominalStrength: strength,
      currentStrength: strength,
      stationedAt,
    }),
  );
}

async function captureArrival(
  t: Bench,
  seat: Seat,
  target: NonNullable<Doc<'movements'>['capture']>,
  to: { lon: number; lat: number },
  hostCountry: string,
  troopIds: ReadonlyArray<Id<'troops'>>,
) {
  const player = await playerOf(t, seat);
  const movementId = await t.run((ctx) =>
    ctx.db.insert('movements', {
      seasonId: player.seasonId,
      playerId: player._id,
      type: 'attack',
      fromBuildingId: null,
      target:
        target.kind === 'building'
          ? { kind: 'building', buildingId: target.buildingId }
          : target.kind === 'outpost'
            ? { kind: 'outpost', outpostId: target.outpostId }
            : { kind: 'point', point: to },
      from: { lon: to.lon - 1, lat: to.lat },
      to,
      hostCountry,
      points: [{ lon: to.lon - 1, lat: to.lat }, to],
      legs: [{ medium: 'land', distanceUnits: 1 }],
      distanceUnits: 1,
      costUnits: 1,
      troopIds: [...troopIds],
      departedAt: MIDDAY - HOUR,
      arrivesAt: MIDDAY,
      capture: target,
    }),
  );
  await t.mutation(internal.movements.arrive, { movementId });
}

const capturesOf = (t: Bench) => t.run((ctx) => ctx.db.query('captures').collect());

async function noticesOf(t: Bench, seat: Seat, kind: Doc<'notices'>['kind']) {
  const player = await playerOf(t, seat);
  return t.run(async (ctx) =>
    (
      await ctx.db
        .query('notices')
        .withIndex('byPlayer', (q) => q.eq('playerId', player._id))
        .collect()
    ).filter((notice) => notice.kind === kind),
  );
}

async function finish(t: Bench) {
  const [capture] = await capturesOf(t);
  vi.setSystemTime(capture!.completesAt);
  await t.mutation(internal.captures.complete, {
    captureId: capture!._id,
    expectedAt: capture!.completesAt,
  });
}

const reassess = (t: Bench, seasonId: Id<'seasons'>) =>
  t.run((ctx) => reassessDetection(ctx, seasonId));

describe('capturing a building', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(MIDDAY);
  });
  afterEach(() => vi.useRealTimers());

  it('starts when infantry reaches an unguarded site, and warns the defender', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    const barracks = await building(t, guest, PSKOV);
    const infantry = await troop(t, seat, 'infantry', null);

    await captureArrival(
      t,
      seat,
      { kind: 'building', buildingId: barracks },
      pointOfRegion(PSKOV),
      'RUS',
      [infantry],
    );

    expect(await capturesOf(t)).toMatchObject([{ completesAt: MIDDAY + 6 * HOUR, rate: 1 }]);
    expect(await noticesOf(t, guest, 'captureStarted')).toMatchObject([
      { side: 'defender', completesAt: MIDDAY + 6 * HOUR },
    ]);
    expect((await t.run((ctx) => ctx.db.get(infantry)))!.stationedAt).toEqual(pointOfRegion(PSKOV));
  });

  /** **Le Guet relit les pertes de la capture** (#373) : la garnison tuée à l'arrivée se relit. */
  it('re-reads for a Guet the garrison a capture has killed', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    const barracks = await building(t, guest, PSKOV);
    const defender = await troop(t, guest, 'infantry', barracks);
    const attackers = await Promise.all([
      troop(t, seat, 'infantry', null),
      troop(t, seat, 'infantry', null),
      troop(t, seat, 'infantry', null),
    ]);
    const site = pointOfRegion(PSKOV);
    await plantGuet(t, seat, { lon: site.lon - 0.5, lat: site.lat });
    expect((await t.query(api.view.playerView, seat)).camps).toContainEqual(
      expect.objectContaining({ identification: expect.objectContaining({ pierced: true }) }),
    );

    await captureArrival(
      t,
      seat,
      { kind: 'building', buildingId: barracks },
      site,
      'RUS',
      attackers,
    );

    expect(await t.run((ctx) => ctx.db.get(defender))).toBeNull();
    const { before, after } = await campsAroundAFullPass(t, seat);
    expect(before).toEqual(after);
  });

  it('hands the building over a level down, and colours national ground for its capturer', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    const barracks = await building(t, guest, PSKOV);
    const infantry = await troop(t, seat, 'infantry', null);
    await captureArrival(
      t,
      seat,
      { kind: 'building', buildingId: barracks },
      pointOfRegion(PSKOV),
      'RUS',
      [infantry],
    );

    await finish(t);

    const me = await playerOf(t, seat);
    expect(await t.run((ctx) => ctx.db.get(barracks))).toMatchObject({
      playerId: me._id,
      level: 1,
      capturedAt: MIDDAY + 6 * HOUR,
    });
    const holder = await t.run(async (ctx) =>
      (await heldOver(ctx, me.seasonId, [regionFacts(PSKOV)!], MIDDAY + 6 * HOUR)).get(PSKOV),
    );
    expect(holder).toBe(me._id);
    expect(await noticesOf(t, seat, 'captureSucceeded')).toHaveLength(1);
    expect(await noticesOf(t, guest, 'captureSucceeded')).toMatchObject([{ side: 'defender' }]);
  });

  it('is cancelled when the infantry leaves, and the old rendezvous does nothing', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    const barracks = await building(t, guest, PSKOV);
    const infantry = await troop(t, seat, 'infantry', null);
    await captureArrival(
      t,
      seat,
      { kind: 'building', buildingId: barracks },
      pointOfRegion(PSKOV),
      'RUS',
      [infantry],
    );
    await t.run((ctx) => ctx.db.patch(infantry, { stationedAt: pointOfRegion(PRAHOVA) }));
    await reassess(t, seat.seasonId);

    await finish(t);

    const guestPlayer = await playerOf(t, guest);
    expect((await t.run((ctx) => ctx.db.get(barracks)))!.playerId).toBe(guestPlayer._id);
    expect(await noticesOf(t, guest, 'captureCancelled')).toMatchObject([{ reason: 'left' }]);
  });

  it('is not cancelled once due, even if the infantry leaves before the rendezvous runs', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    const barracks = await building(t, guest, PSKOV);
    const infantry = await troop(t, seat, 'infantry', null);
    await captureArrival(
      t,
      seat,
      { kind: 'building', buildingId: barracks },
      pointOfRegion(PSKOV),
      'RUS',
      [infantry],
    );
    const [due] = await capturesOf(t);
    vi.setSystemTime(due!.completesAt + 1000);
    await t.run((ctx) => ctx.db.patch(infantry, { stationedAt: pointOfRegion(PRAHOVA) }));
    await reassess(t, seat.seasonId);
    expect(await capturesOf(t)).toMatchObject([{ completesAt: due!.completesAt }]);
    expect((await capturesOf(t))[0]!.stoppedAt).toBeUndefined();
  });

  it('tells only the capturer when the site goes, and leaves him nothing to relaunch', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    const barracks = await building(t, guest, PSKOV);
    const infantry = await troop(t, seat, 'infantry', null);
    await captureArrival(
      t,
      seat,
      { kind: 'building', buildingId: barracks },
      pointOfRegion(PSKOV),
      'RUS',
      [infantry],
    );
    await t.run((ctx) => ctx.db.delete(barracks));
    await reassess(t, seat.seasonId);

    expect(await capturesOf(t)).toEqual([]);
    expect(await noticesOf(t, seat, 'captureCancelled')).toMatchObject([{ reason: 'gone' }]);
    expect(await noticesOf(t, guest, 'captureCancelled')).toEqual([]);
  });

  it('slows the rest when the infantry loses strength, without starting over', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    const barracks = await building(t, guest, PSKOV);
    const infantry = await troop(t, seat, 'infantry', null);
    await captureArrival(
      t,
      seat,
      { kind: 'building', buildingId: barracks },
      pointOfRegion(PSKOV),
      'RUS',
      [infantry],
    );

    vi.setSystemTime(MIDDAY + 3 * HOUR);
    await t.run(async (ctx) => {
      const troop = (await ctx.db.get(infantry))!;
      await ctx.db.patch(infantry, { currentStrength: troop.nominalStrength / 2 });
    });
    await reassess(t, seat.seasonId);

    expect(await capturesOf(t)).toMatchObject([{ progress: 0.5, completesAt: MIDDAY + 9 * HOUR }]);
  });

  it('stands still through the defender’s rest window', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    await restWindow(t, guest, { startMinutes: 14 * 60, endMinutes: 16 * 60 });
    const barracks = await building(t, guest, PSKOV);
    const infantry = await troop(t, seat, 'infantry', null);

    await captureArrival(
      t,
      seat,
      { kind: 'building', buildingId: barracks },
      pointOfRegion(PSKOV),
      'RUS',
      [infantry],
    );

    expect(await capturesOf(t)).toMatchObject([{ completesAt: MIDDAY + 8 * HOUR }]);
  });

  it('runs in minutes in a blitz', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    await t.run((ctx) => ctx.db.patch(seat.seasonId, { mode: 'blitz' }));
    const barracks = await building(t, guest, PSKOV);
    const infantry = await troop(t, seat, 'infantry', null);

    await captureArrival(
      t,
      seat,
      { kind: 'building', buildingId: barracks },
      pointOfRegion(PSKOV),
      'RUS',
      [infantry],
    );

    expect(await capturesOf(t)).toMatchObject([{ completesAt: MIDDAY + 2.4 * 60_000 }]);
  });
});

describe('a capturer who lays down his arms', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(MIDDAY);
  });
  afterEach(() => vi.useRealTimers());

  it('still takes the site in the long mode: his troops hold and act as before', async () => {
    const t = boot();
    const { seat, code } = await foundSeat(t, 'Pierre', 0.5);
    const guest = await joinSeat(t, code, 'Léa');
    const third = await joinSeat(t, code, 'Marc');
    for (const [who, nation] of [
      [seat, 'france'],
      [guest, 'ussr'],
      [third, 'germany'],
    ] as const) {
      await t.mutation(api.players.reserveNation, { ...who, nation });
      await t.mutation(api.players.declareReady, { ...who, ready: true });
    }
    await t.mutation(api.seasons.launch, seat);
    for (const who of [seat, guest, third]) await placeHq(t, who);
    await restWindow(t, guest, NO_REST);
    const barracks = await building(t, guest, PSKOV);
    const infantry = await troop(t, seat, 'infantry', null);
    await captureArrival(
      t,
      seat,
      { kind: 'building', buildingId: barracks },
      pointOfRegion(PSKOV),
      'RUS',
      [infantry],
    );
    await t.mutation(api.players.surrender, seat);
    await finish(t);
    const me = await playerOf(t, seat);
    expect((await t.run((ctx) => ctx.db.get(barracks)))!.playerId).toBe(me._id);
  });
});

describe('capturing an outpost', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(MIDDAY);
  });
  afterEach(() => vi.useRealTimers());

  it('takes the point, its level and the buildings it anchors', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    const owner = await playerOf(t, guest);
    const point = pointOfRegion(PRAHOVA);
    const outpostId = await t.run((ctx) =>
      ctx.db.insert('outposts', {
        seasonId: owner.seasonId,
        playerId: owner._id,
        point,
        hostCountry: 'ROU',
        regionId: PRAHOVA,
        level: 2,
        foundedAt: MIDDAY - 10 * HOUR,
        disabledUntil: null,
        immuneUntil: null,
      }),
    );
    const anchored = await t.run((ctx) =>
      ctx.db.insert('buildings', {
        seasonId: owner.seasonId,
        playerId: owner._id,
        key: 'mine',
        regionId: PRAHOVA,
        point: pointOfRegion(PRAHOVA),
        level: 1,
        outpostId,
      }),
    );
    const infantry = await troop(t, seat, 'infantry', null);
    await captureArrival(t, seat, { kind: 'outpost', outpostId }, point, 'ROU', [infantry]);

    await finish(t);

    const me = await playerOf(t, seat);
    expect(await t.run((ctx) => ctx.db.get(outpostId))).toMatchObject({
      playerId: me._id,
      level: 2,
    });
    expect((await t.run((ctx) => ctx.db.get(anchored)))!.playerId).toBe(me._id);
    expect((await t.run((ctx) => ctx.db.get(infantry)))!.stationedAt).toBe(outpostId);
  });
});

/** **Dakar** (P11) : un dépôt d'avant-poste pris au teneur brûle, et les deux camps l'apprennent. */
describe('capturing an outpost with a depot', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(MIDDAY);
  });
  afterEach(() => vi.useRealTimers());

  async function takeDepot(withDakar: boolean) {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    const owner = await playerOf(t, guest);
    const point = pointOfRegion(PRAHOVA);
    const outpostId = await t.run((ctx) =>
      ctx.db.insert('outposts', {
        seasonId: owner.seasonId,
        playerId: owner._id,
        point,
        hostCountry: 'ROU',
        regionId: PRAHOVA,
        level: 2,
        foundedAt: MIDDAY - 10 * HOUR,
        disabledUntil: null,
        immuneUntil: null,
        depot: { ammunition: 40, oil: 20, coal: 0 },
      }),
    );
    if (withDakar) await holdPoint(t, seat, 'dakar', guest);
    const infantry = await troop(t, seat, 'infantry', null);
    await captureArrival(t, seat, { kind: 'outpost', outpostId }, point, 'ROU', [infantry]);
    await finish(t);
    return { t, seat, guest, outpostId };
  }

  it('passes to the capturer with the outpost when nobody holds Dakar', async () => {
    const { t, outpostId, guest } = await takeDepot(false);
    expect((await t.run((ctx) => ctx.db.get(outpostId)))!.depot).toEqual({
      ammunition: 40,
      oil: 20,
      coal: 0,
    });
    expect(await noticesOf(t, guest, 'depotBurned')).toEqual([]);
  });

  it('burns while the holder of Dakar loses it, and tells both sides', async () => {
    const { t, seat, guest, outpostId } = await takeDepot(true);
    expect((await t.run((ctx) => ctx.db.get(outpostId)))!.depot).toEqual({
      ammunition: 0,
      oil: 0,
      coal: 0,
    });
    expect(await noticesOf(t, seat, 'depotBurned')).toMatchObject([
      { side: 'capturer', lost: { ammunition: 40, oil: 20, coal: 0 } },
    ]);
    expect(await noticesOf(t, guest, 'depotBurned')).toMatchObject([{ side: 'holder' }]);
  });
});

describe('taking a site back', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(MIDDAY);
  });
  afterEach(() => vi.useRealTimers());

  it('lets the loser see and order the capture of a building lost on its own ground', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    const barracks = await building(t, guest, PSKOV);
    const infantry = await troop(t, seat, 'infantry', null);
    await captureArrival(
      t,
      seat,
      { kind: 'building', buildingId: barracks },
      pointOfRegion(PSKOV),
      'RUS',
      [infantry],
    );
    await finish(t);

    const loser = await playerOf(t, guest);
    const surveyed = await t.run(
      async (ctx) =>
        (
          await ctx.db
            .query('regionSightings')
            .withIndex('byPlayerRegion', (q) => q.eq('playerId', loser._id).eq('regionId', PSKOV))
            .unique()
        )?.installations,
    );
    expect(surveyed).toEqual([
      { buildingId: barracks, key: 'barracks', point: pointOfRegion(PSKOV) },
    ]);

    const home = await building(t, guest, 'RUS-2336', 1);
    const mine = await troop(t, guest, 'infantry', home);
    await expect(
      t.mutation(api.movements.capture, {
        ...guest,
        origin: { kind: 'building', buildingId: home },
        troopIds: [mine],
        target: { kind: 'building', buildingId: barracks },
      }),
    ).resolves.toMatchObject({ movementId: expect.any(String) });
  });
});

describe('a site that changed hands while its column was away', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(MIDDAY);
  });
  afterEach(() => vi.useRealTimers());

  it('does not take its old garrison back in, on the road home or at the door', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    const barracks = await building(t, guest, PSKOV);
    const away = await troop(t, guest, 'infantry', barracks);
    const homing = await troop(t, guest, 'infantry', barracks);
    const capturer = await playerOf(t, seat);
    await t.run((ctx) => ctx.db.patch(barracks, { playerId: capturer._id, capturedAt: MIDDAY }));

    const there = pointOfRegion(PRAHOVA);
    await t.run(async (ctx) => {
      const troop = (await ctx.db.get(away))!;
      await walkHome(ctx, { winners: [troop], beaten: [] }, [there.lon, there.lat], MIDDAY);
    });
    expect((await t.run((ctx) => ctx.db.get(away)))!.stationedAt).toEqual(there);

    const owner = await playerOf(t, guest);
    const to = pointOfRegion(PSKOV);
    const movementId = await t.run((ctx) =>
      ctx.db.insert('movements', {
        seasonId: owner.seasonId,
        playerId: owner._id,
        type: 'return',
        fromBuildingId: barracks,
        target: { kind: 'home' },
        from: there,
        to,
        hostCountry: 'RUS',
        points: [there, to],
        legs: [{ medium: 'land', distanceUnits: 1 }],
        distanceUnits: 1,
        costUnits: 1,
        troopIds: [homing],
        departedAt: MIDDAY - HOUR,
        arrivesAt: MIDDAY,
      }),
    );
    await t.mutation(internal.movements.arrive, { movementId });
    expect((await t.run((ctx) => ctx.db.get(homing)))!.stationedAt).toEqual(to);
  });
});

describe('capturing a foundation still under way', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(MIDDAY);
  });
  afterEach(() => vi.useRealTimers());

  it('lets it fall with the garrison that held it, and captures nothing', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    const owner = await playerOf(t, guest);
    const point = pointOfRegion(PRAHOVA);
    const outpostId = await t.run((ctx) =>
      ctx.db.insert('outposts', {
        seasonId: owner.seasonId,
        playerId: owner._id,
        point,
        hostCountry: 'ROU',
        regionId: PRAHOVA,
        level: 1,
        foundedAt: MIDDAY - HOUR,
        standsAt: MIDDAY + 5 * HOUR,
        disabledUntil: null,
        immuneUntil: null,
      }),
    );
    const guard = await troop(t, guest, 'infantry', outpostId);
    await t.run((ctx) => ctx.db.patch(guard, { currentStrength: 1 }));
    const attackers = [
      await troop(t, seat, 'infantry', null),
      await troop(t, seat, 'infantry', null),
      await troop(t, seat, 'armor', null),
    ];

    await captureArrival(t, seat, { kind: 'outpost', outpostId }, point, 'ROU', attackers);

    expect(await t.run((ctx) => ctx.db.get(outpostId))).toBeNull();
    expect(await capturesOf(t)).toEqual([]);
    expect(await noticesOf(t, guest, 'foundationLost')).toHaveLength(1);
  });
});

describe('the foundation and a captured building', () => {
  it('settles no debt of its capturer', () => {
    const owed = foundationOwedBy({ nation: 'france' }, []);
    const first = owed[0]!;
    expect(
      foundationOwedBy({ nation: 'france' }, [
        { key: first.key, point: pointOfRegion(MARNE), capturedAt: 1 },
      ]),
    ).toEqual(owed);
  });
});

describe('the defender is warned on his device', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(MIDDAY);
  });
  afterEach(() => vi.useRealTimers());

  const pushed = async (t: Bench, seat: Seat) => {
    const player = await playerOf(t, seat);
    return t.run(async (ctx) =>
      (await ctx.db.query('pushQueue').collect())
        .filter((row) => row.accountId === player.accountId)
        .map((row) => row.phrase),
    );
  };

  it('when a capture opens and when the site is lost, in the long mode only', async () => {
    for (const mode of ['mondiale', 'blitz'] as const) {
      const t = boot();
      const { seat, guest } = await launchedSeason(t);
      await t.run((ctx) => ctx.db.patch(seat.seasonId, { mode }));
      await t.mutation(api.notifications.subscribe, {
        token: guest.token,
        endpoint: 'https://fcm.googleapis.com/lea',
        p256dh: 'p256dh',
        auth: 'auth',
        userAgent: 'Mozilla/5.0',
      });
      const barracks = await building(t, guest, PSKOV);
      const infantry = await troop(t, seat, 'infantry', null);
      await captureArrival(
        t,
        seat,
        { kind: 'building', buildingId: barracks },
        pointOfRegion(PSKOV),
        'RUS',
        [infantry],
      );
      await finish(t);
      expect(await pushed(t, guest)).toEqual(
        mode === 'mondiale' ? [push.captureThreat, push.siteLost] : [],
      );
    }
  });
});

describe('every capture wears the site down', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(MIDDAY);
  });
  afterEach(() => vi.useRealTimers());

  it('costs a level to its taker, and another to the owner who takes it back, never under one', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    const barracks = await building(t, guest, PSKOV, 3);
    const levelAfter = async (by: Seat) => {
      const infantry = await troop(t, by, 'infantry', null);
      await captureArrival(
        t,
        by,
        { kind: 'building', buildingId: barracks },
        pointOfRegion(PSKOV),
        'RUS',
        [infantry],
      );
      await finish(t);
      await t.run((ctx) => ctx.db.patch(infantry, { stationedAt: null }));
      return (await t.run((ctx) => ctx.db.get(barracks)))!.level;
    };
    expect(await levelAfter(seat)).toBe(2);
    expect(await levelAfter(guest)).toBe(1);
    expect(await levelAfter(seat)).toBe(1);
  });
});

describe('a disabled outpost', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(MIDDAY);
  });
  afterEach(() => vi.useRealTimers());

  it('is captured all the same, even inside its immunity: immunity guards against a raid only', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    const owner = await playerOf(t, guest);
    const point = pointOfRegion(PRAHOVA);
    const outpostId = await t.run((ctx) =>
      ctx.db.insert('outposts', {
        seasonId: owner.seasonId,
        playerId: owner._id,
        point,
        hostCountry: 'ROU',
        regionId: PRAHOVA,
        level: 1,
        foundedAt: MIDDAY - 10 * HOUR,
        disabledUntil: MIDDAY + 4 * HOUR,
        immuneUntil: MIDDAY + 20 * HOUR,
      }),
    );
    const infantry = await troop(t, seat, 'infantry', null);
    await captureArrival(t, seat, { kind: 'outpost', outpostId }, point, 'ROU', [infantry]);

    await finish(t);

    const me = await playerOf(t, seat);
    expect((await t.run((ctx) => ctx.db.get(outpostId)))!.playerId).toBe(me._id);
  });
});

describe('ordering a capture', () => {
  it('is refused to a column without infantry, and offered on a headquarters', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    const barracks = await building(t, seat, MARNE);
    const armor = await troop(t, seat, 'armor', barracks);
    const target = await building(t, guest, PSKOV);
    await surveyRegion(t, seat, PSKOV);
    const origin = { kind: 'building', buildingId: barracks } as const;

    await expect(
      t.mutation(api.movements.capture, {
        ...seat,
        origin,
        troopIds: [armor],
        target: { kind: 'building', buildingId: target },
      }),
    ).rejects.toThrow('CAPTURE_NEEDS_INFANTRY');

    const hq = await t.run(async (ctx) => {
      const owner = await seatIn(ctx, guest);
      return (
        await ctx.db
          .query('buildings')
          .withIndex('byPlayer', (q) => q.eq('playerId', owner._id))
          .collect()
      ).find((held) => held.key === 'hq')!;
    });
    await surveyRegion(t, seat, hq.regionId);
    const infantry = await troop(t, seat, 'infantry', barracks);
    await t.mutation(api.movements.capture, {
      ...seat,
      origin,
      troopIds: [infantry],
      target: { kind: 'building', buildingId: hq._id },
    });
  });
});

/**
 * **Le QG d'une Mondiale se capture, et sa chute n'élimine pas** (ADR 0048). Le capteur prend le
 * QG, un niveau plus bas, et le stock du vaincu au-dessus du seuil scellé ; le reste — bâtiments,
 * avant-postes, troupes, colonnes, chantiers, sièges — demeure au joueur, qui reste en guerre.
 */
describe('a Mondiale headquarters', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(MIDDAY);
  });
  afterEach(() => vi.useRealTimers());

  async function threeAtTable(t: Bench) {
    const { seat, code } = await foundSeat(t, 'Pierre', 0.5);
    const guest = await joinSeat(t, code, 'Léa');
    const third = await joinSeat(t, code, 'Marc');
    for (const [who, nation] of [
      [seat, 'france'],
      [guest, 'ussr'],
      [third, 'germany'],
    ] as const) {
      await t.mutation(api.players.reserveNation, { ...who, nation });
      await t.mutation(api.players.declareReady, { ...who, ready: true });
    }
    await t.mutation(api.seasons.launch, seat);
    for (const who of [seat, guest, third]) await placeHq(t, who);
    await restWindow(t, guest, NO_REST);
    return { seat, guest, third };
  }

  /** Le QG du vaincu, et sa garnison de départ sortie dans un camp : elle doit lui rester. */
  async function headquartersOf(t: Bench, seat: Seat) {
    const owner = await playerOf(t, seat);
    return t.run(async (ctx) => {
      const hq = (
        await ctx.db
          .query('buildings')
          .withIndex('byPlayer', (q) => q.eq('playerId', owner._id))
          .collect()
      ).find((held) => held.key === 'hq')!;
      for (const troop of await ctx.db
        .query('troops')
        .withIndex('byPlayer', (q) => q.eq('playerId', owner._id))
        .collect()) {
        await ctx.db.patch(troop._id, { stationedAt: { lon: 40, lat: 56 } });
      }
      return hq;
    });
  }

  const take = async (t: Bench, seat: Seat, hq: Doc<'buildings'>) =>
    captureArrival(
      t,
      seat,
      { kind: 'building', buildingId: hq._id },
      pointOfRegion(hq.regionId),
      'RUS',
      [await troop(t, seat, 'infantry', null)],
    );

  const marked = async (t: Bench, seat: Seat, regionId: string) => {
    const id = await building(t, seat, regionId, 2, 'mine');
    await t.run((ctx) => ctx.db.patch(id, { foundationMark: true }));
    return id;
  };
  const markOf = (t: Bench, id: Id<'buildings'>) =>
    t.run(async (ctx) => (await ctx.db.get(id))!.foundationMark === true);

  it('wipes the foundation mark of an exploitation that is captured', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    const mine = await marked(t, guest, PSKOV);
    await take(t, seat, (await t.run((ctx) => ctx.db.get(mine)))!);
    await finish(t);
    expect(await markOf(t, mine)).toBe(false);
  });

  it('wipes the mark of an exploitation anchored to a captured outpost', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    const owner = await playerOf(t, guest);
    const point = pointOfRegion(PRAHOVA);
    const outpostId = await t.run((ctx) =>
      ctx.db.insert('outposts', {
        seasonId: owner.seasonId,
        playerId: owner._id,
        point,
        hostCountry: 'ROU',
        regionId: PRAHOVA,
        level: 2,
        foundedAt: MIDDAY - 10 * HOUR,
        disabledUntil: null,
        immuneUntil: null,
      }),
    );
    const mine = await marked(t, guest, PRAHOVA);
    await t.run((ctx) => ctx.db.patch(mine, { outpostId }));
    const infantry = await troop(t, seat, 'infantry', null);
    await captureArrival(t, seat, { kind: 'outpost', outpostId }, point, 'ROU', [infantry]);
    await finish(t);
    expect(await markOf(t, mine)).toBe(false);
  });

  it('keeps the mark of the exploitations of a nation whose headquarters falls: they stay his', async () => {
    const t = boot();
    const { seat, guest } = await threeAtTable(t);
    const mine = await marked(t, guest, PSKOV);
    await take(t, seat, await headquartersOf(t, guest));
    await finish(t);
    expect(await markOf(t, mine)).toBe(true);
  });

  it('takes the twelve hours the lobby set by default, or twenty-four', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    await take(t, seat, await headquartersOf(t, guest));
    expect((await capturesOf(t))[0]!.completesAt).toBe(MIDDAY + 12 * HOUR);

    const other = boot();
    const pair = await launchedSeason(other);
    const season = (await playerOf(other, pair.seat)).seasonId;
    await other.run((ctx) => ctx.db.patch(season, { hqCaptureHours: 24 }));
    await take(other, pair.seat, await headquartersOf(other, pair.guest));
    expect((await capturesOf(other))[0]!.completesAt).toBe(MIDDAY + 24 * HOUR);
  });

  /** **Sa ronde ne perd pas un bout** (#376) : elle reste à lui, et continue. */
  it('keeps the fallen player’s patrol going, still his', async () => {
    const t = boot();
    const { seat, guest } = await threeAtTable(t);
    const loser = await playerOf(t, guest);
    const rifles = await troop(t, guest, 'infantry', { lon: 30, lat: 57 });
    await t.run(async (ctx) => {
      const post = await ctx.db.insert('outposts', {
        seasonId: loser.seasonId,
        playerId: loser._id,
        point: { lon: 30, lat: 57 },
        hostCountry: 'RUS',
        regionId: PSKOV,
        level: 1,
        foundedAt: MIDDAY - 1,
        disabledUntil: null,
        immuneUntil: null,
      });
      await ctx.db.patch(rifles, { stationedAt: post, patrol: { ends: [post, post], to: post } });
    });

    await take(t, seat, await headquartersOf(t, guest));
    await finish(t);

    const notices = await t.run((ctx) => ctx.db.query('notices').collect());
    expect(notices.find((notice) => notice.kind === 'patrolEnded')).toBeUndefined();
    expect((await t.run((ctx) => ctx.db.get(rifles)))!).toMatchObject({
      playerId: loser._id,
      patrol: expect.anything(),
    });
  });

  /** **Les colonnes du vaincu s'effacent ensemble** (#638) : un point ne garde que celles qui
   *  roulent encore, et les points de la saison ne se lisent pas (lue par colonne, la chute d'un
   *  QG dépassait les 16 Mo). Une colonne effacée ne dessert plus rien : ses lignes se lisent par
   *  mouvement (#640). */
  it('drops the fallen player’s columns from the outposts without reading the season', async () => {
    const t = boot();
    const { seat, guest } = await threeAtTable(t);
    const loser = await playerOf(t, guest);
    const capturer = await playerOf(t, seat);
    const { outpostId, mine, theirs } = await t.run(async (ctx) => {
      const outpostId = await ctx.db.insert('outposts', {
        seasonId: loser.seasonId,
        playerId: capturer._id,
        point: { lon: 30, lat: 57 },
        hostCountry: 'RUS',
        regionId: PSKOV,
        level: 1,
        foundedAt: MIDDAY - HOUR,
        disabledUntil: null,
        immuneUntil: null,
      });
      const column = (playerId: Id<'players'>) =>
        insertMovement(ctx, {
          seasonId: loser.seasonId,
          playerId,
          type: 'march',
          fromBuildingId: null,
          target: { kind: 'point', point: { lon: 31, lat: 57 } },
          from: { lon: 30, lat: 57 },
          to: { lon: 31, lat: 57 },
          hostCountry: 'RUS',
          points: [
            { lon: 30, lat: 57 },
            { lon: 31, lat: 57 },
          ],
          legs: [{ medium: 'land', distanceUnits: 1 }],
          distanceUnits: 1,
          costUnits: 1,
          troopIds: [],
          departedAt: MIDDAY,
          arrivesAt: MIDDAY + 48 * HOUR,
        });
      const mine = [await column(loser._id), await column(loser._id), await column(loser._id)];
      return { outpostId, mine, theirs: await column(capturer._id) };
    });
    expect(await servedBy(t, outpostId)).toHaveLength(4);

    const seasonReads = await t.run(async (ctx) => {
      const query = vi.spyOn(ctx.db, 'query');
      await forgetMovements(ctx, loser.seasonId, mine, MIDDAY);
      return query.mock.calls.filter(([table]) => table === 'outposts').length;
    });

    expect(seasonReads).toBe(0);
    expect(await servedBy(t, outpostId)).toEqual([theirs]);
  });

  it('does not read the outposts of the season when the fallen has no column', async () => {
    const t = boot();
    const { guest } = await threeAtTable(t);
    const loser = await playerOf(t, guest);
    const seasonReads = await t.run(async (ctx) => {
      const query = vi.spyOn(ctx.db, 'query');
      await forgetMovements(ctx, loser.seasonId, [], MIDDAY);
      return query.mock.calls.filter(([table]) => table === 'outposts').length;
    });
    expect(seasonReads).toBe(0);
  });

  /** **Tas : seul le QG passe** (ADR 0041) — l'exploitation du tombé garde sa ligne à son nom. */
  it('leaves the heap of an exploitation of the fallen on his own row', async () => {
    const t = boot();
    const { seat, guest } = await threeAtTable(t);
    const hq = await headquartersOf(t, guest);
    const mine = await building(t, guest, PSKOV, 1, 'mine');
    const loser = await playerOf(t, guest);

    await take(t, seat, hq);
    await finish(t);

    const rows = await t.run((ctx) => ctx.db.query('heaps').collect());
    expect(rows.filter((row) => row.buildingId === mine && row.playerId !== loser._id)).toEqual([]);
    expect((await t.run((ctx) => ctx.db.get(mine)))!.playerId).toBe(loser._id);
  });

  it('takes the HQ and the stock above the seal, and leaves him at war with all the rest', async () => {
    const t = boot();
    const { seat, guest, third } = await threeAtTable(t);
    const hq = await headquartersOf(t, guest);
    const barracks = await building(t, guest, PSKOV);
    const loser = await playerOf(t, guest);
    const winner = await playerOf(t, seat);
    const { outpost, work } = await t.run(async (ctx) => {
      for (const row of await ctx.db
        .query('resources')
        .withIndex('byPlayer', (q) => q.eq('playerId', loser._id))
        .collect()) {
        await ctx.db.patch(row._id, { stock: 1000, updatedAt: MIDDAY });
      }
      for (const row of await ctx.db
        .query('resources')
        .withIndex('byPlayer', (q) => q.eq('playerId', winner._id))
        .collect()) {
        /** Nourri : une capture d'un capteur affamé n'aboutit pas (ADR 0044). */
        await ctx.db.patch(row._id, { stock: row.key === 'food' ? 5000 : 0, updatedAt: MIDDAY });
      }
      const outpost = await ctx.db.insert('outposts', {
        seasonId: loser.seasonId,
        playerId: loser._id,
        point: { lon: 30, lat: 57 },
        hostCountry: 'RUS',
        regionId: PSKOV,
        level: 1,
        foundedAt: MIDDAY - 1,
        disabledUntil: null,
        immuneUntil: null,
      });
      const work = await ctx.db.insert('constructions', {
        playerId: loser._id,
        building: 'farm',
        regionId: 'RUS-2371',
        level: 1,
        rank: 0,
        finishesAt: MIDDAY + 99 * HOUR,
      });
      return { outpost, work };
    });
    // His own siege of a third side's barracks runs on.
    const theirs = await building(t, third, MARNE);
    await captureArrival(
      t,
      guest,
      { kind: 'building', buildingId: theirs },
      pointOfRegion(MARNE),
      'FRA',
      [await troop(t, guest, 'infantry', null)],
    );

    await take(t, seat, hq);
    const fall = (await capturesOf(t)).find(
      (capture) => capture.target.kind === 'building' && capture.target.buildingId === hq._id,
    )!;
    vi.setSystemTime(fall.completesAt);
    await t.mutation(internal.captures.complete, {
      captureId: fall._id,
      expectedAt: fall.completesAt,
    });

    const after = await t.run(async (ctx) => ({
      hq: (await ctx.db.get(hq._id))!,
      barracks: (await ctx.db.get(barracks))!,
      outpost: (await ctx.db.get(outpost))!,
      work: await ctx.db.get(work),
      loser: (await ctx.db.get(loser._id))!,
      irregular: (await ctx.db.query('players').collect()).find((p) => p.irregular === true),
      troops: await ctx.db.query('troops').collect(),
      captures: await ctx.db.query('captures').collect(),
      stocks: await ctx.db.query('resources').collect(),
      season: (await ctx.db.get(loser.seasonId))!,
    }));
    expect(after.hq.playerId).toBe(winner._id);
    expect(after.hq.capturedAt).toBe(fall.completesAt);
    expect(after.hq.level).toBe(Math.max(1, hq.level - 1));
    expect(after.loser.defeated).not.toBe(true);
    expect(after.loser.eliminatedAt).toBeUndefined();
    expect(after.loser.hqFellAt).toBe(fall.completesAt);
    expect(after.irregular).toBeUndefined();
    expect(after.barracks).toMatchObject({ playerId: loser._id });
    expect(after.barracks.capturedAt).toBeUndefined();
    expect(after.outpost.playerId).toBe(loser._id);
    expect(after.work).not.toBeNull();
    expect(after.troops.filter((troop) => troop.playerId === loser._id).length).toBeGreaterThan(0);
    expect(after.captures.filter((capture) => capture.playerId === loser._id)).toHaveLength(1);
    const food = (playerId: Id<'players'>) =>
      after.stocks.find((row) => row.playerId === playerId && row.key === 'food')!.stock;
    expect(food(loser._id)).toBeLessThanOrEqual(400);
    expect(food(winner._id)).toBeGreaterThan(0);
    expect(after.season.status).toBe('launched');
  });

  /** **Les troupes postées au QG passent au sol** (`groundGarrison`) : à son point, toujours à lui. */
  it('grounds the troops posted at the fallen headquarters, at its point, still his', async () => {
    const t = boot();
    const { seat, guest } = await threeAtTable(t);
    const hq = await headquartersOf(t, guest);
    const loser = await playerOf(t, guest);
    await take(t, seat, hq);
    const posted = await troop(t, guest, 'infantry', hq._id);
    await finish(t);

    expect((await t.run((ctx) => ctx.db.get(posted)))!).toMatchObject({
      playerId: loser._id,
      stationedAt: { lon: hq.point.lon, lat: hq.point.lat },
    });
  });

  /** **Le QG tombé se dit à qui le connaît** (ADR 0048 §2) : au tombé, au preneur, et au tiers qui
   *  l'avait déjà relevé — rien au tiers qui ne le connaît pas, ni à qui n'a relevé que la région.
   *  Le tiers ne lit pas qui l'a pris ; l'heure de la relève n'est dite qu'au tombé. */
  it.each([
    ['who had surveyed it', 'hq', true],
    ['who surveyed its region without it', 'other', false],
    ['who never surveyed it', 'none', false],
  ] as const)('tells its fall to the fallen, the taker, and a third %s', async (_, seen, told) => {
    const t = boot();
    const { seat, guest, third } = await threeAtTable(t);
    const hq = await headquartersOf(t, guest);
    if (seen === 'hq') await surveyRegion(t, third, hq.regionId);
    if (seen === 'other')
      await t.run(async (ctx) =>
        ctx.db.insert('regionSightings', {
          playerId: (await seatIn(ctx, third))._id,
          regionId: hq.regionId,
          ownerId: null,
          seenAt: Date.now(),
          installations: [],
          hasInstallations: false,
        }),
      );

    await take(t, seat, hq);
    await finish(t);

    const place = { lon: hq.point.lon, lat: hq.point.lat };
    const fellAt = (await playerOf(t, guest)).hqFellAt!;
    expect(await noticesOf(t, guest, 'hqFallen')).toMatchObject([
      { at: fellAt, nation: 'ussr', by: 'france', point: place, raiseAt: fellAt + 12 * HOUR },
    ]);
    const [taker] = await noticesOf(t, seat, 'hqFallen');
    expect(taker).toMatchObject({ nation: 'ussr', by: 'france', point: place });
    expect(taker).not.toHaveProperty('raiseAt');
    const aside = await noticesOf(t, third, 'hqFallen');
    if (told) {
      expect(aside).toMatchObject([{ nation: 'ussr', point: place }]);
      expect(aside[0]).not.toHaveProperty('by');
      expect(aside[0]).not.toHaveProperty('raiseAt');
    } else expect(aside).toEqual([]);
    for (const who of [seat, guest, third])
      expect(await noticesOf(t, who, 'playerEliminated')).toEqual([]);
  });

  /** **Ses colonnes marchent encore** : celle qui file à Malte ne s'arrête ni ne change de main. */
  it('keeps the columns of the fallen marching, his', async () => {
    const t = boot();
    const { seat, guest } = await threeAtTable(t);
    const hq = await headquartersOf(t, guest);
    const loser = await playerOf(t, guest);
    const mosta = { lon: 14.421, lat: 35.906 };
    const attard = { lon: 14.423, lat: 35.888 };
    const column = await troop(t, guest, 'infantry', null);
    const movementId = await t.run((ctx) =>
      ctx.db.insert('movements', {
        seasonId: loser.seasonId,
        playerId: loser._id,
        type: 'march',
        fromBuildingId: null,
        target: { kind: 'point', point: attard },
        from: mosta,
        to: attard,
        hostCountry: 'MLT',
        points: [mosta, attard],
        legs: [{ medium: 'land', distanceUnits: 0.02 }],
        distanceUnits: 0.02,
        costUnits: 0.02,
        troopIds: [column],
        departedAt: MIDDAY,
        arrivesAt: MIDDAY + 1000 * HOUR,
      }),
    );

    await take(t, seat, hq);
    await finish(t);

    const kept = await t.run((ctx) => ctx.db.get(column));
    expect(kept).toMatchObject({ playerId: loser._id, stationedAt: null });
    expect(await t.run((ctx) => ctx.db.get(movementId))).toMatchObject({ playerId: loser._id });
  });

  /** **Ses bâtiments lui restent** : son entrepôt et sa station d'écoute ne passent à personne. */
  it('keeps his warehouse and his listening station his', async () => {
    const t = boot();
    const { seat, guest } = await threeAtTable(t);
    const hq = await headquartersOf(t, guest);
    const warehouse = await building(t, guest, PSKOV, 1, 'warehouse');
    const station = await building(t, guest, 'RUS-2371', 1, 'listening');
    const loser = await playerOf(t, guest);
    await take(t, seat, hq);
    await finish(t);

    for (const id of [warehouse, station]) {
      const kept = (await t.run((ctx) => ctx.db.get(id)))!;
      expect(kept.playerId).toBe(loser._id);
      expect(kept.capturedAt).toBeUndefined();
    }
  });

  /** **Hong Kong lit la chute d'un QG** que son teneur ne voit pas : qui, quoi, où. */
  it("tells Hong Kong's holder of a capture it is not part of", async () => {
    const t = boot();
    const { seat, guest, third } = await threeAtTable(t);
    await holdPoint(t, third, 'hongKong');
    const hq = await headquartersOf(t, guest);
    await take(t, seat, hq);
    await finish(t);
    const told = await t.run(async (ctx) => {
      const player = await seatIn(ctx, third);
      return (
        await ctx.db
          .query('notices')
          .withIndex('byPlayer', (q) => q.eq('playerId', player._id))
          .collect()
      ).filter((notice) => notice.kind === 'captureDispatch');
    });
    expect(told).toMatchObject([
      { nation: 'france', from: 'ussr', site: { kind: 'building', building: 'hq' } },
    ]);
  });

  /** **La carte de recherche attend son Centre** (#123) : sa prise l'arrête sans rien perdre, et
   *  un Centre rebâti la relance là où elle en était. */
  it('stops his research card when his research centre is taken, and lets a new one run it on', async () => {
    const t = boot();
    const { seat, guest } = await threeAtTable(t);
    const centerId = await building(t, guest, PSKOV, 1, 'researchCenter');
    const center = (await t.run((ctx) => ctx.db.get(centerId)))!;
    const loser = await playerOf(t, guest);
    await t.run((ctx) =>
      ctx.db.patch(loser._id, {
        research: { card: 'carrier', totalMs: 36 * HOUR, remainingMs: 36 * HOUR, since: MIDDAY },
      }),
    );

    await take(t, seat, center);
    await finish(t);
    const left = 36 * HOUR - (Date.now() - MIDDAY);
    const paused = (await t.run((ctx) => ctx.db.get(loser._id)))!.research;
    expect(paused).toMatchObject({ card: 'carrier', remainingMs: left, since: null });

    const constructionId = await t.run((ctx) =>
      ctx.db.insert('constructions', {
        playerId: loser._id,
        building: 'researchCenter',
        regionId: 'RUS-2371',
        point: pointOfRegion('RUS-2371'),
        level: 1,
        rank: 0,
        finishesAt: Date.now(),
      }),
    );
    await t.mutation(internal.constructions.finish, { constructionId });
    const resumed = (await t.run((ctx) => ctx.db.get(loser._id)))!.research;
    expect(resumed).toMatchObject({ card: 'carrier', remainingMs: left, since: Date.now() });

    vi.advanceTimersByTime(left);
    await t.finishInProgressScheduledFunctions();
    expect((await t.run((ctx) => ctx.db.get(loser._id)))!.researched).toEqual(['carrier']);
  });

  /** Tout lui survit : son chantier court, son sol garde sa couleur, et le siège qu'un tiers
   *  mène contre lui dort encore à ses heures. */
  it('leaves him his site under way, his ground, and his sleep to the sieges against him', async () => {
    const t = boot();
    const { seat, guest, third } = await threeAtTable(t);
    const hq = await headquartersOf(t, guest);
    const loser = await playerOf(t, guest);
    const barracks = await building(t, guest, PSKOV);
    await t.run((ctx) =>
      ctx.db.insert('constructions', {
        playerId: loser._id,
        building: 'farm',
        regionId: 'RUS-2371',
        level: 1,
        rank: 0,
        finishesAt: MIDDAY + 99 * HOUR,
      }),
    );
    // Marc besieges the barracks while Léa sleeps every night.
    await restWindow(t, guest, { startMinutes: 22 * 60, endMinutes: 5 * 60 });
    await captureArrival(
      t,
      third,
      { kind: 'building', buildingId: barracks },
      pointOfRegion(PSKOV),
      'RUS',
      [await troop(t, third, 'infantry', null)],
    );
    await take(t, seat, hq);
    const fall = (await capturesOf(t)).find(
      (capture) => capture.target.kind === 'building' && capture.target.buildingId === hq._id,
    )!;
    vi.setSystemTime(fall.completesAt);
    await t.mutation(internal.captures.complete, {
      captureId: fall._id,
      expectedAt: fall.completesAt,
    });

    expect(await t.run((ctx) => ctx.db.query('constructions').collect())).toHaveLength(1);
    const left = await capturesOf(t);
    expect(left).toMatchObject([{ defenderId: loser._id, rest: { startMinutes: 22 * 60 } }]);
    const ground = await t.run(
      async (ctx) =>
        (await heldOver(ctx, loser.seasonId, [regionFacts('RUS-2371')!], Date.now())).get(
          'RUS-2371',
        ) ?? null,
    );
    expect(ground).toBe(loser._id);
  });

  /** Ses ordres passent la porte du siège : sans QG, une pose se refuse par sa règle (`HQ_FIRST`),
   *  jamais parce qu'il serait défait. */
  it('keeps him at war: he is not eliminated, and his orders meet the rules, not PLAYER_DEFEATED', async () => {
    const t = boot();
    const { seat, guest } = await threeAtTable(t);
    await take(t, seat, await headquartersOf(t, guest));
    await finish(t);

    await t.mutation(api.messages.post, { ...guest, text: 'je reviendrai' });
    expect((await t.query(api.view.playerView, guest)).me.eliminatedAt).toBeNull();
    await expect(
      t.mutation(api.constructions.start, {
        ...guest,
        building: 'barracks',
        regionId: MARNE,
        point: pointOfRegion(MARNE),
      }),
    ).rejects.toThrow('HQ_FIRST');
  });

  /** **La fin par le QG est propre à la Blitz** (ADR 0048 §1, `blitz.test.ts` la garde). */
  it('does not end a Mondiale of two when a headquarters falls', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    await take(t, seat, await headquartersOf(t, guest));
    await finish(t);

    const season = await t.run(async (ctx) => ctx.db.get((await seatIn(ctx, seat)).seasonId));
    expect(season!.status).toBe('launched');
    expect(season!.verdict).toBeUndefined();
  });

  /** **L'édition finale ne compte pas d'éliminé** : le tombé finit la saison debout, et sa chute
   *  se raconte comme un QG pris, au preneur et au tombé (#739). */
  it('writes no elimination into the final edition: the fallen ends the season standing', async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    await take(t, seat, await headquartersOf(t, guest));
    await finish(t);
    await t.mutation(api.seasons.conclude, seat);
    for (let link = 0; link < 40; link++) {
      await vi.advanceTimersByTimeAsync(1);
      await t.finishInProgressScheduledFunctions();
    }

    const read = await t.query(api.finalEdition.ofSeason, guest);
    if (read.state !== 'ready') throw new Error(read.state);
    const ussr = read.edition.nations.find((page) => page.nation === 'ussr')!;
    expect(ussr.exit).toBeNull();
    expect(ussr.losses.hqs).toMatchObject([{ by: 'france' }]);
    expect(read.edition.moments.filter((moment) => moment.kind === 'hqTaken')).toMatchObject([
      { nations: ['france', 'ussr'] },
    ]);
  });

  it('does not eliminate a capturer who loses a headquarters he had taken', async () => {
    const t = boot();
    const { seat, guest, third } = await threeAtTable(t);
    const hq = await headquartersOf(t, guest);
    await take(t, seat, hq);
    await finish(t);
    await restWindow(t, seat, NO_REST);
    // Its capturer's infantry gone home, the taken HQ stands empty.
    const capturer = await playerOf(t, seat);
    await t.run(async (ctx) => {
      for (const troop of await ctx.db
        .query('troops')
        .withIndex('byPlayer', (q) => q.eq('playerId', capturer._id))
        .collect()) {
        await ctx.db.patch(troop._id, { stationedAt: null });
      }
    });
    await captureArrival(
      t,
      third,
      { kind: 'building', buildingId: hq._id },
      pointOfRegion(hq.regionId),
      'RUS',
      [await troop(t, third, 'infantry', null)],
    );
    await finish(t);

    expect((await t.run((ctx) => ctx.db.get(hq._id)))!.playerId).toBe(
      (await playerOf(t, third))._id,
    );
    expect((await playerOf(t, seat)).defeated).not.toBe(true);
    expect((await playerOf(t, seat)).hqFellAt).toBeUndefined();
    expect(await noticesOf(t, seat, 'hqFallen')).toHaveLength(1);
  });

  /** **Le QG relevé** (ADR 0048 §6) : posé sur son sol avec `homeOf`, l'ancien repris porte un
   *  `capturedAt`. Ni l'un ni l'autre ne passe encore par une partie : la relève vient à #738. */
  async function raisedBeside(t: Bench, seat: Seat, hq: Doc<'buildings'>) {
    const owner = await playerOf(t, seat);
    return t.run((ctx) =>
      ctx.db.insert('buildings', {
        seasonId: owner.seasonId,
        playerId: owner._id,
        key: 'hq',
        regionId: PSKOV,
        point: pointOfRegion(PSKOV),
        level: 1,
        outpostId: null,
        homeOf: hq.homeOf!,
      }),
    );
  }

  it('does not fall again when its player took his old headquarters back and loses it', async () => {
    const t = boot();
    const { seat, guest } = await threeAtTable(t);
    const old = await headquartersOf(t, guest);
    const raised = await raisedBeside(t, guest, old);
    await t.run((ctx) => ctx.db.patch(old._id, { capturedAt: MIDDAY - HOUR }));

    await take(t, seat, old);
    await finish(t);

    const loser = await playerOf(t, guest);
    expect(loser.defeated).not.toBe(true);
    expect(loser.hqFellAt).toBeUndefined();
    expect((await t.run((ctx) => ctx.db.get(raised)))!.playerId).toBe(loser._id);
  });

  it('falls again once raised: the raised headquarters is his home', async () => {
    const t = boot();
    const { seat, guest } = await threeAtTable(t);
    const old = await headquartersOf(t, guest);
    const winner = await playerOf(t, seat);
    await t.run((ctx) =>
      ctx.db.patch(old._id, { playerId: winner._id, capturedAt: MIDDAY - HOUR }),
    );
    const raisedId = await raisedBeside(t, guest, old);
    const raised = (await t.run((ctx) => ctx.db.get(raisedId)))!;
    const loser = await playerOf(t, guest);
    await t.run(async (ctx) => {
      const food = (
        await ctx.db
          .query('resources')
          .withIndex('byPlayer', (q) => q.eq('playerId', loser._id))
          .collect()
      ).find((row) => row.key === 'food')!;
      await ctx.db.patch(food._id, { stock: 1000, updatedAt: MIDDAY });
    });

    await take(t, seat, raised);
    await finish(t);

    const food = await t.run(
      async (ctx) =>
        (
          await ctx.db
            .query('resources')
            .withIndex('byPlayer', (q) => q.eq('playerId', loser._id))
            .collect()
        ).find((row) => row.key === 'food')!.stock,
    );
    expect((await t.run((ctx) => ctx.db.get(raised._id)))!.playerId).toBe(winner._id);
    expect(food).toBeLessThanOrEqual(400);
  });

  /** **Sans QG, ce qui en dépend se gèle** (ADR 0048 §2, #744). */
  describe('without a headquarters', () => {
    /** `posted` : ce qui se poste au QG une fois la capture engagée, sans la changer en combat. */
    const fallOf = async (
      t: Bench,
      seat: Seat,
      hq: Doc<'buildings'>,
      posted: () => Promise<unknown> = async () => {},
    ) => {
      await take(t, seat, hq);
      await posted();
      const fall = (await capturesOf(t)).find(
        (capture) => capture.target.kind === 'building' && capture.target.buildingId === hq._id,
      )!;
      vi.setSystemTime(fall.completesAt);
      await t.mutation(internal.captures.complete, {
        captureId: fall._id,
        expectedAt: fall.completesAt,
      });
      await t.finishInProgressScheduledFunctions();
      return fall.completesAt;
    };

    it('freezes the works head that runs, and starts no other, nor refunds them', async () => {
      const t = boot();
      const { seat, guest } = await threeAtTable(t);
      const hq = await headquartersOf(t, guest);
      const loser = await playerOf(t, guest);
      const [running, next] = await t.run(async (ctx) => [
        await ctx.db.insert('constructions', {
          playerId: loser._id,
          building: 'farm',
          regionId: 'RUS-2371',
          point: pointOfRegion('RUS-2371'),
          level: 1,
          rank: 0,
          finishesAt: MIDDAY + 99 * HOUR,
        }),
        await ctx.db.insert('constructions', {
          playerId: loser._id,
          building: 'mine',
          regionId: PSKOV,
          point: pointOfRegion(PSKOV),
          level: 1,
          rank: 1,
          finishesAt: null,
        }),
      ]);

      const fellAt = await fallOf(t, seat, hq);
      await t.mutation(internal.constructions.resume, { playerId: loser._id });

      const after = await t.run(async (ctx) => [await ctx.db.get(running), await ctx.db.get(next)]);
      expect(after[0]).toMatchObject({ finishesAt: null, frozenMs: MIDDAY + 99 * HOUR - fellAt });
      expect(after[1]).toMatchObject({ finishesAt: null });
      expect(after[1]!.frozenMs).toBeUndefined();
    });

    it('freezes the batches its barracks form, and starts none', async () => {
      const t = boot();
      const { seat, guest } = await threeAtTable(t);
      const hq = await headquartersOf(t, guest);
      const loser = await playerOf(t, guest);
      const barracks = await building(t, guest, PSKOV);
      const [formed, waiting] = await t.run(async (ctx) => [
        await ctx.db.insert('recruitments', {
          playerId: loser._id,
          buildingId: barracks,
          role: 'infantry',
          tier: 1,
          rank: 0,
          finishesAt: MIDDAY + 30 * HOUR,
        }),
        await ctx.db.insert('recruitments', {
          playerId: loser._id,
          buildingId: barracks,
          role: 'infantry',
          tier: 1,
          rank: 1,
          finishesAt: null,
        }),
      ]);

      const fellAt = await fallOf(t, seat, hq);
      vi.setSystemTime(MIDDAY + 40 * HOUR);
      // A delivery or the end of a famine wakes the queue: it stays frozen.
      await t.run((ctx) => startLanes(ctx, barracks, Date.now()));

      const after = await t.run(async (ctx) => [
        await ctx.db.get(formed),
        await ctx.db.get(waiting),
      ]);
      expect(after[0]).toMatchObject({ finishesAt: null, frozenMs: MIDDAY + 30 * HOUR - fellAt });
      expect(after[1]).toMatchObject({ finishesAt: null });
      /** L'atelier le dit figé, son reste fixe, et ne l'offre pas à l'annulation (#739). */
      const { facilities } = await t.query(api.troops.workshop, guest);
      expect(facilities.find((site) => site.id === barracks)?.queue[0]).toMatchObject({
        started: true,
        frozen: true,
        minutesLeft: (MIDDAY + 30 * HOUR - fellAt) / 60_000,
      });
    });

    it('lets the card that ran finish, starts none after it, and refuses a new one', async () => {
      const t = boot();
      const { seat, guest } = await threeAtTable(t);
      const hq = await headquartersOf(t, guest);
      await building(t, guest, PSKOV, 1, 'researchCenter');
      const loser = await playerOf(t, guest);
      await t.run((ctx) =>
        ctx.db.patch(loser._id, {
          research: { card: 'carrier', totalMs: 36 * HOUR, remainingMs: 36 * HOUR, since: MIDDAY },
          researchQueue: ['escort'],
        }),
      );

      await fallOf(t, seat, hq);
      expect((await playerOf(t, guest)).research).toMatchObject({ card: 'carrier', since: MIDDAY });
      await expect(t.mutation(api.research.start, { ...guest, card: 'artillery' })).rejects.toThrow(
        'HQ_FALLEN',
      );

      vi.setSystemTime(MIDDAY + 36 * HOUR);
      await t.mutation(internal.research.finish, {
        playerId: loser._id,
        finishesAt: MIDDAY + 36 * HOUR,
      });
      const after = await playerOf(t, guest);
      expect(after.researched).toEqual(['carrier']);
      expect(after.research).toMatchObject({ card: 'escort', since: null });
    });

    /** Une tournée basée au QG tombé repart de l'entrepôt ; sans entrepôt, elle s'arrête. */
    it.each([
      ['onto his warehouse', true],
      ['to a halt without one', false],
    ] as const)('moves the tour based at the fallen headquarters %s', async (_, stocked) => {
      const t = boot();
      const { seat, guest } = await threeAtTable(t);
      const hq = await headquartersOf(t, guest);
      const loser = await playerOf(t, guest);
      const warehouse = stocked ? await building(t, guest, PSKOV, 1, 'warehouse') : null;
      const truck = await troop(t, guest, 'landTransport', null);
      const post = () =>
        t.run(async (ctx) => {
          const depot = await ctx.db.insert('outposts', {
            seasonId: loser.seasonId,
            playerId: loser._id,
            point: { lon: 37, lat: 55 },
            hostCountry: 'RUS',
            level: 1,
            foundedAt: MIDDAY - 1,
            disabledUntil: null,
            immuneUntil: null,
          });
          await ctx.db.patch(truck, {
            stationedAt: hq._id,
            tour: {
              base: hq._id,
              stops: [depot],
              consigne: { ammunition: 0, oil: 0, coal: 1 },
              next: 0,
            },
          });
        });

      await fallOf(t, seat, hq, post);

      const after = (await t.run((ctx) => ctx.db.get(truck)))!;
      if (warehouse === null) expect(after.tour).toBeUndefined();
      else expect(after.tour?.base).toBe(warehouse);
      expect(after.playerId).toBe(loser._id);
    });

    /** Celle qui rentrait au QG tombé y trouve le preneur : coupée, le camion rentre seul. */
    it('cuts the tour marching back to the fallen headquarters, and walks its truck home', async () => {
      const t = boot();
      const { seat, guest } = await threeAtTable(t);
      const hq = await headquartersOf(t, guest);
      const loser = await playerOf(t, guest);
      const warehouse = await building(t, guest, PSKOV, 1, 'warehouse');
      const truck = await troop(t, guest, 'landTransport', null);
      const load = { ammunition: 0, oil: 0, coal: 3 };
      const back = await t.run(async (ctx) => {
        const depot = await ctx.db.insert('outposts', {
          seasonId: loser.seasonId,
          playerId: loser._id,
          point: { lon: 37, lat: 55 },
          hostCountry: 'RUS',
          level: 1,
          foundedAt: MIDDAY - 1,
          disabledUntil: null,
          immuneUntil: null,
        });
        await ctx.db.patch(truck, {
          load,
          tour: { base: hq._id, stops: [depot], consigne: load, next: 1 },
        });
        const movementId = await insertMovement(ctx, {
          seasonId: loser.seasonId,
          playerId: loser._id,
          type: 'march',
          fromBuildingId: null,
          target: { kind: 'building', buildingId: hq._id },
          from: { lon: 37, lat: 55 },
          to: hq.point,
          hostCountry: 'RUS',
          points: [{ lon: 37, lat: 55 }, hq.point],
          legs: [{ medium: 'land', distanceUnits: 1 }],
          distanceUnits: 1,
          costUnits: 1,
          troopIds: [truck],
          departedAt: MIDDAY,
          arrivesAt: MIDDAY + 300 * HOUR,
        });
        await ctx.db.patch(movementId, { tourLeg: 'base' });
        return movementId;
      });

      await fallOf(t, seat, hq);
      vi.setSystemTime(MIDDAY + 300 * HOUR);
      await t.mutation(internal.movements.arrive, { movementId: back });

      const after = (await t.run((ctx) => ctx.db.get(truck)))!;
      expect(after.tour).toBeUndefined();
      expect(after.load).toEqual(load);
      expect(await noticesOf(t, guest, 'tourEnded')).toMatchObject([{ why: 'cut' }]);
      const home = (await t.run((ctx) => ctx.db.query('movements').collect())).filter((one) =>
        one.troopIds.includes(truck),
      );
      expect(home).toMatchObject([{ target: { kind: 'home' }, fromBuildingId: warehouse }]);
    });

    /** **La relève** (ADR 0048 §3-4, #738) : douze heures après la chute, sur une région libre de
     *  son pays, gratuite, au niveau 1, sans troupes offertes, à l'instant. */
    describe('raising it again', () => {
      const HOME = 'RUS-2371';
      const raise = (t: Bench, seat: Seat, regionId = HOME) =>
        t.mutation(api.constructions.start, {
          ...seat,
          building: 'hq',
          regionId,
          point: pointOfRegion(regionId),
        });
      const stocksOf = async (t: Bench, seat: Seat) => {
        const player = await playerOf(t, seat);
        return t.run(async (ctx) =>
          (
            await ctx.db
              .query('resources')
              .withIndex('byPlayer', (q) => q.eq('playerId', player._id))
              .collect()
          )
            .map((row) => [row.key, row.stock] as const)
            .sort(),
        );
      };

      it('refuses it before twelve hours, and says when it opens', async () => {
        const t = boot();
        const { seat, guest } = await threeAtTable(t);
        const fellAt = await fallOf(t, seat, await headquartersOf(t, guest));
        await expect(raise(t, guest)).rejects.toThrow('HQ_RAISE_TOO_EARLY');
        await expect(raise(t, guest)).rejects.toMatchObject({
          data: { code: 'HQ_RAISE_TOO_EARLY', at: fellAt + 12 * HOUR },
        });
      });

      it('refuses it before twelve hours to one who took his old headquarters back', async () => {
        const t = boot();
        const { seat, guest } = await threeAtTable(t);
        const old = await headquartersOf(t, guest);
        await fallOf(t, seat, old);
        const loser = await playerOf(t, guest);
        await t.run((ctx) =>
          ctx.db.patch(old._id, { playerId: loser._id, capturedAt: Date.now() }),
        );
        await expect(raise(t, guest)).rejects.toThrow('HQ_RAISE_TOO_EARLY');
      });

      it('refuses it off his soil, once open', async () => {
        const t = boot();
        const { seat, guest } = await threeAtTable(t);
        const fellAt = await fallOf(t, seat, await headquartersOf(t, guest));
        vi.setSystemTime(fellAt + 12 * HOUR);
        await expect(raise(t, guest, PRAHOVA)).rejects.toThrow('HQ_RAISE_OFF_HOME');
      });

      it('raises it free, at level one, at once, without the troops of the first', async () => {
        const t = boot();
        const { seat, guest } = await threeAtTable(t);
        const fellAt = await fallOf(t, seat, await headquartersOf(t, guest));
        vi.setSystemTime(fellAt + 12 * HOUR);
        const loser = await playerOf(t, guest);
        const before = {
          stocks: await stocksOf(t, guest),
          troops: (await t.run((ctx) => ctx.db.query('troops').collect())).filter(
            (troop) => troop.playerId === loser._id,
          ).length,
        };

        expect(await raise(t, guest)).toMatchObject({ level: 1, finishesAt: Date.now() });

        const raised = await t.run(async (ctx) =>
          (
            await ctx.db
              .query('buildings')
              .withIndex('byPlayer', (q) => q.eq('playerId', loser._id))
              .collect()
          ).filter((held) => held.key === 'hq'),
        );
        expect(raised).toMatchObject([{ regionId: HOME, level: 1, homeOf: loser._id }]);
        expect(raised[0]!.capturedAt).toBeUndefined();
        expect(await stocksOf(t, guest)).toEqual(before.stocks);
        expect(
          (await t.run((ctx) => ctx.db.query('troops').collect())).filter(
            (troop) => troop.playerId === loser._id,
          ),
        ).toHaveLength(before.troops);
        expect((await playerOf(t, guest)).hqFellAt).toBeUndefined();
        expect(await noticesOf(t, guest, 'hqRaised')).toMatchObject([
          { at: Date.now(), nation: 'ussr' },
        ]);
      });

      it('tells him when it opens, unless a later fall moved the hour', async () => {
        const t = boot();
        const { seat, guest } = await threeAtTable(t);
        const fellAt = await fallOf(t, seat, await headquartersOf(t, guest));
        expect(await noticesOf(t, guest, 'hqRaiseOpen')).toEqual([]);
        const planned = await t.run((ctx) => ctx.db.system.query('_scheduled_functions').collect());
        expect(
          planned.filter((job) => job.name.includes('raiseOpens')).map((job) => job.scheduledTime),
        ).toEqual([fellAt + 12 * HOUR]);
        vi.setSystemTime(fellAt + 12 * HOUR);
        await t.mutation(internal.constructions.raiseOpens, {
          playerId: (await playerOf(t, guest))._id,
          fellAt,
        });
        expect(await noticesOf(t, guest, 'hqRaiseOpen')).toMatchObject([
          { at: fellAt + 12 * HOUR },
        ]);

        await t.mutation(internal.constructions.raiseOpens, {
          playerId: (await playerOf(t, guest))._id,
          fellAt: fellAt - HOUR,
        });
        expect(await noticesOf(t, guest, 'hqRaiseOpen')).toHaveLength(1);
      });

      it('thaws all that waited: the works head, the batches, the card', async () => {
        const t = boot();
        const { seat, guest } = await threeAtTable(t);
        const hq = await headquartersOf(t, guest);
        const loser = await playerOf(t, guest);
        const barracks = await building(t, guest, PSKOV);
        await building(t, guest, 'RUS-2372', 1, 'researchCenter');
        const { works, batch } = await t.run(async (ctx) => {
          await ctx.db.patch(loser._id, {
            research: { card: 'carrier', totalMs: 36 * HOUR, remainingMs: 36 * HOUR, since: null },
          });
          return {
            works: await ctx.db.insert('constructions', {
              playerId: loser._id,
              building: 'barracks',
              regionId: 'RUS-2370',
              point: pointOfRegion('RUS-2370'),
              level: 1,
              rank: 0,
              finishesAt: MIDDAY + 99 * HOUR,
            }),
            batch: await ctx.db.insert('recruitments', {
              playerId: loser._id,
              buildingId: barracks,
              role: 'infantry',
              tier: 1,
              rank: 0,
              finishesAt: MIDDAY + 30 * HOUR,
            }),
          };
        });
        const fellAt = await fallOf(t, seat, hq);
        vi.setSystemTime(fellAt + 12 * HOUR);

        await raise(t, guest);

        const after = await t.run(async (ctx) => ({
          works: (await ctx.db.get(works))!,
          batch: (await ctx.db.get(batch))!,
          research: (await ctx.db.get(loser._id))!.research,
        }));
        expect(after.works.finishesAt).toBe(Date.now() + (MIDDAY + 99 * HOUR - fellAt));
        expect(after.batch.finishesAt).toBe(Date.now() + (MIDDAY + 30 * HOUR - fellAt));
        expect(after.research).toMatchObject({ card: 'carrier', since: Date.now() });
      });

      /** Revue de #738 : le lot dégelé a une date neuve ; l'ancien rendez-vous, resté au
       *  planning, ne le livre pas douze heures trop tôt. */
      it('lets the old appointment of a thawed batch deliver nothing', async () => {
        const t = boot();
        const { seat, guest } = await threeAtTable(t);
        const loser = await playerOf(t, guest);
        const barracks = await building(t, guest, PSKOV);
        const batch = await t.run((ctx) =>
          ctx.db.insert('recruitments', {
            playerId: loser._id,
            buildingId: barracks,
            role: 'infantry',
            tier: 1,
            rank: 0,
            finishesAt: MIDDAY + 30 * HOUR,
          }),
        );
        const fellAt = await fallOf(t, seat, await headquartersOf(t, guest));
        vi.setSystemTime(fellAt + 12 * HOUR);
        await raise(t, guest);
        const troops = async () =>
          (await t.run((ctx) => ctx.db.query('troops').collect())).filter(
            (troop) => troop.playerId === loser._id,
          ).length;
        const before = await troops();

        vi.setSystemTime(MIDDAY + 30 * HOUR);
        await t.mutation(internal.troops.deliver, { recruitmentId: batch });

        expect(await troops()).toBe(before);
        expect(await t.run((ctx) => ctx.db.get(batch))).not.toBeNull();
      });

      it('refuses a region of his soil another holds: his old headquarters', async () => {
        const t = boot();
        const { seat, guest } = await threeAtTable(t);
        const old = await headquartersOf(t, guest);
        const fellAt = await fallOf(t, seat, old);
        vi.setSystemTime(fellAt + 12 * HOUR);
        await expect(raise(t, guest, old.regionId)).rejects.toThrow('HQ_RAISE_REGION_HELD');
      });

      /** Tout son sol décoloré, lu sur la couleur retenue comme la vue la lit. */
      const holdAllHisSoil = async (t: Bench, seat: Seat) => {
        const loser = await playerOf(t, seat);
        const russia = allRegions()
          .filter((region) => region.country === 'RUS')
          .map((region) => region.id);
        await t.run((ctx) =>
          ctx.db.patch(loser._id, { linkage: { ...loser.linkage!, unlinked: russia } }),
        );
      };

      it('refuses it when all his soil is held, and says so when it opens', async () => {
        const t = boot();
        const { seat, guest } = await threeAtTable(t);
        const fellAt = await fallOf(t, seat, await headquartersOf(t, guest));
        vi.setSystemTime(fellAt + 12 * HOUR);
        await holdAllHisSoil(t, guest);
        await expect(raise(t, guest)).rejects.toThrow('HQ_RAISE_HOME_HELD');
        await t.mutation(internal.constructions.raiseOpens, {
          playerId: (await playerOf(t, guest))._id,
          fellAt,
        });
        expect(await noticesOf(t, guest, 'hqRaiseOpen')).toMatchObject([{ homeHeld: true }]);
      });

      it('raises it on a region of his soil under an outpost of his', async () => {
        const t = boot();
        const { seat, guest } = await threeAtTable(t);
        const loser = await playerOf(t, guest);
        const fellAt = await fallOf(t, seat, await headquartersOf(t, guest));
        const { lon, lat } = pointOfRegion(HOME);
        await t.run((ctx) =>
          ctx.db.insert('outposts', {
            seasonId: loser.seasonId,
            playerId: loser._id,
            point: { lon: lon + 0.6, lat },
            hostCountry: 'RUS',
            level: 1,
            foundedAt: MIDDAY - 1,
            disabledUntil: null,
            immuneUntil: null,
          }),
        );
        vi.setSystemTime(fellAt + 12 * HOUR);
        expect(await raise(t, guest)).toMatchObject({ level: 1 });
      });

      it('writes no opening once he raised it first', async () => {
        const t = boot();
        const { seat, guest } = await threeAtTable(t);
        const fellAt = await fallOf(t, seat, await headquartersOf(t, guest));
        vi.setSystemTime(fellAt + 12 * HOUR);
        await raise(t, guest);
        await t.mutation(internal.constructions.raiseOpens, {
          playerId: (await playerOf(t, guest))._id,
          fellAt,
        });
        expect(await noticesOf(t, guest, 'hqRaiseOpen')).toEqual([]);
      });

      it('falls a second time, and raises a second time', async () => {
        const t = boot();
        const { seat, guest } = await threeAtTable(t);
        const firstFall = await fallOf(t, seat, await headquartersOf(t, guest));
        vi.setSystemTime(firstFall + 12 * HOUR);
        await raise(t, guest);
        const raised = (await headquartersOf(t, guest))!;
        await restWindow(t, seat, NO_REST);
        /** Nourri : une capture d'un capteur affamé n'aboutit pas (ADR 0044). */
        const capturer = await playerOf(t, seat);
        await t.run(async (ctx) => {
          for (const row of await ctx.db
            .query('resources')
            .withIndex('byPlayer', (q) => q.eq('playerId', capturer._id))
            .collect())
            if (row.key === 'food')
              await ctx.db.patch(row._id, { stock: 5000, updatedAt: Date.now() });
        });

        const secondFall = await fallOf(t, seat, raised);
        expect((await playerOf(t, guest)).hqFellAt).toBe(secondFall);
        await expect(raise(t, guest, 'RUS-2372')).rejects.toThrow('HQ_RAISE_TOO_EARLY');
        vi.setSystemTime(secondFall + 12 * HOUR);
        expect(await raise(t, guest, 'RUS-2372')).toMatchObject({ level: 1 });
        expect((await playerOf(t, guest)).hqFellAt).toBeUndefined();
      });
    });
  });

  /** **Qui a capitulé ne relève rien** : son QG tombe sans date ni dépêche de chute. */
  it('gives a player who surrendered neither a fall date nor a fall dispatch', async () => {
    const t = boot();
    const { seat, guest } = await threeAtTable(t);
    const hq = await headquartersOf(t, guest);
    await t.mutation(api.players.surrender, guest);
    await take(t, seat, hq);
    await finish(t);

    expect((await t.run((ctx) => ctx.db.get(hq._id)))!.playerId).toBe(
      (await playerOf(t, seat))._id,
    );
    expect((await playerOf(t, guest)).hqFellAt).toBeUndefined();
    expect(await noticesOf(t, seat, 'hqFallen')).toEqual([]);
  });

  /** **Chaque chute écrase la précédente** (ADR 0048 §5) : `hqFellAt` date la dernière. */
  it('dates every fall anew: a second fall overwrites the first', async () => {
    const t = boot();
    const { seat, guest } = await threeAtTable(t);
    const old = await headquartersOf(t, guest);
    await t.run(async (ctx) =>
      ctx.db.patch((await seatIn(ctx, guest))._id, { hqFellAt: MIDDAY - 30 * HOUR }),
    );
    const raisedId = await raisedBeside(t, guest, old);
    await t.run((ctx) => ctx.db.delete(old._id));

    await take(t, seat, (await t.run((ctx) => ctx.db.get(raisedId)))!);
    await finish(t);

    expect((await playerOf(t, guest)).hqFellAt).toBe(MIDDAY + 12 * HOUR);
  });
});

/**
 * **La chute d'un QG ne relit que les sièges qu'elle touche** (#171) : le capteur et le vaincu. Une table pleine, des colonnes en vol de tous les côtés, Rangoun et deux
 * autres points au vaincu, une station du capteur muette faute de charbon que la saisie rallume :
 * après la chute, une réévaluation entière n'a plus rien à changer.
 */
describe('a headquarters falling at a full table', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(MIDDAY);
  });
  afterEach(() => vi.useRealTimers());

  let seed = 11;
  const near = (spread: number) => {
    const shift = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    return { lon: 8 + shift() * spread, lat: 50 + shift() * spread };
  };

  /** Ce que le brouillard tient, et ce qu'il a dit : relevés, camps et dépêches. */
  const fog = (t: Bench) =>
    t.run(async (ctx) => ({
      sightings: (await ctx.db.query('sightings').collect())
        .map((row) =>
          JSON.stringify([
            row.movementId,
            row.playerId,
            row.from,
            row.to,
            row.detector,
            row.detectorId,
            row.detectorRegion,
            row.frozen?.closedAt ?? null,
          ]),
        )
        .sort(),
      camps: (await ctx.db.query('campSightings').collect())
        .map((row) =>
          JSON.stringify([
            row.playerId,
            row.stationKey,
            row.ownerId,
            row.point,
            row.until,
            row.detector,
            row.detectorId,
          ]),
        )
        .sort(),
      notices: (await ctx.db.query('notices').collect()).length,
    }));

  /** Trois tables : une Mondiale, où le vaincu garde tout sauf son QG ; la même, son vaincu en
   *  tournée quand il tient Rangoun ; une Blitz, où le capteur prend tout et où les troupes du
   *  vaincu disparaissent. */
  it.each([
    ['in a Mondiale', 'mondiale', false],
    ['in a Mondiale, its loser on tour while he holds Rangoon', 'mondiale', true],
    ['in a Blitz', 'blitz', false],
  ] as const)(
    'reads again the seats it touches only, and leaves nothing for a full pass to change, %s',
    async (_, mode, touring) => {
      const t = boot();
      const { seat, code } = await foundSeat(t, 'Pierre', 0.5);
      const seats = [seat];
      for (const name of ['Léa', 'Marc', 'Inès']) seats.push(await joinSeat(t, code, name));
      const nations = ['france', 'uk', 'germany', 'italy'] as const;
      for (const [k, one] of seats.entries()) {
        await t.mutation(api.players.reserveNation, { ...one, nation: nations[k]! });
        await t.mutation(api.players.declareReady, { ...one, ready: true });
      }
      if (mode === 'blitz') {
        await t.run((ctx) => ctx.db.patch(seat.seasonId, { mode: 'blitz', theatre: 'europe' }));
      }
      await t.mutation(api.seasons.launch, seat);
      if (mode === 'blitz') await t.action(internal.blitz.place, { seasonId: seat.seasonId });
      else for (const one of seats) await placeHq(t, one);
      const players = await Promise.all(seats.map(async (one) => (await playerOf(t, one))._id));
      const [capturerId, loserId] = [players[0]!, players[1]!];

      const scenes = [];
      for (const [k, playerId] of players.entries()) {
        scenes.push(
          await t.mutation(internal.dev.benchScene, {
            playerId,
            squads: Array.from({ length: 4 }, () => near(0.8)),
            reserve: { at: near(0.8), count: 4 },
            outposts: k === 1 && mode === 'mondiale' ? [near(0.6), near(0.6)] : [],
          }),
        );
      }
      if (mode === 'mondiale') {
        /** La station du capteur au cœur du carré, à sec : la saisie du stock la rallume. Le
         *  vaincu écoute aussi, d'une station et d'un avant-poste, qui lui restent. */
        const central = allRegions()
          .filter((region) => region.country === 'DEU')
          .sort((a, b) => distanceKm(a.point, [8, 50]) - distanceKm(b.point, [8, 50]));
        await t.run(async (ctx) => {
          for (const [playerId, regionId] of [
            [capturerId, central[0]!.id],
            [loserId, central[1]!.id],
          ] as const) {
            await ctx.db.insert('buildings', {
              seasonId: seat.seasonId,
              playerId,
              key: 'listening',
              regionId,
              point: pointOfRegion(regionId),
              level: 1,
            });
          }
          await ctx.db.insert('outposts', {
            seasonId: seat.seasonId,
            playerId: loserId,
            point: near(0.5),
            hostCountry: 'DEU',
            level: 1,
            foundedAt: Date.now() - 1,
            disabledUntil: null,
            immuneUntil: null,
          });
          for (const [playerId, stock] of [
            [capturerId, 0],
            [loserId, 5000],
          ] as const) {
            for (const row of await ctx.db
              .query('resources')
              .withIndex('byPlayer', (q) => q.eq('playerId', playerId))
              .collect()) {
              /** Le capteur est à sec de charbon, pas de vivres : il serait affamé (ADR 0044). */
              await ctx.db.patch(row._id, {
                stock: row.key === 'food' ? 5000 : stock,
                updatedAt: Date.now(),
              });
            }
          }
        });
        /** Les stocks sont écrits à la main : le réveil que le jeu aurait pris à sec relit le
         *  capteur et inscrit son silence sur sa ligne (`players.listeningSilent`). */
        await t.mutation(internal.listening.reassess, { playerId: capturerId });
        await holdPoint(t, seats[1]!, 'rangoon');
      }
      await reassess(t, seat.seasonId);
      if (touring) {
        await t.mutation(api.tours.start, {
          ...seats[1]!,
          troopId: scenes[1]!.truckId!,
          stops: scenes[1]!.outpostIds.slice(1),
        });
      }
      for (let squad = 0; squad < 3; squad += 1) {
        for (const [k, playerId] of players.entries()) {
          const { ids, at } = scenes[k]!.squads[squad]!;
          const { filed } = await t.mutation(internal.dev.benchFlights, {
            playerId,
            /** Une Blitz ne marche qu'une unité à la fois. */
            flights: [{ ids: mode === 'blitz' ? ids.slice(0, 1) : ids, from: at, to: near(2.5) }],
          });
          expect(filed).toBe(1);
        }
      }
      const before = await t.run(async (ctx) => ({
        heard: (await ctx.db.query('sightings').collect()).filter(
          (row) => row.playerId === capturerId && row.detector === 'station',
        ),
        /** Ce que les détecteurs du vaincu relèvent encore : la chute doit le refermer. */
        seenByLoser: (await ctx.db.query('sightings').collect()).filter(
          (row) => row.playerId === loserId && row.detector !== 'territory' && row.to > Date.now(),
        ),
        legs: (await ctx.db.query('movements').collect()).filter(
          (movement) => movement.playerId === loserId && movement.tourLeg !== undefined,
        ),
      }));
      expect(before.heard).toEqual([]);
      expect(before.seenByLoser.length).toBeGreaterThan(0);
      expect(before.legs).toHaveLength(touring ? 1 : 0);

      const fall = await t.mutation(internal.dev.benchFall, {
        capturerId,
        loserId,
        points: mode === 'mondiale' ? 2 : 0,
      });
      await t.mutation(internal.captures.complete, fall);

      const after = await t.run(async (ctx) => ({
        loser: (await ctx.db.get(loserId))!,
        points: await ctx.db.query('strategicPoints').collect(),
        irregular: (await ctx.db.query('players').collect()).find((p) => p.irregular === true),
        troops: await ctx.db.query('troops').collect(),
        buildings: await ctx.db
          .query('buildings')
          .withIndex('byPlayer', (q) => q.eq('playerId', loserId))
          .collect(),
        heard: (await ctx.db.query('sightings').collect()).filter(
          (row) => row.playerId === capturerId && row.detector === 'station',
        ),
      }));
      if (mode === 'mondiale') {
        expect(after.loser.defeated).not.toBe(true);
        expect(after.irregular).toBeUndefined();
        expect(after.points.some((point) => point.holderId === loserId)).toBe(true);
        expect(after.troops.some((troop) => troop.playerId === loserId)).toBe(true);
        expect(after.buildings.map((held) => held.key)).not.toContain('hq');
        expect(after.buildings.length).toBeGreaterThan(0);
        /** La station rallumée relève déjà : le capteur fait partie des sièges relus. */
        expect(after.heard.length).toBeGreaterThan(0);
      } else {
        expect(after.loser.defeated).toBe(true);
        expect(after.points.filter((point) => point.holderId === loserId)).toEqual([]);
        expect(after.troops.filter((troop) => troop.playerId === loserId)).toEqual([]);
        expect(after.buildings).toEqual([]);
      }

      const fallen = await fog(t);
      await reassess(t, seat.seasonId);
      expect(await fog(t)).toEqual(fallen);
    },
  );
});

/**
 * **La faim ralentit et suspend** (ADR 0044) : une armée affamée marche au pas, n'ordonne plus
 * de capture, et une capture n'aboutit pas tant que son capteur a faim.
 */
describe('a hungry nation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(MIDDAY);
  });
  afterEach(() => vi.useRealTimers());

  const setFood = async (t: Bench, seat: Seat, stock: number) => {
    const playerId = (await playerOf(t, seat))._id;
    await t.run(async (ctx) => {
      for (const row of await ctx.db
        .query('resources')
        .withIndex('byPlayer', (q) => q.eq('playerId', playerId))
        .collect())
        if (row.key === 'food') await ctx.db.patch(row._id, { stock, updatedAt: Date.now() });
    });
  };

  /** Empty reserve and twenty mouths with no farm: the rate stays negative (`starving`). */
  const starve = async (t: Bench, seat: Seat) => {
    const player = await playerOf(t, seat);
    await setFood(t, seat, 0);
    await t.run(async (ctx) => {
      for (let mouth = 0; mouth < 20; mouth += 1)
        await ctx.db.insert('troops', {
          seasonId: player.seasonId,
          playerId: player._id,
          role: 'infantry',
          tier: 1,
          nominalStrength: 100,
          currentStrength: 100,
          stationedAt: null,
        });
    });
    expect((await t.query(api.view.playerView, seat)).me.starving).toBe(true);
  };

  const setup = async () => {
    const t = boot();
    const { seat, guest } = await launchedSeason(t);
    const barracks = await building(t, seat, MARNE);
    const infantry = await troop(t, seat, 'infantry', barracks);
    const other = await troop(t, seat, 'infantry', barracks);
    const target = await building(t, guest, PSKOV);
    await surveyRegion(t, seat, PSKOV);
    const origin = { kind: 'building', buildingId: barracks } as const;
    return { t, seat, guest, origin, infantry, other, target };
  };

  it('walks at half pace, and the preview says the hour it will arrive', async () => {
    const { t, seat, origin, infantry, other } = await setup();
    const args = {
      ...seat,
      origin,
      target: { kind: 'region', regionId: PSKOV },
      type: 'attack',
    } as const;
    const fed = (await t.query(api.movements.preview, { ...args, troopIds: [infantry] }))!;
    expect(fed.slow).toBe(false);
    await starve(t, seat);

    const hungry = (await t.query(api.movements.preview, { ...args, troopIds: [infantry] }))!;
    expect(hungry.slow).toBe(true);
    expect(hungry.minutes).toBeCloseTo(fed.minutes * 2);

    const { movementId } = await t.mutation(api.movements.attack, {
      ...seat,
      origin,
      troopIds: [other],
      target: args.target,
    });
    const row = (await t.run((ctx) => ctx.db.get(movementId)))!;
    expect(row.arrivesAt).toBe(hungry.arrivesAt);
    expect(row.arrivesAt - row.departedAt).toBeCloseTo(fed.minutes * 2 * 60_000);
  });

  it('is refused the order to capture, before and at the door', async () => {
    const { t, seat, origin, infantry, target } = await setup();
    const aim = { kind: 'building', buildingId: target } as const;
    const fed = await t.query(api.movements.previewCapture, {
      ...seat,
      origin,
      troopIds: [infantry],
      target: aim,
    });
    expect(fed).not.toBeNull();
    await starve(t, seat);

    await expect(
      t.mutation(api.movements.capture, { ...seat, origin, troopIds: [infantry], target: aim }),
    ).rejects.toThrow('CAPTURE_STARVING');
  });

  it('fights, then walks home without capturing, when it arrives hungry', async () => {
    const { t, seat, guest, infantry, target } = await setup();
    await starve(t, seat);

    await captureArrival(
      t,
      seat,
      { kind: 'building', buildingId: target },
      pointOfRegion(PSKOV),
      'RUS',
      [infantry],
    );

    expect(await capturesOf(t)).toEqual([]);
    expect(await noticesOf(t, seat, 'captureCancelled')).toMatchObject([
      { side: 'capturer', reason: 'starving' },
    ]);
    const [seen] = await noticesOf(t, guest, 'captureCancelled');
    expect(seen).toMatchObject({ side: 'defender' });
    /** L'adversaire ne lit pas la famine (ADR 0044). */
    expect(seen).not.toHaveProperty('reason');
    expect(await t.run((ctx) => ctx.db.query('movements').collect())).not.toEqual([]);
  });

  it('holds a due capture suspended, then takes the site when the food returns', async () => {
    const { t, seat, guest, infantry, target } = await setup();
    await captureArrival(
      t,
      seat,
      { kind: 'building', buildingId: target },
      pointOfRegion(PSKOV),
      'RUS',
      [infantry],
    );
    const [started] = await capturesOf(t);
    await starve(t, seat);

    await finish(t);
    const [held] = await capturesOf(t);
    expect(held).toMatchObject({ suspended: true, completesAt: started!.completesAt });
    expect((await t.run((ctx) => ctx.db.get(target)))!.playerId).toBe(
      (await playerOf(t, guest))._id,
    );
    expect((await t.query(api.view.playerView, seat)).captures).toMatchObject([
      { suspended: true },
    ]);

    await setFood(t, seat, 50_000);
    await t.mutation(internal.troops.resumeQueues, { playerId: (await playerOf(t, seat))._id });
    expect(await capturesOf(t)).toEqual([]);
    expect((await t.run((ctx) => ctx.db.get(target)))!.playerId).toBe(
      (await playerOf(t, seat))._id,
    );
    expect(await noticesOf(t, seat, 'captureSucceeded')).toHaveLength(1);
  });

  /** Suspendue, elle n'a plus d'horloge, mais son infanterie la tient encore : partie, elle lève. */
  it('is lifted when its infantry leaves while it is suspended', async () => {
    const { t, seat, guest, infantry, target } = await setup();
    await captureArrival(
      t,
      seat,
      { kind: 'building', buildingId: target },
      pointOfRegion(PSKOV),
      'RUS',
      [infantry],
    );
    await starve(t, seat);
    await finish(t);
    await t.run((ctx) => ctx.db.patch(infantry, { stationedAt: pointOfRegion(PRAHOVA) }));

    await reassess(t, seat.seasonId);

    const [lifted] = await capturesOf(t);
    expect(lifted).toMatchObject({ stoppedAt: expect.any(Number) });
    expect(lifted!.suspended).toBeUndefined();
    expect(await noticesOf(t, guest, 'captureCancelled')).toMatchObject([{ reason: 'left' }]);
  });

  it('keeps the full fuel round trip of an airdrop at its own pace', async () => {
    const { t, seat, origin, infantry } = await setup();
    await starve(t, seat);
    const preview = await t.query(api.movements.preview, {
      ...seat,
      origin,
      troopIds: [infantry],
      target: { kind: 'point', point: pointOfRegion(PSKOV) },
      type: 'march',
      roundTrip: true,
    });
    expect(preview!.slow).toBe(false);
  });

  it('keeps a delivery, like an airdrop, at its own pace in the preview', async () => {
    const { t, seat, origin, infantry } = await setup();
    await starve(t, seat);
    const preview = await t.query(api.movements.preview, {
      ...seat,
      origin,
      troopIds: [infantry],
      target: { kind: 'point', point: pointOfRegion(PSKOV) },
      type: 'march',
      delivery: true,
    });
    expect(preview!.slow).toBe(false);
  });

  /** Le repos du défenseur tient encore quand les vivres reviennent : elle attend sa fin. */
  it('waits out the defender’s rest window when the food returns inside it', async () => {
    const { t, seat, guest, infantry, target } = await setup();
    await captureArrival(
      t,
      seat,
      { kind: 'building', buildingId: target },
      pointOfRegion(PSKOV),
      'RUS',
      [infantry],
    );
    await starve(t, seat);
    await finish(t);
    const [held] = await capturesOf(t);
    const rest = { startMinutes: 17 * 60, endMinutes: 23 * 60 };
    await t.run((ctx) => ctx.db.patch(held!._id, { rest }));
    await setFood(t, seat, 50_000);

    await t.mutation(internal.troops.resumeQueues, { playerId: (await playerOf(t, seat))._id });

    const [waiting] = await capturesOf(t);
    expect(waiting!.suspended).toBeUndefined();
    expect(waiting!.completesAt).toBe(Date.UTC(2026, 8, 9, 23));
    expect((await t.run((ctx) => ctx.db.get(target)))!.playerId).toBe(
      (await playerOf(t, guest))._id,
    );
    await finish(t);
    expect((await t.run((ctx) => ctx.db.get(target)))!.playerId).toBe(
      (await playerOf(t, seat))._id,
    );
  });

  /** L'adversaire ne lit pas la famine : ni le champ, ni le motif de sa dépêche. */
  it('tells the defender neither the suspension nor the reason of a lifted capture', async () => {
    const { t, seat, guest, infantry, target } = await setup();
    await captureArrival(
      t,
      seat,
      { kind: 'building', buildingId: target },
      pointOfRegion(PSKOV),
      'RUS',
      [infantry],
    );
    await starve(t, seat);
    await finish(t);
    expect((await t.query(api.view.playerView, guest)).captures).toMatchObject([
      { side: 'defender', suspended: false },
    ]);

    await t.run((ctx) => ctx.db.patch(infantry, { stationedAt: pointOfRegion(PRAHOVA) }));
    await reassess(t, seat.seasonId);
    expect(await noticesOf(t, guest, 'captureCancelled')).toMatchObject([{ reason: 'left' }]);
  });

  it('takes no hunger into a blitz: its capture opens as usual', async () => {
    const { t, seat, infantry, target } = await setup();
    await starve(t, seat);
    await t.run((ctx) => ctx.db.patch(seat.seasonId, { mode: 'blitz' }));

    await captureArrival(
      t,
      seat,
      { kind: 'building', buildingId: target },
      pointOfRegion(PSKOV),
      'RUS',
      [infantry],
    );

    expect(await capturesOf(t)).toHaveLength(1);
  });
});
