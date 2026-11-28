import { v } from 'convex/values';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { internalMutation, mutation, query } from './_generated/server';
import type { MutationCtx, QueryCtx } from './_generated/server';
import {
  PROJECTION_BY_DOMAIN,
  TIERS_BY_ROLE,
  hasSiteSheet,
  projectionKeyOf,
  recruitRefusalOf,
  type FormingSite,
} from '../src/domain/troops';
import type { UnitDomain } from '../src/domain/troops';
import type { BuildingKey, UnitRole } from '../src/domain/ids';
import { levelOf, playerBuildings, withoutHqIn } from './buildingReads';
import { blitzRecruitRefusalOf, fundsAt } from '../src/domain/blitz';
import { modeOf } from '../src/domain/season-mode';
import { integrityOf } from '../src/domain/integrity';
import { fundsOf, isBlitz, occupiedBuildingIds, spendFunds } from './blitz';
import {
  BLITZ,
  COST_BY_ROLE,
  type Costs,
  MAX_QUEUED_BATCHES,
  nominalStrength,
  recruitmentCost,
} from './constants';
import { roleLockOf } from '../src/domain/research';
import { formedMinutes } from '../src/domain/level-speed';
import type { ResearchCard } from '../src/domain/ids';
import { fail } from './errors';
import { homeCountryOf, pointOfBuilding, regionFacts } from './regions';
import { credit, debit, economyOf, snapshotOf, settle } from './resources';
import {
  playerOf,
  playingSeason,
  requirePlayable,
  requireStarted,
  seasonStillPlays,
} from './seats';
import { UNIT_ROLE, UNIT_TIER } from './validators';
import { reassessDetection } from './movement/detection';
import { resumeCaptures } from './captures';

/** Derived from the domain table rather than written a second time: one key, one domain. */
const DOMAIN_OF_PROJECTION = new Map<BuildingKey, UnitDomain>(
  (Object.entries(PROJECTION_BY_DOMAIN) as ReadonlyArray<[UnitDomain, BuildingKey]>).map(
    ([domain, key]) => [key, domain],
  ),
);

/**
 * **A building as the formation rules read it, server side** (ADR 0047 §2): the holder's nation
 * as it stands now, and the national soil by geography — the region's country against the
 * holder's own, never the outpost a placement hangs from, which a capture keeps.
 */
const formingSiteOf = (
  building: Pick<Doc<'buildings'>, 'key' | 'regionId'>,
  player: Pick<Doc<'players'>, 'nation'>,
  mode: ReturnType<typeof modeOf>,
): FormingSite => {
  const home = homeCountryOf(player.nation ?? null);
  return {
    key: building.key,
    nation: player.nation ?? null,
    mode,
    onNationalSoil: home !== null && regionFacts(building.regionId)?.country === home,
  };
};

/**
 * What the production surface needs to know, and nothing more: it does not go through
 * `PlayerView`, which describes the board and has no reason to carry a cost grid.
 */
export const workshop = query({
  args: { token: v.string(), seasonId: v.id('seasons') },
  handler: async (ctx, { token, seasonId }) => {
    const { player, season } = await playerOf(ctx, token, seasonId);
    requireStarted(season);
    const now = Date.now();

    const buildings = await playerBuildings(ctx, player._id);
    const hqLevel = levelOf(buildings, 'hq');
    const troops = await troopsOf(ctx, player._id);
    const waiting = await recruitmentsOf(ctx, player._id);
    const economy = await economyOf(ctx, player._id, now, { mode: modeOf(season.mode) });

    const blitz = modeOf(season.mode) === 'blitz';
    /** La Blitz garde son catalogue : une marque par rôle, rien derrière une carte. */
    const researched = blitz ? null : (player.researched ?? []);
    const facilities = buildings
      .filter((building) =>
        blitz
          ? DOMAIN_OF_PROJECTION.has(building.key) || building.key === 'hq'
          : hasSiteSheet(formingSiteOf(building, player, 'mondiale')),
      )
      .map((building) => ({
        id: building._id,
        key: building.key,
        /** `null` : un bâtiment qui n'est pas un site de projection (la Levée en masse, ADR 0047),
         *  dont la fiche liste ce que `listsRole` dit, jamais le domaine d'un site qu'il n'est pas. */
        domain: DOMAIN_OF_PROJECTION.get(building.key) ?? (blitz ? ('land' as const) : null),
        level: building.level,
        regionId: building.regionId,
        regionName: regionFacts(building.regionId)?.name ?? building.regionId,
        queue: dateQueue(
          waiting.filter((batch) => batch.buildingId === building._id).sort(byRank),
          building,
          blitz,
          now,
        ),
      }));

    return {
      // The instant the queue was dated. Without it the client cannot tell a remaining time
      // from a countdown: `minutesLeft` is relative to this reading, and re-reading it as
      // "now" on every beat froze the queue's clock at its served value.
      loadedAt: now,
      /** La Blitz paie en fonds, une marque par rôle, sans palier : l'abaque le lit ici. */
      blitz,
      nation: player.nation ?? '?',
      hqLevel,
      maxQueue: MAX_QUEUED_BATCHES,
      troopsInService: troops.length,
      troopsQueued: waiting.length,
      steel: snapshotOf(economy, 'steel'),
      facilities,
      roster: roster(troops),
      grid: (Object.keys(COST_BY_ROLE) as ReadonlyArray<UnitRole>).map((role) => ({
        role,
        tiers: TIERS_BY_ROLE[role],
        producedBy: projectionKeyOf(role),
        unit: priced(role, 1, researched),
        unitTier2: TIERS_BY_ROLE[role] === 2 ? priced(role, 2, researched) : null,
      })),
    };
  },
});

