import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { boot, HOUR, MIDDAY, pass, type Bench } from './bot.fixture';
import { pointOfRegion } from './regions';
import { foundSeat, joinSeat, placeHq, seatIn, unclocked, type Seat } from './seats.fixture';
import { playerViewOf } from '../src/domain/server-view';

const NO_REST = { startMinutes: 0, endMinutes: 0 };
const playerOf = (t: Bench, seat: Seat) => t.run((ctx) => seatIn(ctx, seat));

/** Son QG à lui, debout : jamais celui qu'un autre tient. */
const ownHq = async (t: Bench, seat: Seat) => {
  const player = await playerOf(t, seat);
  return t.run(async (ctx) =>
    (
      await ctx.db
        .query('buildings')
        .withIndex('byPlayer', (q) => q.eq('playerId', player._id))
        .collect()
    ).find((held) => held.key === 'hq' && held.capturedAt === undefined),
  );
};

/**
 * **Le QG tombe** : une colonne du capteur arrive sur un QG vide de sa garnison (sortie au loin, sans
 * quoi elle le défendrait), et la capture aboutit. Le capteur est nourri : une capture affamée n'aboutit pas.
 */
async function fallOf(t: Bench, capturer: Seat, hq: Doc<'buildings'>): Promise<number> {
  const taker = await playerOf(t, capturer);
  const to = pointOfRegion(hq.regionId);
  await t.run(async (ctx) => {
    for (const troop of await ctx.db
      .query('troops')
      .withIndex('byPlayer', (q) => q.eq('playerId', hq.playerId))
      .collect())
      if (troop.stationedAt === hq._id)
        await ctx.db.patch(troop._id, { stationedAt: { lon: to.lon + 2, lat: to.lat } });
    for (const row of await ctx.db
      .query('resources')
      .withIndex('byPlayer', (q) => q.eq('playerId', taker._id))
      .collect())
      if (row.key === 'food') await ctx.db.patch(row._id, { stock: 5000, updatedAt: Date.now() });
  });
  const movementId: Id<'movements'> = await t.run(async (ctx) => {
    const troopId = await ctx.db.insert('troops', {
      seasonId: taker.seasonId,
      playerId: taker._id,
      role: 'infantry',
      tier: 1,
      nominalStrength: 50,
      currentStrength: 50,
      stationedAt: null,
    });
    return ctx.db.insert('movements', {
      seasonId: taker.seasonId,
      playerId: taker._id,
      type: 'attack',
      fromBuildingId: null,
      target: { kind: 'building', buildingId: hq._id },
      from: { lon: to.lon - 1, lat: to.lat },
      to,
      hostCountry: 'RUS',
      points: [{ lon: to.lon - 1, lat: to.lat }, to],
      legs: [{ medium: 'land', distanceUnits: 1 }],
      distanceUnits: 1,
      costUnits: 1,
      troopIds: [troopId],
      departedAt: Date.now() - HOUR,
      arrivesAt: Date.now(),
      capture: { kind: 'building', buildingId: hq._id },
    });
  });
  await t.mutation(internal.movements.arrive, { movementId });
  const capture = (await t.run((ctx) => ctx.db.query('captures').collect())).find(
    (one) => one.target.kind === 'building' && one.target.buildingId === hq._id,
  )!;
  vi.setSystemTime(capture.completesAt);
  await t.mutation(internal.captures.complete, {
    captureId: capture._id,
    expectedAt: capture.completesAt,
  });
  await t.finishInProgressScheduledFunctions();
  return capture.completesAt;
}

describe('un bot dont le QG tombe le relève, chute après chute (#740, ADR 0048)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(MIDDAY);
  });
  afterEach(() => vi.useRealTimers());

  it("n'essaie rien pendant la vacance, relève à l'ouverture sur son sol, et recommence à la chute suivante", async () => {
    const t = boot();
    const { seat: capturer, code } = await foundSeat(t, 'Pierre', 0.5);
    const bot = await joinSeat(t, code, 'Bot');
    for (const [who, nation] of [
      [capturer, 'france'],
      [bot, 'ussr'],
    ] as const) {
      await t.mutation(api.players.reserveNation, { ...who, nation });
      await t.mutation(api.players.declareReady, { ...who, ready: true });
    }
    await t.mutation(api.seasons.launch, capturer);
    await unclocked(t);
    await placeHq(t, capturer);
    for (const who of [capturer, bot]) {
      const player = await playerOf(t, who);
      await t.run((ctx) => ctx.db.patch(player._id, { restWindow: NO_REST }));
    }

    const refused: string[] = [];
    await pass(t, bot, refused);
    let hq = (await ownHq(t, bot))!;
    expect(hq).toBeDefined();

    for (let fall = 0; fall < 2; fall += 1) {
      const fellAt = await fallOf(t, capturer, hq);
      expect(await ownHq(t, bot)).toBeNull();
      // La vacance : ni relève refusée, ni pose ni lot que le gel retiendrait.
      const waiting: string[] = [];
      while (Date.now() + HOUR < fellAt + 12 * HOUR) {
        vi.advanceTimersByTime(HOUR);
        await t.finishInProgressScheduledFunctions();
        await pass(t, bot, refused, waiting);
      }
      expect(
        waiting.filter((fn) => fn.startsWith('constructions') || fn === 'troops.recruit'),
      ).toEqual([]);

      vi.setSystemTime(fellAt + 12 * HOUR);
      await t.finishInProgressScheduledFunctions();
      const opening: string[] = [];
      await pass(t, bot, refused, opening);
      expect(opening).toContain('constructions.start');
      const raised = (await ownHq(t, bot))!;
      expect(raised).toMatchObject({ level: 1 });
      expect(raised._id).not.toBe(hq._id);
      /** Moscou (RUS-2365) tenue par le preneur, la région libre la plus proche ; puis, celle-ci
       *  tenue à son tour, la suivante. */
      expect(raised.regionId).toBe(['RUS-2364', 'RUS-2368'][fall]);
      expect(playerViewOf(await t.query(api.view.playerView, bot)).me.hqFellAt).toBeNull();
      hq = raised;
    }
    expect(refused).toEqual([]);
  }, 60_000);
});