export const recruit = mutation({
  args: {
    token: v.string(),
    seasonId: v.id('seasons'),
    buildingId: v.id('buildings'),
    role: UNIT_ROLE,
    tier: UNIT_TIER,
  },
  handler: async (ctx, { token, seasonId, buildingId, role, tier }) => {
    const { player, season } = await playerOf(ctx, token, seasonId);
    requirePlayable(player, season);

    const building = await ctx.db.get(buildingId);
    if (!building || building.playerId !== player._id) fail('UNKNOWN_BUILDING');
    if (modeOf(season.mode) === 'blitz') return recruitInBlitz(ctx, player, building, role);
    if (tier > TIERS_BY_ROLE[role]) fail('SINGLE_TIER_ROLE');

    /**
     * The queue counts against the bound, or it would be where a nation stores the army the
     * server cannot follow. Nothing serves the number: only the refusal says it.
     */
    const army =
      (await troopsOf(ctx, player._id)).length + (await recruitmentsOf(ctx, player._id)).length;
    const queue = await queueOf(ctx, buildingId);
    const now = Date.now();
    const cost = recruitmentCost(role, tier);
    const { stocks } = await economyOf(ctx, player._id, now, { mode: modeOf(season.mode) });
    const refusal = recruitRefusalOf(
      role,
      tier,
      {
        ...formingSiteOf(building, player, 'mondiale'),
        integrity: integrityOf(building, now),
      },
      {
        researched: player.researched ?? [],
        army,
        siteQueue: queue.length,
        costs: cost.costs,
        stocks,
      },
    );
    if (refusal !== null) {
      const { code, ...details } = refusal;
      fail(code, details);
    }

    await debit(ctx, player._id, cost.costs, now);

    const last = queue[queue.length - 1];
    const rank = last ? last.rank + 1 : 0;
    const recruitmentId = await ctx.db.insert('recruitments', {
      playerId: player._id,
      buildingId,
      role,
      tier,
      rank,
      finishesAt: null,
    });
    /**
     * Unconditional, because `startLanes` is idempotent on a queue already running: what it also
     * picks up is a head a famine left undated (D3). A player who orders again after feeding his
     * nation should not have to wait for a second event to restart the line.
     */
    await startLanes(ctx, buildingId, now);
    return { cost, rank, recruitmentId };
  },
});

/**
 * **Recruter en Blitz** : dans un bâtiment de production qu'on tient, payé en fonds, une marque
 * par rôle, sans palier ni plafond affiché. Le refus est celui que la modale lit
 * (`blitzRecruitRefusalOf`).
 */
async function recruitInBlitz(
  ctx: MutationCtx,
  player: Doc<'players'>,
  building: Doc<'buildings'>,
  role: UnitRole,
) {
  const now = Date.now();
  const troops =
    (await troopsOf(ctx, player._id)).length + (await recruitmentsOf(ctx, player._id)).length;
  const funds = fundsAt(await fundsOf(ctx, player, now), now);
  const queue = await queueOf(ctx, building._id);
  const occupied =
    queue.length > 0 || (await occupiedBuildingIds(ctx, player._id, [])).has(building._id);
  const refusal = blitzRecruitRefusalOf({ site: building.key, role, funds, troops, occupied });
  if (refusal !== null) {
    fail(refusal, { needed: BLITZ.rolePrice[role], held: Math.floor(funds), found: building.key });
  }
  await spendFunds(ctx, player._id, BLITZ.rolePrice[role], now);
  const recruitmentId = await ctx.db.insert('recruitments', {
    playerId: player._id,
    buildingId: building._id,
    role,
    tier: 1,
    rank: 0,
    finishesAt: null,
  });
  await startLanes(ctx, building._id, now);
  return { cost: { costs: {} as Costs, minutes: BLITZ.recruitMinutes }, rank: 0, recruitmentId };
}

/**
 * Only what has not started gets refunded. A running batch has already consumed the line's
 * time, and cancelling it midway would open a free round trip between matter and time.
 */
export const cancel = mutation({
  args: { token: v.string(), seasonId: v.id('seasons'), recruitmentId: v.id('recruitments') },
  handler: async (ctx, { token, seasonId, recruitmentId }) => {
    const { player, season } = await playerOf(ctx, token, seasonId);
    requirePlayable(player, season);
    const batch = await ctx.db.get(recruitmentId);
    if (!batch || batch.playerId !== player._id) fail('UNKNOWN_BATCH');
    if (batch.finishesAt !== null || batch.frozenMs !== undefined) fail('BATCH_ALREADY_STARTED');

    const cost = recruitmentCost(batch.role, batch.tier);
    await credit(ctx, player._id, cost.costs, Date.now());
    await ctx.db.delete(recruitmentId);
    return { refunded: cost };
  },
});

/**
 * A finished batch **is** a troop — never a counter that goes up (ADR 0014). It is attached to
 * the building that formed it; if that building is gone by then, it comes home rather than
 * arriving nowhere.
 */
export const deliver = internalMutation({
  args: { recruitmentId: v.id('recruitments') },
  handler: async (ctx, { recruitmentId }) => {
    const batch = await ctx.db.get(recruitmentId);
    if (!batch) return;
    /** Un rendez-vous que la file a quitté : figée (une frappe, son QG tombé), elle ne livre qu'à
     *  son réveil ; réveillée, à sa date neuve, pas à l'ancienne restée au planning. */
    if (batch.frozenMs !== undefined) return;
    if (batch.finishesAt === null || batch.finishesAt > Date.now()) return;
    const season = await playingSeason(ctx, batch.playerId);
    if (season === null) return;

    /** The hours of the queue were eaten by the army as it stood: settle them before the new
     *  mouth is counted, or its upkeep is charged backwards over the whole formation. */
    await settle(ctx, batch.playerId, Date.now());
    const strength = nominalStrength(batch.role, batch.tier);
    const station = await ctx.db.get(batch.buildingId);
    /** Ne relit pas l'atout (ADR 0047 §2) : rien ne peut le changer hors capture, et la capture
     *  vide déjà la file (`releaseBuilding`). */
    /** **Une unité par bâtiment** (U6) : une des miennes y est entrée pendant la formation, la
     *  recrue sort se poser à sa porte, comme une seconde marche (`movements.arrive`). */
    const door =
      station !== null &&
      modeOf(season.mode) === 'blitz' &&
      (await occupiedBuildingIds(ctx, batch.playerId, [])).has(station._id)
        ? pointOfBuilding(station)
        : null;
    await ctx.db.insert('troops', {
      seasonId: season._id,
      playerId: batch.playerId,
      role: batch.role,
      tier: batch.tier,
      nominalStrength: strength,
      currentStrength: strength,
      stationedAt:
        door !== null ? { lon: door[0], lat: door[1] } : station ? batch.buildingId : null,
    });
    /** The site travels with the delivery, `null` when it was razed while the batch formed —
     *  the company comes home rather than dying for it, and the dispatch has to say which. */
    await ctx.db.insert('notices', {
      playerId: batch.playerId,
      at: Date.now(),
      kind: 'recruitmentDelivered',
      role: batch.role,
      site: station === null ? null : { building: station.key, regionId: station.regionId },
    });
    await ctx.db.delete(recruitmentId);
    /** Une troupe neuve est un détecteur de plus, à son joueur seul. */
    await reassessDetection(ctx, season._id, Date.now(), batch.playerId);
    await startLanes(ctx, batch.buildingId, Date.now());
  },
});

/**
 * **The queues, restarted where hunger left them.** Called from the one place a stock is banked
 * (`resources.ts`), on the events that can end a famine and on no clock at all: a farm going up,
 * a lot refunded, an army that shrank. It re-reads the economy rather than trusting the caller,
 * so a wake-up that finds the player still hungry does nothing and says nothing.
 *
 * One pass over the buildings that hold an undated head — `startLanes` is idempotent, so a queue
 * already running is left exactly as it is.
 */
export const resumeQueues = internalMutation({
  args: { playerId: v.id('players') },
  handler: async (ctx, { playerId }) => {
    if (!(await seasonStillPlays(ctx, playerId))) return;
    const now = Date.now();
    if ((await economyOf(ctx, playerId, now)).starving) return;
    await resumeCaptures(ctx, playerId, now);
    const waiting = await recruitmentsOf(ctx, playerId);
    for (const buildingId of new Set(waiting.map((batch) => batch.buildingId))) {
      await startLanes(ctx, buildingId, now);
    }
  },
});

export async function troopsOf(
  ctx: QueryCtx,
  playerId: Id<'players'>,
): Promise<Array<Doc<'troops'>>> {
  return ctx.db
    .query('troops')
    .withIndex('byPlayer', (q) => q.eq('playerId', playerId))
    .collect();
}

/**
 * A queue advances on its own, rest window included: the window forbids a movement from
 * *arriving*, it stops neither constructions nor production.
 *
 * One queue per building, so a delivery only ever wakes its own line — two barracks never
 * wait on each other.
 */
export async function startLanes(
  ctx: MutationCtx,
  buildingId: Id<'buildings'>,
  now: number,
): Promise<void> {
  const queue = await queueOf(ctx, buildingId);
  const head = queue[0];
  if (!head) return;

  const player = await ctx.db.get(head.playerId);
  const blitz = player !== null && (await isBlitz(ctx, player.seasonId));
  const building = await ctx.db.get(buildingId);
  const idle = queue.slice(0, 1).filter((batch) => batch.finishesAt === null);
  if (idle.length === 0) return;
  /**
   * **A hungry nation forms nothing** (`consommation-continue.md` D3). The queue *stops*, it is
   * never cancelled: the batch keeps its rank and its matter, it simply is not dated, and
   * `resumeQueues` dates it the moment the food comes back. Nothing dies of a famine — rule 3
   * of the project — so this is the whole of what hunger does, and it is meant to be felt at
   * once rather than discovered later.
   *
   * A batch **already** dated runs to its end: its time was bought before the reserve ran out,
   * and taking it back would be an attrition on the queue by another name.
   */
  if ((await economyOf(ctx, head.playerId, now)).starving) return;
  /** **Une caserne désactivée ne forme rien** (ADR 0046 §6), de la même façon : la file attend, et
   *  `restoreAfterDisabling` la réveille à son retour. Sans QG non plus (ADR 0048 §2), jusqu'à sa
   *  relève. */
  if (building !== null && integrityOf(building, now) === 'disabled') return;
  if (player !== null && withoutHqIn(player, await playerBuildings(ctx, player._id))) return;

  for (const batch of idle) {
    /** Daté au départ, au niveau du site d'alors : une élévation plus tard ne le redate pas, le
     *  gain vaut pour la suite (ADR 0031). Un lot figé reprend de ce qu'il lui restait. */
    const ms = batch.frozenMs ?? trainingMinutes(batch, building, blitz) * 60_000;
    const finishesAt = now + ms;
    await ctx.db.patch(batch._id, { finishesAt, frozenMs: undefined });
    await ctx.scheduler.runAt(finishesAt, internal.troops.deliver, { recruitmentId: batch._id });
  }
}

/**
 * **La file d'un bâtiment qu'on vient de désactiver se fige** (ADR 0046 §6) : le lot en cours perd
 * sa date et garde ce qu'il lui restait, le même état qu'une file que la faim n'a pas datée. Son
 * rendez-vous de livraison, resté au planning, s'écarte de lui-même (`deliver`).
 */
export async function freezeQueue(
  ctx: MutationCtx,
  buildingId: Id<'buildings'>,
  now: number,
): Promise<void> {
  const [head] = await queueOf(ctx, buildingId);
  if (head === undefined || head.finishesAt === null) return;
  await ctx.db.patch(head._id, { finishesAt: null, frozenMs: Math.max(0, head.finishesAt - now) });
}

/** Toutes les files d'un joueur d'un coup : seule une tête de file est datée, elle seule se fige. */
export async function freezeQueues(
  ctx: MutationCtx,
  playerId: Id<'players'>,
  now: number,
): Promise<void> {
  for (const batch of await recruitmentsOf(ctx, playerId))
    if (batch.finishesAt !== null)
      await ctx.db.patch(batch._id, {
        finishesAt: null,
        frozenMs: Math.max(0, batch.finishesAt - now),
      });
}

/** **Un niveau accélère** (ADR 0031) : la durée du barème, raccourcie au niveau du site de
 *  projection du rôle ; l'infanterie levée ailleurs forme au niveau 1 (`formedMinutes`, ADR 0047).
 *  La Blitz forme en `BLITZ.recruitMinutes`, sans niveau. */
const trainingMinutes = (
  batch: Doc<'recruitments'>,
  building: Doc<'buildings'> | null,
  blitz: boolean,
): number =>
  blitz
    ? BLITZ.recruitMinutes
    : formedMinutes(
        recruitmentCost(batch.role, batch.tier).minutes,
        building?.key ?? projectionKeyOf(batch.role),
        batch.role,
        building?.level ?? 1,
      );

async function queueOf(
  ctx: QueryCtx,
  buildingId: Id<'buildings'>,
): Promise<Array<Doc<'recruitments'>>> {
  const batches = await ctx.db
    .query('recruitments')
    .withIndex('byBuilding', (q) => q.eq('buildingId', buildingId))
    .collect();
  return batches.sort(byRank);
}

export async function recruitmentsOf(
  ctx: QueryCtx,
  playerId: Id<'players'>,
): Promise<Array<Doc<'recruitments'>>> {
  return ctx.db
    .query('recruitments')
    .withIndex('byPlayer', (q) => q.eq('playerId', playerId))
    .collect();
}

const byRank = (a: Doc<'recruitments'>, b: Doc<'recruitments'>): number => a.rank - b.rank;

/** `researched: null` en Blitz : rien n'y est tenu par une carte. */
const priced = (role: UnitRole, tier: 1 | 2, researched: ReadonlyArray<ResearchCard> | null) => ({
  ...recruitmentCost(role, tier),
  strength: nominalStrength(role, tier),
  /** La carte qui manque pour le former, servie : la pièce la dit, le serveur la refuse. */
  lockedBy: researched === null ? null : roleLockOf(role, tier, researched),
});

/**
 * A waiting batch's due time is derived from the ones ahead of it in **its own** queue:
 * nothing is dated in the database until a batch has started, otherwise every cancellation
 * would re-date everything behind it.
 */
function dateQueue(
  queue: ReadonlyArray<Doc<'recruitments'>>,
  building: Doc<'buildings'>,
  /** En Blitz une recrue sort en `BLITZ.recruitMinutes`, sans marque. */
  blitz: boolean,
  now: number,
) {
  let free = now;
  return queue.map((batch) => {
    const minutes = trainingMinutes(batch, building, blitz);
    /** **Figé** (son site désactivé, son QG tombé) : il garde son reste, et ne s'annule plus. */
    const frozen = batch.frozenMs !== undefined;
    const finishesAt = batch.finishesAt ?? free + (batch.frozenMs ?? minutes * 60_000);
    free = finishesAt;
    return {
      id: batch._id,
      role: batch.role,
      tier: batch.tier,
      strength: nominalStrength(batch.role, batch.tier),
      started: batch.finishesAt !== null || frozen,
      ...(frozen ? { frozen: true as const } : {}),
      minutes,
      minutesLeft: Math.max(0, (finishesAt - now) / 60_000),
    };
  });
}

/** What the workshop shows above each role: how many stand, by equipment tier. */
function roster(troops: ReadonlyArray<Doc<'troops'>>) {
  const counts = new Map<string, { role: UnitRole; tier: 1 | 2; count: number }>();
  for (const troop of troops) {
    const key = `${troop.role}-${troop.tier}`;
    const seen = counts.get(key);
    if (seen) seen.count += 1;
    else counts.set(key, { role: troop.role, tier: troop.tier, count: 1 });
  }
  return [...counts.values()];
}
