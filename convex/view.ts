import { v } from 'convex/values';
import { surveyedOutposts, surveysWithInstallations } from './surveys';
import { query } from './_generated/server';
import { foundationMinutes, worksMinutes } from '../src/domain/level-speed';
import { DEFAULT_HQ_CAPTURE_HOURS } from '../src/domain/operation-order';
import {
  dakarSparedAt,
  heldSinceOf,
  holdsPoint,
  pointsView,
  seasonPoints,
} from './strategicPoints';
import { slotsTaken } from './movement/orders';
import { onMission } from './movement/course';
import { RACE_HOLD_HOURS } from '../src/domain/strategic-points';
import { firesIndirect } from '../src/domain/indirect-fire';
import { batteryReadyAt } from './movement/bombard';
import type { QueryCtx } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import { emptyLoad } from '../src/domain/logistics';
import { pathLengthKm, pointsAhead, type LonLat } from '../src/domain/geo';
import { distanceProgressAt, timeShareAt, type MarchingForce } from '../src/domain/interception';
import { seenSegment } from '../src/domain/sighting-segment';
import { servedWindow, windowsOf, type SightWindow } from '../src/domain/sighting-windows';
import { effectiveSpecialty, isStanding, type OutpostReach } from '../src/domain/outposts';
import {
  canonicalBuildingKey,
  isOutpostWork,
  BUILDINGS,
  RESEARCH_CARDS,
  RESOURCES,
  type BuildCostKey,
  type BuildingKey,
  type ResearchCard,
  type UnitRole,
} from '../src/domain/ids';
import { outputShareOf } from '../src/domain/economy';
import { carryCapacityOf, inService } from '../src/domain/loot';
import { integrityOf, restoresAtOf } from '../src/domain/integrity';
import { isNation, nationInk } from '../src/domain/nations';
import { movementSlots } from '../src/domain/movement-orders';
import {
  NOTICES_SERVED,
  stackOf,
  type CombatTally,
  type Composition,
  type Faced,
  type ForceKind,
  type TroopStation,
} from '../src/domain/player-view';
import {
  buildingCostKey,
  cappedByHq,
  levelOf,
  playerBuildings,
  queueOf,
  totalLevelOf,
} from './buildingReads';
import { siegesOf, siegeTargetsOf } from './buildings';
import { besieged, workStarted } from '../src/domain/construction';
import {
  FOUNDER_ABSENCE_NOTICE_HOURS,
  MAX_PLAYERS,
  PRESS_EDITION_HOURS,
  STORAGE_CAP_PER_LEVEL,
  buildCost,
  respecialtyBill,
  buildMinutes,
  OUTPOST_MAX_LEVEL,
  depotCapacity,
  CARRY_CAPACITY_BY_ROLE,
  LAST_KNOWN_HOURS,
  isCommanded,
  type Costs,
  FACTORY_LINES,
  LINE_KEYS,
} from './constants';
import { engagementsOf } from './combat';
import { isReached, sitesOf, type Site, type Sites } from './sites';
import { movementsOf, outpostsOf, pointOf, isServed } from './movement/forces';
import { seenForceOf } from './movement/detection';
import { groundOf, linkedOn } from './holding';
import { destinationOf, regionNameAt } from './placeNames';
import { restHoldOf } from './movement/rest';
import {
  capitalRegionOf,
  foundationOwedBy,
  pointOfBuilding,
  homeCountryOf,
  regionFacts,
  regionOfOutpost,
} from './regions';
import { anchorOf, isAnchored } from './upkeep';
import { bakuGainOf, suppliesOf } from '../src/domain/supplies';
import { coastAtPoint, GRID_STEP_KM, groundAtPoint, hostAtPoint, landAtPoint } from './routes';
import { OUTLOOK_HOURS, economyOf, maxOrderOf, snapshotAll, type Economy } from './resources';
import { concludeOpensAt, concludeRefusal, founderOf, lastSeenOf } from './seasons';
import { belligerentOf, everySeatOf, isAtWar, regularSeats } from './seats';
import { modeOf } from '../src/domain/season-mode';
import { buildingLockOf, lineLockOf } from '../src/domain/research';
import { theatreById, theatreCenter } from '../src/domain/theatres';
import { seasonObjectives } from './objectives';
import { readMarksOf } from './readMarks';
import { recruitmentsOf, troopsOf } from './troops';
import { cargoTotal, lootPointsOf, movementCargoLoads, stationedCargoGroups } from './cargo';
import { asWounded, fundsOf, ownedTroopsOnSite } from './blitz';
import { fundsAt, mendPlan } from '../src/domain/blitz';

/** La clé d'une ligne de file telle que l'écran la lit : un `depot` historique reprend son nom
 *  canonique, une élévation d'avant-poste garde le sien — elle n'est pas un bâtiment. */
const workKey = (building: BuildCostKey): BuildCostKey =>
  isOutpostWork(building) ? building : canonicalBuildingKey(building);

/** **Le métier qu'une ligne d'avant-poste donne au point** — choisi à l'élévation au niveau 2, ou
 *  cible d'un changement —, et si c'est un changement : la file, le bandeau et la fiche le disent
 *  dès la mise en file, pas seulement à la fin du chantier. */
const specialtyOfWork = (entry: Doc<'constructions'>) => ({
  specialty: entry.specialty ?? null,
  respecialize: entry.respecialize === true,
});

/** What a set of engaged troops amounts to, in men and machines (ADR 0014) — one count for the
 *  account and for the replay, so the two cannot disagree. */
export const tallyOf = (rows: Doc<'engagements'>['troops']): CombatTally => ({
  troops: rows.length,
  lost: rows.reduce((sum, troop) => sum + (troop.strengthBefore - troop.strengthAfter), 0),
  routed: rows.filter((troop) => troop.state === 'routed').length,
  destroyed: rows.filter((troop) => troop.state === 'destroyed').length,
  dry: rows.filter((troop) => troop.dry === true).length,
});

/** A side by role and mark, in the order the replay stands them. */
export const kindsOf = (rows: Doc<'engagements'>['troops']): ForceKind[] =>
  [...new Set(rows.map((troop) => `${troop.role}:${troop.tier}`))].sort().map((kind) => {
    const of = rows.filter((troop) => `${troop.role}:${troop.tier}` === kind);
    return {
      role: of[0]!.role,
      tier: of[0]!.tier,
      strength: of.reduce((sum, troop) => sum + troop.strengthBefore, 0),
      ...tallyOf(of),
    };
  });

/** **Le milieu d'un combat** (#324), que les deux camps ont vu : `groundOf` sur son point. */
export const seaOf = (point: { readonly lon: number; readonly lat: number }) =>
  groundAtPoint([point.lon, point.lat]) === 'land' ? {} : { atSea: true as const };

/**
 * **Au feu, on voit l'ennemi** (F1) — ce que `side` a eu en face. Rien sur un engagement d'avant
 * le lot, et rien pour la cible d'un bombardement : elle ne voit pas d'où vient le coup.
 */
export function facedOf(
  engagement: Doc<'engagements'>,
  side: 'attacker' | 'defender',
): { faced?: Faced } {
  if (engagement.nations === undefined) return {};
  if (engagement.cause === 'bombardment' && side === 'defender') return {};
  const other = side === 'attacker' ? 'defender' : 'attacker';
  return {
    faced: {
      nation: engagement.nations[other],
      forces: kindsOf(engagement.troops.filter((troop) => troop.side === other)),
    },
  };
}

export const playerView = query({
  args: { token: v.string(), seasonId: v.id('seasons') },
  handler: (ctx, { token, seasonId }) => viewOf(ctx, token, seasonId),
});

/**
 * **Où la carte s'ouvre** : le centre du théâtre en Blitz, la capitale de 1940 ailleurs. Distinct
 * de `capitalPoint`, qui reste la capitale pour le repli « chez soi » — en Blitz le quartier
 * général sera posé par le générateur, pas sur le sol national.
 */
function openingPointOf(season: Doc<'seasons'>, nation: string | null): LonLat | null {
  const theatre = season.theatre === undefined ? null : theatreById(season.theatre);
  if (modeOf(season.mode) === 'blitz' && theatre !== null) return theatreCenter(theatre);
  return capitalPointOf(nation);
}

function capitalPointOf(nation: string | null): LonLat | null {
  return isNation(nation) ? (regionFacts(capitalRegionOf(nation))?.point ?? null) : null;
}

/**
 * **La vue d'un joueur, en fonction.** `playerView` n'est plus qu'une porte : l'export de la
 * saison de référence (`dev.snapshot`) sert exactement ce que le plateau reçoit, et il le sert en
 * appelant ceci plutôt qu'en recopiant une projection. Une copie aurait divergé au premier champ
 * ajouté, et l'état de référence aurait recommencé à décrire un jeu qui n'existe plus — la panne
 * même que l'ancien simulateur laissait derrière lui.
 */
export async function viewOf(ctx: QueryCtx, token: string, seasonId: Id<'seasons'>) {
  const { player, season } = await belligerentOf(ctx, token, seasonId);
  const now = Date.now();

  const troops = await troopsOf(ctx, player._id);
  const outposts = await outpostsOf(ctx, player._id);
  const buildings = await playerBuildings(ctx, player._id);
  const blitz = modeOf(season.mode) === 'blitz';
  /** The ground a player may build on (`groundOf`, ADR 0020 §1) — not the map, what he may act
   *  on — and **its colour**, by region because that is where he reads it: a site's modal, a
   *  chain's column and the "to do now" card ask the same question of the same region. The
   *  colour is the one the last colour change recorded (`linkedOn`, #144), the truth when that
   *  record cannot answer; the economy below reads the very same map. */
  const carrying = groundOf(player, blitz, buildings, outposts, now);
  const held = await linkedOn(ctx, player, carrying, now);
  const points = await seasonPoints(ctx, season._id);
  const narvik = await holdsPoint(ctx, player, 'narvik', points);
  const economy = await economyOf(ctx, player._id, now, {
    troops,
    outposts,
    held,
    holdsNarvik: narvik,
    mode: modeOf(season.mode),
    buildings,
  });
  const hqLevel = levelOf(buildings, 'hq');
  /** **Ce qu'un chantier durera, au niveau du QG** (ADR 0031) : la durée que `runHead` datera. */
  const worksMinutesAt = (key: Parameters<typeof buildMinutes>[0], level: number) =>
    worksMinutes(key, level, hqLevel);
  /** Every site of his and what is left on it, read by the one function both doors of the
   *  placement rule read (`convex/sites.ts`). */
  const sites = await sitesOf(ctx, player, { buildings });
  const queue = await queueOf(ctx, player._id);
  /** The first dated entry is the one the banner counts down; the others wait in
   *  `constructionQueue`. */
  const construction = queue.find(workStarted) ?? null;

  const recruiting = await recruitmentsOf(ctx, player._id);

  /** Le refus de démantèlement sous capture, servi comme `serving` : la même lecture que la
   *  mutation (`siegeTargetsOf`, `besieged`). */
  const sieges = await siegesOf(ctx, player._id);
  const outpostRows = await Promise.all(
    outposts.map(async (outpost) => ({
      outpost,
      serving: await isServed(ctx, outpost._id),
      underSiege: besieged(sieges, siegeTargetsOf(outpost, buildings)),
    })),
  );
  const movements = await movementsOf(ctx, player._id);
  const surveys = await surveysWithInstallations(ctx, player._id);
  /** **Les avant-postes étrangers relevés** (ADR 0039 §3) : ce que la ligne garde, rien de la
   *  ligne vivante. */
  const surveyedOutpostRows = surveyedOutposts(surveys).map((outpost) => ({
    id: outpost.outpostId as string,
    regionId: outpost.regionId,
    point: [outpost.point.lon, outpost.point.lat] as LonLat,
    hostCountry: outpost.hostCountry,
  }));
  const surveyed = surveys.flatMap((survey) =>
    (survey.installations ?? []).map((installation) => ({
      id: installation.buildingId,
      key: canonicalBuildingKey(installation.key),
      regionId: survey.regionId,
      point: pointOfBuilding(installation),
    })),
  );
  /** **Mes scellés** (#279) : ce que j'ai mis hors service, lu dans mes propres rapports — jamais
   *  dans l'état du site, que le relevé ne sert pas. Les seuls encore hors service. */
  const sealedUntil = new Map<string, number>();
  for (const report of await ctx.db
    .query('plunderReports')
    .withIndex('byAttackerSealed', (q) => q.eq('attackerId', player._id).gte('disabledUntil', now))
    .collect())
    if (!inService(report.disabledUntil, now))
      sealedUntil.set(
        report.buildingId,
        Math.max(report.disabledUntil, sealedUntil.get(report.buildingId) ?? 0),
      );
  /** **Dakar** : ce que le pillage d'un entrepôt de son teneur laisse par ressource, de la fonction
   *  même que le serveur applique (`sparedPerResourceOf`). Absent quand c'est le plancher commun. */
  const surveyedInstallations = await Promise.all(
    surveyed.map(async (installation) => {
      const row =
        installation.key === 'warehouse'
          ? await ctx.db.get(installation.id as Id<'buildings'>)
          : null;
      const spared = row === null ? null : await dakarSparedAt(ctx, row);
      const sealed = sealedUntil.get(installation.id);
      return {
        ...installation,
        ...(spared !== null && { spared }),
        ...(sealed !== undefined && { sealedUntil: sealed }),
      };
    }),
  );
  const lootSightings = await ctx.db
    .query('lootCrateSightings')
    .withIndex('byPlayer', (q) => q.eq('playerId', player._id))
    .collect();
  /** The very set the settlement priced a moment ago (`economyOf`), not a second reading of
   *  "who is far from home": one arbitration, one answer. */
  const unsupplied = new Set<string>(economy.upkeep.unsuppliedTroopIds);
  /** **Bakou** : ses moteurs à l'arrêt, hors ancre, reprennent un cran de plein toutes les 12 h
   *  (`toppedUp`, qui règle le même gain avant tout ordre). */
  const bakuSince = blitz ? null : await heldSinceOf(ctx, player, 'baku', points);
  const halifax = !blitz && (await holdsPoint(ctx, player, 'halifax', points));
  const slots = await slotsTaken(ctx, player, movements, troops, points);
  const marching = new Set<string>(movements.flatMap((movement) => movement.troopIds));
  const bakuGain = (troop: Doc<'troops'>) =>
    bakuGainOf(
      { ...troop, createdAt: troop._creationTime },
      {
        heldSince: bakuSince,
        marching: marching.has(troop._id),
        anchored: economy.upkeep.storeOf[troop._id] !== undefined,
      },
      now,
    );
  /** **Rangoun** : ses tournées ne se relèvent qu'à mi-portée (`detectionBoard`). */
  const rangoon = !blitz && (await holdsPoint(ctx, player, 'rangoon', points));
  const depotOf = (troopId: Id<'troops'>): Id<'outposts'> | null => {
    const store = economy.upkeep.storeOf[troopId];
    return store === undefined || store === 'board' ? null : store;
  };
  const funds = blitz ? await fundsServed(ctx, player, season.concludedAt ?? null, now) : null;
  const headquarters = buildings.find((building) => building.key === 'hq');
  const hqPoint = headquarters === undefined ? null : pointOfBuilding(headquarters);
  /** Le soin de la Blitz se lit sur la même règle que le travail qui l'applique (`blitz.mend`). */
  const mending = new Set<string>(
    funds === null
      ? []
      : mendPlan((await ownedTroopsOnSite(ctx, player._id)).map(asWounded), funds.stock).map(
          (step) => step.troop.id,
        ),
  );

  /**
   * A troop attached to a building that no longer stands **comes home** — it is not lost,
   * and it is not re-hung on the headquarters (ADR 0014, rule 3 of the project). The move is
   * resolved on reading rather than written back: a query cannot write, and a row pointing at
   * a razed building means exactly "at home" until something else moves it.
   */
  const standing = new Set<string>(buildings.map((building) => building._id));
  const garrisoned = new Set<string>(outposts.map((outpost) => outpost._id));
  /**
   * The address, in the shape the screen reads (ADR 0019 §1). A point keeps its coordinates and
   * gains the country hosting it: the client holds no geometry and could not name the place a
   * column was left in otherwise.
   */
  const stationOfAddress = (address: (typeof troops)[number]['stationedAt']): TroopStation => {
    if (address === null) return { kind: 'home' };
    if (typeof address !== 'string') {
      const point: LonLat = [address.lon, address.lat];
      return {
        kind: 'point',
        lonLat: point,
        country: hostAtPoint(point),
        afloat: !landAtPoint(point),
        ground: groundAtPoint(point),
        coastal: coastAtPoint(point),
      };
    }
    if (garrisoned.has(address)) return { kind: 'outpost', outpostId: address };
    return standing.has(address) ? { kind: 'building', buildingId: address } : { kind: 'home' };
  };
  const stationOf = (troop: (typeof troops)[number]): TroopStation =>
    stationOfAddress(troop.stationedAt);

  const stationedCargo = await stationedCargoGroups(ctx, season._id, player._id);
  const totalOf = (amounts: ReturnType<typeof cargoTotal>): number =>
    RESOURCES.reduce((sum, resource) => sum + amounts[resource], 0);
  const capacityOf = (carriers: ReadonlyArray<(typeof troops)[number]>): number =>
    carryCapacityOf(
      carriers.map((troop) => ({
        role: troop.role,
        strength: troop.currentStrength,
        nominalStrength: troop.nominalStrength,
      })),
      CARRY_CAPACITY_BY_ROLE,
    );
  const cargoView = (
    loads: ReadonlyArray<ReturnType<typeof movementCargoLoads>[number]>,
    capacity: number,
  ) => {
    const loot = cargoTotal(loads);
    const carried = totalOf(loot);
    return { loot, carried, capacity, free: Math.max(0, capacity - carried) };
  };

  // The board counts troops by role and forgets their tier: only the workshop distinguishes
  // equipment. The strengths travel per troop, just below.
  //
  // A garrison is left out: it is reported on its outpost's own line, and counting it here
  // too would show the same column twice in the inventory — once at home, once in Arabia.
  //
  // A troop inside a running movement is in transit, never present: `marching` is the set the
  // arcs of the view are made of.
  const armyPresent: Record<string, number> = {};
  const armyInTransit: Record<string, number> = {};
  for (const troop of troops) {
    if (stationOf(troop).kind === 'outpost') continue;
    const count = marching.has(troop._id) ? armyInTransit : armyPresent;
    count[troop.role] = (count[troop.role] ?? 0) + 1;
  }

  const buildCatalog = Object.fromEntries(
    BUILDINGS.map((key) => [
      key,
      {
        cost: buildCost(key, 1),
        minutes: worksMinutesAt(key, 1),
        // The card travels with the price so the panel offers exactly what the server takes.
        // La Blitz garde son catalogue : rien n'y est tenu par une carte.
        lockedBy: blitz ? null : buildingLockOf(key, player.researched ?? []),
      },
    ]),
  ) as Record<BuildingKey, { cost: Costs; minutes: number; lockedBy: ResearchCard | null }>;

  const everySeat = await everySeatOf(ctx, season._id);
  const seats = regularSeats(everySeat);
  /** The belligerents, never the seats: somebody who joined a running season and is still
   *  choosing his flag is nobody's opponent yet, and would show up as a nation-less one. */
  const others = seats.filter((entry) => entry._id !== player._id && isAtWar(entry, season));

  /**
   * **La seule sortie de `lastSeenAt`, et elle ne parle que du fondateur.** Une « dernière
   * connexion » servie pour un autre siège serait un canal sur les plages de repos (ADR 0005) :
   * on saurait quand frapper. Ce qui sort ici est une durée d'absence, d'un seul joueur, dont
   * l'absence a une conséquence de règle publique — et seulement quand la porte est proche
   * (`FOUNDER_ABSENCE_NOTICE_HOURS`) ou déjà ouverte. Le reste du temps : `null`, et le plateau
   * n'a pas de ligne.
   */
  const founder = founderOf(seats);
  const opensAt = founder === null ? null : concludeOpensAt(founder, season);
  const founderAbsence =
    founder === null || opensAt === null
      ? null
      : opensAt - now > FOUNDER_ABSENCE_NOTICE_HOURS * 3_600_000
        ? null
        : {
            hours: Math.max(0, now - lastSeenOf(founder, season)) / 3_600_000,
            concludeOpensAt: opensAt,
          };

  const press = await lastEdition(ctx, season._id, player._id, seats);

  const belligerents = seats.filter((seat) => isAtWar(seat, season));
  const nationOf = new Map(belligerents.map((seat) => [seat._id, seat.nation ?? seat.nickname]));
  /** **Le teneur de Lisbonne lit la nation de ce qu'il relève** (P11) — la seule brèche du
   *  brouillard que les Sept ouvrent, et à lui seul. */
  const readsNations = points.some(
    (point) => point.key === 'lisbon' && point.holderId === player._id,
  )
    ? (ownerId: Id<'players'> | undefined) =>
        ownerId === undefined ? undefined : nationOf.get(ownerId)
    : null;
  const winner = belligerents.find((seat) => seat._id === season.winnerId) ?? null;

  const marks = await readMarksOf(ctx, player);
  // Placeholders, listed so they are not mistaken for served data. Each one waits on a
  // schema slice that is not written:
  //   `number: 1`      — a season is unique and never renumbered; a season history would.
  //   `progress: 0`    — victory progress waits on the share of the map (ADR 0020),
  //                      surface 4.8.
  //   `journal`        — the dispatches are built on the client from `reports` below.
  /** One read per building a movement leaves from or heads for, and one lookup table of troops:
   *  the loop below asked for each twice per movement (`get` and an O(M×T) `find`). */
  const troopById = new Map(troops.map((troop) => [troop._id, troop]));
  const movementBuildings = new Map<Id<'buildings'>, Doc<'buildings'> | null>();
  for (const movement of movements) {
    if (movement.fromBuildingId !== null) movementBuildings.set(movement.fromBuildingId, null);
    if (movement.target.kind === 'building')
      movementBuildings.set(movement.target.buildingId, null);
  }
  await Promise.all(
    [...movementBuildings.keys()].map(async (id) =>
      movementBuildings.set(id, await ctx.db.get(id)),
    ),
  );
  return {
    season: {
      number: 1,
      durationHours: season.durationHours,
      /** Le réglage du salon que la rose lit pour dater la capture d'un QG (M15). */
      hqCaptureHours: season.hqCaptureHours ?? DEFAULT_HQ_CAPTURE_HOURS,
      elapsedHours: season.launchedAt === null ? 0 : (now - season.launchedAt) / 3_600_000,
      players: others.length + 1,
      playableRegion: season.playableRegion ?? 'world',
      /** **La fin de la saison**, `null` tant qu'elle se joue : quand, et qui l'a prise. */
      outcome: {
        concludedAt: season.concludedAt ?? null,
        winnerNation: winner?.nation ?? null,
      },
      /** **Le compte à rebours de la course** (M1, P3) : public, comme les Sept. `null` tant que
       *  personne ne tient quatre points. */
      race:
        season.status !== 'launched' ||
        season.raceLeaderId === undefined ||
        season.raceSince === undefined
          ? null
          : {
              leaderNation: nationOf.get(season.raceLeaderId) ?? '?',
              endsAt: season.raceSince + RACE_HOLD_HOURS * 3_600_000,
            },
      verdict:
        season.verdict === undefined
          ? null
          : {
              reason: season.verdict.reason,
              winnerNation: season.winnerNation ?? null,
              perMinute: season.verdict.perMinute ?? null,
            },
    },
    me: {
      nation: player.nation ?? '?',
      /** Le seul pouvoir que le plateau réserve au fondateur : clore une saison sans horloge
       *  (`seasons.conclude`). Rien d'autre n'en dépend. */
      creator: player.creator,
      /**
       * **Ce que `seasons.conclude` accepterait de lui, à cet instant**, par la fonction que la
       * mutation lit elle-même (ADR 0015) : le bouton n'est jamais grisé, il est là ou il n'y
       * est pas. C'est le fondateur, et le doyen quand le fondateur ne revient plus.
       */
      mayConclude:
        season.status === 'launched' &&
        player.defeated !== true &&
        concludeRefusal(player, seats, season, now) === null,
      founderAbsence,
      /** **Il observe.** Le plateau se lit entier — c'est bien sa vue, portée par ses
       *  détecteurs restants — et les surfaces d'action se présentent sans leurs boutons :
       *  l'interface ne promet pas ce que `requirePlayable` refuse déjà (audit du 25/08). */
      defeated: player.defeated ?? false,
      eliminatedAt: player.eliminatedAt ?? null,
      /** **L'heure où son QG est tombé** (ADR 0048), `null` debout : la vue lit le gel sans QG
       *  par la fonction du serveur (`withoutHqAt`). */
      hqFellAt: player.hqFellAt ?? null,
      ink: nationInk(player.nation),
      progress: 0,
      restWindow: player.restWindow,
      resources: snapshotAll(economy),
      /** **Les fonds de la Blitz**, réglés à `loadedAt` avec leur débit ; `null` en Mondiale. */
      funds,
      /**
       * The three chains and what each one is doing — the industry window's whole reason to
       * exist. The state comes out of the settlement itself (`settleStocks`), never out of a
       * second reading of the stocks: a client that re-derived "à sec" from a stock at zero
       * would call a chain starved the very instant a mine keeps it fed hour for hour.
       *
       * The level is summed over the sites, like the rate it explains: two foundries at one
       * convert what one at two does.
       */
      chains: economy.chains.map(({ conversion, state, missing, made }) => {
        const lot = economy.orders.find((order) => order.chain === conversion.by) ?? null;
        // The linked level the settlement ran on, read back from its own rate.
        const linkedLevel = conversion.level ?? 0;
        return {
          by: conversion.by,
          output: conversion.output,
          inputs: conversion.inputs.map(([resource, quantity]) => ({ resource, quantity })),
          /**
           * **The real rate first, the nominal second.** A starved arsenal printing "3 / h"
           * beside "À SEC — CHARBON" tells the player he is making three an hour; he is
           * making none. The real one is what the outlook actually pushed through, so it
           * cannot disagree with the badge next to it.
           */
          perHour: made / OUTLOOK_HOURS,
          nominalPerHour: conversion.perHour,
          level: totalLevelOf(buildings, conversion.by),
          state,
          missing,
          commanded: isCommanded(conversion.by),
          order: lot === null ? null : { ordered: lot.ordered, produced: Math.floor(lot.produced) },
          /** **Every line the chain could run**, with what it asks and the card that still
           *  holds it: the choice of line is read off this, refusal included. */
          lines: LINE_KEYS.map((line) => ({
            output: line,
            inputs: FACTORY_LINES[line].inputs.map(([resource, quantity]) => ({
              resource,
              quantity,
            })),
            nominalPerHour: FACTORY_LINES[line].perHourPerLevel * linkedLevel,
            lockedBy: blitz ? null : lineLockOf(line, player.researched ?? []),
            maxOrder: maxOrderOf(economy, line),
          })),
        };
      }),
      /** What each exploitation pulls out, site by site — `resources` only carries the sum,
       *  which cannot name the mine that sits on nothing. */
      extraction: economy.extraction,
      /** **Narvik** : la part que produit une exploitation coupée du réseau (`outputShareOf`) — 0
       *  sans le point. Le site coupé, la ligne d'économie et l'affiche la disent d'elle. */
      unlinkedShare: outputShareOf(false, narvik),
      // The slots come from research: two at the start, one per Transmissions card.
      slots: {
        total: movementSlots(player.researched ?? []),
        // A return holds nothing, nor the one fleet at a time of the holder of Halifax; a resting
        // tour holds one, unless it stays on national soil (#618, `slotsTaken`).
        used: slots.used,
        /** **Halifax** : son teneur ne paie pas un mouvement maritime à la fois (`slotsAskedBy`). */
        ...(halifax ? { halifax: true as const, maritime: slots.maritime } : {}),
      },
      // The construction screen needs it to know how high it may offer to build: nothing
      // rises above the headquarters (`cappedByHq`).
      hqLevel,
      /**
       * **Le seul point qu'on connaisse d'une nation qui n'a rien bâti** : la capitale de 1940,
       * servie pour cadrer le plateau d'un joueur dont le quartier général n'est pas encore posé
       * (décision 1b du 13/09). Le client n'a pas la table — `CAPITAL_REGION` vit avec l'index
       * des régions, côté serveur — et la position du pays ne convient pas : elle tombe au
       * centre des États-Unis, à deux mille kilomètres de Washington.
       *
       * Servi toujours, lu seulement par le repli « chez soi » : un cadrage n'est pas un secret, et
       * un champ qui apparaît et disparaît est un champ qu'un écran oublie de traiter.
       */
      capitalPoint: capitalPointOf(player.nation),
      /** Lu par le seul cadrage d'ouverture du plateau, jamais par le retour « chez soi ». En
       *  Blitz, le QG que la carte de départ a posé. */
      openingPoint:
        (hqPoint !== null && blitz ? hqPoint : null) ?? openingPointOf(season, player.nation),
      /** Ma recherche, et à moi seul (ADR 0028 §5) : l'adversaire relève des pièces, rien d'autre. */
      research: {
        researched: (player.researched ?? []).filter((card) => RESEARCH_CARDS.includes(card)),
        running: player.research ?? null,
        queue: player.researchQueue ?? [],
      },
      /**
       * What the season still owes, in placement order — free and immediate wherever the
       * player decides to put it. Served rather than derived on the client: the debt is read
       * off the ground, and a season whose foundation is not placed is a state the screen has
       * to be able to say out loud.
       */
      foundation: blitz ? [] : foundationOwedBy(player, buildings),
      evacuated: player.evacuated ?? [],
      buildings: buildings.map((building) => ({
        // The instance, not the key: a nation can hold three barracks, and a link that
        // carried `barracks` would open the one in Normandy for a click in Brittany.
        id: building._id,
        key: canonicalBuildingKey(building.key),
        regionId: building.regionId,
        /** **Where it stands** (ADR 0029 §1): the point written at its placement. */
        point: pointOfBuilding(building),
        level: building.level,
        nextLevelCost: buildCost(buildingCostKey(building), building.level + 1),
        nextLevelMinutes: worksMinutesAt(buildingCostKey(building), building.level + 1),
        cappedByHq: cappedByHq(building.key, building.level, hqLevel),
        ...(isReachedBuilding(building, sites) ? {} : { unreached: true as const }),
        ...integrityView(building, now),
        ...(building.capturedAt === undefined ? {} : { captured: true as const }),
        ...(building.foundationMark === true ? { foundationMark: true as const } : {}),
        /** **Mon tas, et à moi seul** (ADR 0041) : jamais dans un relevé ni un bâtiment adverse.
         *  Une exploitation qui ne rend rien en a un, vide ; la Blitz n'en sert aucun. */
        ...heapOf(economy, building._id),
      })),
      regions: [...carrying.values()].map((facts) => ({
        id: facts.id,
        name: facts.name,
        coastal: facts.coastal,
        /** **The point every rule measures from**, and now the one the map draws from too: a
         *  listening station's reach is a circle around it, and drawing that circle around
         *  the region layer's own centroid instead would put the ring tens of kilometres off
         *  the radius the fog actually applies. It is the player's own region — nothing about
         *  anybody else travels with it. */
        point: facts.point,
        buildings: buildings
          .filter((building) => building.regionId === facts.id)
          .map((building) => ({ key: canonicalBuildingKey(building.key), level: building.level })),
        /**
         * **Whose placements a building here would spend** — `null` is national soil, an id
         * is the outpost that reaches it, and an absent site is ground no point of his covers
         * any more (a destroyed outpost). Served rather than re-derived: the anchor is a
         * radius the server owns, and a client copy of it would offer a site that is not
         * there.
         */
        site: siteRef(sites.siteAt(facts.id)),
        /**
         * **La région porte-t-elle sa couleur** (ADR 0020 §6) — c'est ce qui décide si ce qui s'y
         * tient produit. Servi par région et non par bâtiment : c'est la région qui est tenue ou
         * perdue, et une mine et un arsenal posés sur le même sol ne peuvent pas répondre
         * différemment. Son propre pays est toujours relié, ce que la règle rend seule.
         */
        linked: held.get(facts.id) === player._id,
      })),
      // The region and the key travel with it because the map plants the crane on the
      // ground: a region name is a caption, not an anchor.
      construction:
        construction !== null
          ? {
              id: construction._id,
              name: construction.building,
              key: workKey(construction.building),
              /** Ce que cette ligne monte quand elle ne bâtit pas : l'écran la range dans la même
               *  file et n'en plante aucune grue (précision du 15/09). */
              outpostId: construction.outpostId ?? null,
              regionId: construction.regionId,
              regionName: regionFacts(construction.regionId)?.name ?? construction.regionId,
              /** The crane stands on its point from the moment the work is enqueued: the point
               *  was chosen at the order, and the mast has no reason to wait for `finish`. */
              point:
                construction.point === undefined
                  ? null
                  : ([construction.point.lon, construction.point.lat] as [number, number]),
              /** **Figé** sous un QG désactivé (ADR 0046 §8) : ce reste ne décompte pas. */
              ...(construction.finishesAt === null ? { frozen: true as const } : {}),
              minutesLeft:
                construction.finishesAt === null
                  ? (construction.frozenMs ?? 0) / 60_000
                  : Math.max(0, (construction.finishesAt - now) / 60_000),
              minutes: construction.minutes,
              level: construction.level,
              kept: construction.kept,
              ...specialtyOfWork(construction),
            }
          : null,
      /** **What is paid for behind the running site**, in build order: only a rank, a countdown
       *  would have to be invented. */
      constructionQueue: queue
        .filter((entry) => entry !== construction)
        .map((entry) => ({
          id: entry._id,
          name: entry.building,
          key: workKey(entry.building),
          outpostId: entry.outpostId ?? null,
          regionId: entry.regionId,
          regionName: regionFacts(entry.regionId)?.name ?? entry.regionId,
          point:
            entry.point === undefined
              ? null
              : ([entry.point.lon, entry.point.lat] as [number, number]),
          level: entry.level,
          kept: entry.kept,
          ...specialtyOfWork(entry),
        })),
      armyPresent,
      armyInTransit,
      /**
       * What the army costs to hold, and how much of it is standing where nobody feeds it
       * (ADR 0019 §4). The food rate in `resources` is already net of `foodPerHour`; this is
       * the breakdown of that one number, never a second figure to reconcile with it.
       */
      upkeep: {
        troops: economy.upkeep.troops,
        unsupplied: economy.upkeep.unsupplied,
        foodPerHour: economy.upkeep.foodPerHour,
        /** The empire eats too (ADR 0028 §2), by level; served split from the army's because
         *  the two are repaired by opposite moves. */
        outpostFoodPerHour: economy.upkeep.outpostFoodPerHour,
        listeningCoalPerHour: economy.upkeep.listeningCoalPerHour,
        listeningSilent: economy.listeningSilent,
        outposts: economy.upkeep.outposts,
      },
      starving: economy.starving,
      /**
       * **Les bâtiments de projection qui forment quelque chose**, et rien de la file
       * elle-même : c'est la seule question qu'une carte « à faire maintenant » pose, et la
       * file complète a déjà sa fenêtre (`troops.workshop`). Servi plutôt que déduit des
       * troupes — une caserne qui vient de livrer n'est pas une caserne occupée.
       */
      recruiting: [...new Set(recruiting.map((batch) => batch.buildingId as string))],
      troops: troops.map((troop) => ({
        id: troop._id,
        role: troop.role,
        tier: troop.tier,
        strength: troop.currentStrength,
        nominalStrength: troop.nominalStrength,
        stationedAt: stationOf(troop),
        formedAt: troop._creationTime,
        /** Read off the same pass that priced it: the badge on the card and the food rate in
         *  the strip cannot disagree, because only one of them was ever computed. */
        supplied: !unsupplied.has(troop._id),
        ...(depotOf(troop._id) === null ? {} : { depotId: depotOf(troop._id)! }),
        /** **Coups et plein** (ADR 0028 §3) : chez son propriétaire seulement, et en Mondiale. */
        ...(blitz
          ? {}
          : {
              supplies: {
                ...suppliesOf(troop),
                fuel: suppliesOf(troop).fuel + (bakuGain(troop)?.steps ?? 0),
              },
            }),
        /** **Bakou** : l'heure du prochain cran de plein, tant qu'il en manque. */
        ...(bakuGain(troop)?.nextAt == null ? {} : { refuelAt: bakuGain(troop)!.nextAt! }),
        ...(troop.carriedBy === undefined ? {} : { carriedBy: troop.carriedBy }),
        ...(troop.facing === undefined ? {} : { facing: troop.facing }),
        /** **Ancrée** (ADR 0028 §3) : elle se recharge à son ancre ; sinon c'est une escouade
         *  isolée, que seul un largage ravitaille. */
        ...(blitz || economy.upkeep.storeOf[troop._id] === undefined
          ? {}
          : { anchored: true as const }),
        ...(troop.load === undefined ? {} : { load: troop.load }),
        ...(troop.harvest === undefined ? {} : { harvest: troop.harvest }),
        ...(troop.tour === undefined
          ? {}
          : {
              tour: {
                baseId: troop.tour.base,
                consigne: troop.tour.consigne,
                stops: troop.tour.stops.map((stop) =>
                  typeof stop === 'string'
                    ? { kind: 'depot' as const, id: stop as string }
                    : { kind: 'site' as const, id: stop.id as string },
                ),
                waiting:
                  troop.tour.waiting === undefined
                    ? null
                    : {
                        why: troop.tour.waiting.why,
                        ...(troop.tour.waiting.resource === undefined
                          ? {}
                          : { resource: troop.tour.waiting.resource }),
                      },
                recalled: troop.tour.recalled === true,
                skipped: (troop.tour.skipped ?? []).filter((stop) => typeof stop === 'string'),
                ...(rangoon ? { veiled: true as const } : {}),
              },
            }),
        /** **Sa ronde** (#376), à son seul maître : l'ennemi voit une colonne comme une autre. */
        ...(troop.patrol === undefined
          ? {}
          : {
              patrol: {
                ends: [troop.patrol.ends[0]!, troop.patrol.ends[1]!] as const,
                to: troop.patrol.to,
                haltUntil: troop.patrol.haltUntil ?? null,
                recalled: troop.patrol.recalled === true,
                waiting: (troop.patrol.roads ?? 0) > 0 ? ('road' as const) : null,
              },
            }),
        /** Blitz (B19) : l'heure où elle pourra de nouveau attaquer — une date plutôt qu'un
         *  compte à rebours, que la pièce égrène seule. */
        ...(troop.reloadUntil !== undefined && troop.reloadUntil > now
          ? { reloadUntil: troop.reloadUntil }
          : {}),
        /** **En route, pas de batterie** (B20) : le compte à rebours part à l'arrêt. */
        ...(firesIndirect(troop.role) &&
        !movements.some((movement) => movement.troopIds.includes(troop._id)) &&
        batteryReadyAt(troop) > now
          ? { emplacedAt: batteryReadyAt(troop) }
          : {}),
        mending: mending.has(troop._id),
      })),
      /** Où un butin est posé, comme le serveur le lit pour dissoudre une escouade. */
      lootPoints: await lootPointsOf(ctx, player._id),
      stationedCargo: stationedCargo.map((group) => ({
        troopIds: group.troopIds,
        stationedAt: stationOfAddress(group.stationedAt),
        cargo: cargoView(group.loads, group.capacity),
      })),
      /**
       * **Mine only.** An opponent's outpost is exactly the kind of thing the fog exists to
       * hide (ADR 0005), and the way not to leak it is not to fetch it.
       *
       * `garrison` is a head count of the troops attached to the point — the founding column,
       * until something else can move one. It is an address and nothing more: what a garrison
       * *does* when attacked is the combat pass's to say.
       */
      outposts: outpostRows.map(({ outpost, serving, underSiege }) => ({
        id: outpost._id,
        hostCountry: outpost.hostCountry,
        lonLat: [outpost.point.lon, outpost.point.lat] as [number, number],
        /** **Le sol qu'il tient d'office**, quelle que soit la taille de la région (précision
         *  du 04/09). Servi plutôt que redeviné : le client n'a ni polygone ni index, et le
         *  repli des points d'avant le champ est une lecture du serveur. */
        regionId: regionOfOutpost(outpost),
        specialty: outpost.specialty ?? 'general',
        /** Le métier qu'un changement en cours lui donnera : jusque-là il agit en généraliste. */
        changingTo: outpost.changingTo ?? null,
        level: outpost.level,
        /** **L'heure où le chantier devient un point**, `null` pour un point debout (révision
         *  du 15/09). Une date plutôt qu'un compte à rebours : le cachet du mât et la ligne du
         *  panneau la lisent tous deux, et un point levé n'en porte plus. */
        standsAt: isStanding(outpost, now) ? null : (outpost.standsAt ?? null),
        garrison: troops.filter((troop) => troop.stationedAt === outpost._id).length,
        /** Minutes until a raided point comes back, `null` when it is standing. Served as a
         *  countdown rather than an instant, like every other due time on the board. */
        disabledMinutesLeft:
          outpost.disabledUntil !== null && outpost.disabledUntil > now
            ? (outpost.disabledUntil - now) / 60_000
            : null,
        isMine: true,
        /** Une colonne en route s'appuie sur lui (`isServed`) :
         *  servi plutôt que redérivé, le refus de démantèlement de l'écran et celui du serveur
         *  lisent la même réponse. */
        serving,
        /** Une capture court sur lui ou un bâtiment qu'il ancre (#450). */
        besieged: underSiege,
        /** **Ce qu'une élévation coûterait**, servi comme celui d'un bâtiment : les nombres
         *  d'équilibrage ont une seule maison (précision du 15/09). Au dernier niveau il n'y a
         *  pas de suivant — la facture est vide et le panneau dit « niveau maximal ». */
        nextLevelCost:
          outpost.level >= OUTPOST_MAX_LEVEL ? {} : buildCost('outpost', outpost.level + 1),
        nextLevelMinutes:
          outpost.level >= OUTPOST_MAX_LEVEL ? 0 : worksMinutesAt('outpost', outpost.level + 1),
        atMaxLevel: outpost.level >= OUTPOST_MAX_LEVEL,
        /** **Ce qu'un changement de spécialisation coûterait** (ADR 0037 §7) : la moitié de l'acier
         *  et la durée de la dernière élévation, servis comme le niveau suivant. */
        respecialtyCost: respecialtyBill(outpost.level),
        respecialtyMinutes: worksMinutesAt('outpost', outpost.level),
        depot: outpost.depot ?? emptyLoad(),
        depotCapacity: depotCapacity(outpost.level, effectiveSpecialty(outpost)),
        coastal: coastAtPoint([outpost.point.lon, outpost.point.lat]),
      })),
    },
    /**
     * **La dernière édition du classement, et jamais un recalcul** (`classement-bareme.md` §3).
     * C'est tout le point de la table : entre deux éditions le classement **ne bouge pas**, et
     * une vue qui repèserait les bâtiments à chaque chargement ferait de la presse un moniteur
     * — recruter entre deux éditions ne doit rien changer à ce que la page affiche.
     *
     * **Industrie et militaire ne sortent que pour soi.** Les autres n'ont que le territoire,
     * le général et les faits d'armes (décision 80) : le général se lit, il ne se décompose
     * pas, et le garde-fou tient ici, à la couture — pas dans un filtre du client.
     *
     * `null` tant qu'aucune édition n'a paru, ce qui est l'état des trois premières heures
     * d'une saison : la page le dit en une phrase plutôt que d'afficher une table à zéro.
     */
    press,
    /**
     * **What the engagements of this player amount to**, attacked and attacking alike — the
     * raw material of the journal, and later of the visual replay. Numbers only: the French
     * is built on the client (ADR 0016), and re-resolving a pass to display it is how two
     * accounts of the same battle start disagreeing.
     *
     * The last `REPORTS_SERVED` of them (`engagementsOf`), and the blow-by-blow of none: the
     * detail hangs in `strikes`, read one pass at a time the day the replay asks for it.
     */
    reports: (await engagementsOf(ctx, player._id)).map((engagement) => {
      const side =
        engagement.attackerId === player._id ? ('attacker' as const) : ('defender' as const);
      const tally = (of: 'attacker' | 'defender') =>
        tallyOf(engagement.troops.filter((troop) => troop.side === of));
      return {
        id: engagement._id,
        at: engagement.at,
        cause: engagement.cause,
        ...(side === 'attacker' && engagement.firedFrom !== undefined
          ? { firedFrom: engagement.firedFrom }
          : {}),
        side,
        won: engagement.winner === side,
        hostCountry: engagement.hostCountry,
        /** **Le lieu du combat, que les deux camps ont vu** : c'est là que la notification d'une
         *  attaque centre la carte (lot mobile-3, §6). Rien de la position de l'adversaire
         *  ensuite — seulement l'endroit où l'on s'est battu. */
        point: engagement.point,
        ...seaOf(engagement.point),
        outpostId: engagement.outpostId,
        outpostDisabled: engagement.disabledUntil !== null,
        shock: engagement.shock === true,
        defence: engagement.defence === true,
        mine: tally(side),
        theirs: tally(side === 'attacker' ? 'defender' : 'attacker'),
        ...facedOf(engagement, side),
      };
    }),
    /**
     * What a first level costs, for the fifteen keys. The client needs it to price the lines
     * of the construction panel before anything stands there, and balance numbers stay where
     * they belong — `convex/constants.ts`, never a second table in the bundle.
     */
    buildCatalog,
    /** **Le prix et la durée de la fondation**, du même barème que l'élévation au niveau 1 : un
     *  seul tarif pour poser le point et pour le monter (révision du 15/09). */
    outpostFoundation: { cost: buildCost('outpost', 1), minutes: foundationMinutes(hqLevel) },
    /** Servi plutôt que recopié : l'écrêtage annoncé avant de raser un entrepôt et celui que
     *  `clipToStorage` applique après doivent soustraire le même nombre. */
    storageCapPerLevel: STORAGE_CAP_PER_LEVEL,
    surveyedInstallations,
    surveyedOutposts: surveyedOutpostRows,
    lootSightings: lootSightings
      .filter((sighting) => sighting.seasonId === season._id)
      .map((sighting) => ({
        id: sighting._id,
        point: [sighting.point.lon, sighting.point.lat] as [number, number],
        loot: sighting.loot,
        seenAt: sighting.seenAt,
        present: sighting.present,
        current: sighting.current,
      })),
    /**
     * **Mine only, and that is the whole design of this field.** An enemy movement is exactly
     * what the fog exists to hide (ADR 0005): the way not to leak it is not to fetch it, and
     * the day intelligence serves detected arcs they will come through a field of their own,
     * with neither a type nor a composition to lose.
     *
     * The route travels whole — the polyline, the legs, the two costs — because the map draws
     * the thread from it and the pawn walks it. It was written once, at departure, from the
     * grid the server itself routed on (ADR 0012): nothing here recomputes a geometry to
     * display it.
     *
     * **Un leurre encore en vol ne passe plus le fil** : il a été retiré du jeu le 29/08/2026
     * et le mot a quitté le vocabulaire du domaine (`src/domain/ids.ts`). Le filtre est ce qui
     * permet au littéral de rester legacy en base sans que le client ait à connaître un type
     * qui n'existe plus (`convex/validators.ts`).
     */
    movements: await Promise.all(
      movements.map(async (movement) => {
        const barracks =
          movement.fromBuildingId === null
            ? null
            : (movementBuildings.get(movement.fromBuildingId) ?? null);
        const origin = barracks === null ? null : regionFacts(barracks.regionId);
        const departurePoint = pointOf(movement.from);
        const carriers = movement.troopIds.flatMap((troopId) => {
          const troop = troopById.get(troopId);
          return troop === undefined ? [] : [troop];
        });
        const mission =
          movement.pursuit !== undefined
            ? { kind: 'pursuit' as const }
            : movement.plunder !== undefined
              ? {
                  kind: 'plunder' as const,
                  phase: movement.plunder.phase,
                  buildingId: movement.plunder.buildingId,
                  presenceEndsAt:
                    movement.plunder.phase === 'presence' ? movement.plunder.until : null,
                }
              : movement.strike !== undefined
                ? { kind: 'strike' as const, buildingId: movement.strike.buildingId }
                : movement.lootCollection !== undefined
                  ? {
                      kind: 'collection' as const,
                      sightingId: movement.lootCollection.sightingId,
                    }
                  : movement.lootDelivery !== undefined
                    ? {
                        kind: 'cargoReturn' as const,
                        regionId: movement.lootDelivery.regionId,
                      }
                    : null;
        return {
          id: movement._id,
          type: movement.type,
          from: movement.from,
          to: movement.to,
          points: movement.points,
          legs: movement.legs,
          distanceUnits: movement.distanceUnits,
          costUnits: movement.costUnits,
          landCost: movement.landCost,
          /** Une colonne partie d'un point n'a pas de caserne : elle se nomme par la région et le
           *  pays de ce point, et non par le pays d'arrivée, que ce repli écrivait faute de mieux. */
          originName: origin?.name ?? regionNameAt(departurePoint) ?? hostAtPoint(departurePoint),
          destinationName: destinationOf(
            movement,
            movement.target.kind === 'building'
              ? movementBuildings.get(movement.target.buildingId)?.regionId
              : undefined,
          ).name,
          /** The troops it carries: they keep their address, so the board has to know which
           *  ones are on the road before it offers them to a second order. */
          troopIds: movement.troopIds,
          cargo: cargoView(movementCargoLoads(movement), capacityOf(carriers)),
          mission,
          /** **Une livraison** (ADR 0028 §4), dite au seul propriétaire de la marche. */
          delivery: movement.delivery !== undefined,
          /** **La Doctrine du porte-avions** (ADR 0039 §4) : ce que `courseRefusalOf` lit de la
           *  ligne, et le coude d'un cap déjà changé, avec la route courue avant lui. */
          onMission: onMission(movement),
          courseChange: movement.courseChange ?? null,
          /** **La seconde cible d'une Guerre éclair** (ADR 0039 §6), au seul propriétaire : son
           *  point, son nom et la route prévue depuis la première, que le fil tient en suspens. */
          then:
            movement.blitzkrieg === undefined
              ? null
              : {
                  point: movement.blitzkrieg.point,
                  name:
                    regionNameAt(pointOf(movement.blitzkrieg.point)) ??
                    movement.blitzkrieg.hostCountry,
                  points: movement.blitzkrieg.points,
                },
          /** **Un largage** (ADR 0028 §4) : le fil de l'avion ne se pose qu'à sa base. */
          ...(movement.airdrop === undefined ? {} : { airdrop: movement.airdrop.leg }),
          roles: movement.troopIds.flatMap((troopId) => {
            const troop = troops.find((candidate) => candidate._id === troopId);
            return troop ? [troop.role] : [];
          }),
          departedAt: movement.departedAt,
          arrivesAt: movement.arrivesAt,
          /** **Retenue par un Fort en route** (ADR 0037 §6) : le pion repart de là, plus lent. */
          ...(movement.resumed === undefined ? {} : { resumed: movement.resumed }),
          /** The target's rest window, if the arrival bites it: the column then waits at the
           *  border until it closes (design sheet 07). **A hold already taken is not recomputed**:
           *  `arrive` pushed `arrivesAt` to the exit of the window, and that instant sits outside
           *  it — recomputing would answer `null` and put the column back on the road. */
          heldAt: movement.heldAt ?? null,
          holdUntil:
            movement.heldAt !== undefined
              ? movement.arrivesAt
              : restHoldOf(player, season, everySeat, movement.hostCountry, movement.arrivesAt),
        };
      }),
    ),
    /**
     * **The other half of the fog, and the only one there is** (ADR 0005, ADR 0019 §5): what a
     * troop of the player's saw pass within the maximum range of its roles. Every row is his own —
     * the `sightings` ledger is indexed by observer, so this reading never touches the
     * movements of the board at large and the fan-out of the naive query does not exist
     * (`WWS/docs/technique/brouillard-et-fanout.md`).
     *
     * **Nothing here can leak a type, because nothing here carries one.** The thread, the
     * endpoints, the media and the two dates: that is exactly what design sheet 04 grants a
     * detected movement that has not been identified — and the pile, roles and counts, once a
     * Guet of his has read it (ADR 0037 §5, `compositionOf`). The nation is not served either — a
     * sentry sees a column go by, not a flag; the order stays the business of the agent.
     *
     * A window that has not opened yet is not served at all. Past its close, the row stays and
     * turns into the last known position ADR 0005 asks for — the client reads the two dates
     * and decides which of the two states it is in.
     */
    detected: await detectedArcs(ctx, player, outposts, now, readsNations),
    /**
     * **Ce qu'on a relevé de posé** (ADR 0024 §1) : une position, un milieu, deux dates, et ce
     * que le joueur a de *lui-même* — le détecteur qui l'a pris. **Rien ne porte un effectif ni
     * une nation, parce que rien n'en est lu** : le camp est un endroit où quelque chose se tient,
     * et l'identifier reste le métier de l'agent (fiche 04). La pile, seulement celle qu'un Guet
     * a lue (ADR 0037 §5).
     *
     * Une ligne fermée devient une dernière position connue, comme un arc — et s'efface au même
     * délai (`LAST_KNOWN_HOURS`), parce que le brouillard périme l'information au lieu de
     * l'éterniser.
     */
    camps: (
      await ctx.db
        .query('campSightings')
        .withIndex('byPlayer', (q) => q.eq('playerId', player._id))
        .collect()
    ).flatMap((camp) =>
      camp.seasonId !== season._id ||
      (camp.until !== null && camp.until <= now - LAST_KNOWN_HOURS * 3_600_000)
        ? []
        : [
            {
              id: camp._id,
              point: [camp.point.lon, camp.point.lat] as LonLat,
              medium: camp.medium,
              since: camp.since,
              seenMinutesAgo: camp.until === null ? null : (now - camp.until) / 60_000,
              lastSeenAt: camp.until,
              detector: camp.detector,
              detectorRegion: camp.detectorRegion,
              lastKnown: camp.until !== null,
              ...lisbonNation(readsNations, camp.ownerId),
              identification: compositionOf(camp),
            },
          ],
    ),
    /**
     * **Les objectifs neutres, servis à tout le monde et entiers** (objectifs neutres,
     * 17/09/2026). C'est la seule chose de cette réponse qui soit publique par décision plutôt
     * que par relevé, et le brouillard n'y perd rien : ce qu'elle porte est un lieu, un archétype
     * et ce qu'il reste à prendre — **jamais la garnison**, qui est une force posée et ne se lit
     * qu'en portée, comme toutes les autres (ADR 0024 §1).
     *
     * Public est ce qui fait converger : une réserve que chacun découvrirait dans son coin ferait
     * farmer côte à côte, et le PVE ne fabriquerait aucun PVP (proposition du 29/08).
     */
    mode: modeOf(season.mode),
    /** Le cadre d'une Blitz, que la carte dessine et que la rose ne franchit pas (B1). */
    theatre: modeOf(season.mode) === 'blitz' ? (season.theatre ?? null) : null,
    /**
     * **Les bâtiments neutres de la Blitz, publics comme les objectifs** : on sait où aller et ce
     * qu'il y a à prendre, et il n'y a personne à relever — ils ne sont pas gardés (B8).
     */
    neutralSites: blitz ? await neutralSitesOf(ctx, season._id, player._id) : [],
    /**
     * **Les captures qui me regardent**, des deux côtés (décision du 14/10) : celles que je mène,
     * arrêtées comprises le temps d'une capture entière — c'est ce que « à faire maintenant »
     * relance —, et celles qui visent mes sites. Celles-là ne disent jamais qui capture : il n'y
     * a pas de champ pour lui.
     */
    captures: [
      ...(
        await ctx.db
          .query('captures')
          .withIndex('byPlayer', (q) => q.eq('playerId', player._id))
          .collect()
      )
        .filter(
          (capture) =>
            capture.stoppedAt === undefined || now - capture.stoppedAt < capture.durationMs,
        )
        .map((capture) => captureView(capture, 'capturer')),
      ...(
        await ctx.db
          .query('captures')
          .withIndex('byDefender', (q) => q.eq('defenderId', player._id))
          .collect()
      )
        .filter((capture) => capture.stoppedAt === undefined)
        .map((capture) => captureView(capture, 'defender')),
    ],
    /** **Les Sept** (P2) : publics, teneur compris ; qui conteste ne sort pas. */
    strategicPoints: await pointsView(ctx, season, player._id, { points, every: everySeat }),
    objectives: (await seasonObjectives(ctx, season._id)).map((objective) => ({
      id: objective._id,
      key: objective.key,
      regionId: objective.regionId,
      point: [objective.point.lon, objective.point.lat] as LonLat,
      status: objective.status,
      depot: objective.depot,
    })),
    /**
     * **What happened to the player without him asking**, raw — a site finished, a company
     * delivered, a column landed, a point founded or put out of service, a thread a sentry
     * saw, a pass fought dry. Each row was written by the job that did the thing (`NOTICE`).
     *
     * Ids and numbers only, like every other dispatch (ADR 0016). The one thing resolved here
     * is the **region name**: the client holds no region table, and an id in a headline would
     * be worse than no headline.
     *
     * **The last `NOTICES_SERVED`, newest first**, and the gap design sheet 01 flagged is
     * closed with them: a season wrote these without limit and the board read them all on every
     * load. The window is served, never paginated — the journal answers "what changed while I
     * was away", and nothing scrolls back to the founding.
     */
    notices: (
      await ctx.db
        .query('notices')
        .withIndex('byPlayerAt', (q) => q.eq('playerId', player._id).lte('at', now))
        .order('desc')
        .take(NOTICES_SERVED)
    ).map(placed),
    /** The hour he last closed the window, `null` while he never has: the client decides what
     *  is unread from it, and nothing on the server counts dispatches. */
    journalReadAt: marks.journalReadAt,
    /** The end or the stop of the last absence tour (#439), `null` before the first. */
    absenceTourAt: marks.absenceTourAt,
    /** The last opening of the personal board and the stocks it showed: the harvest of the
     *  next one is read against them. */
    boardRead: marks.boardRead,
    firstSteps: marks.firstSteps,
    journal: [],
    loadedAt: now,
    opponents: others.map((other) => ({
      nation: other.nation ?? other.nickname,
      ink: nationInk(other.nation),
      restWindow: other.restWindow,
    })),
  };
}

/**
 * **La dernière édition parue, telle que la page de presse la lit.** Deux lectures indexées et
 * rien d'autre : les lignes de l'édition la plus récente de la saison, et les deux dernières du
 * joueur — dont sort le delta, qui est la seule chose que la page calcule.
 *
 * **Le cloisonnement est ici.** `mine` porte les cinq chiffres ; `others` en porte trois. Une
 * industrie d'adversaire ne sort pas du serveur, donc aucun client, aucune capture de requête et
 * aucun bug d'affichage ne peut la révéler — c'est la même défense que les états d'arc.
 *
 * `seats` sont ceux que la vue a déjà lus : les mêmes lignes, pas un second balayage (#144).
 */
async function lastEdition(
  ctx: QueryCtx,
  seasonId: Id<'seasons'>,
  playerId: Id<'players'>,
  seats: ReadonlyArray<Doc<'players'>>,
) {
  /** Une édition écrit exactement une ligne par joueur, et le salon plafonne à `MAX_PLAYERS` :
   *  la dernière fenêtre de cette taille contient donc l'édition entière, jamais moins. */
  const recent = await ctx.db
    .query('editions')
    .withIndex('bySeasonAt', (q) => q.eq('seasonId', seasonId))
    .order('desc')
    .take(MAX_PLAYERS);
  const at = recent[0]?.at;
  if (at === undefined) return null;
  const edition = recent.filter((line) => line.at === at);

  const own = await ctx.db
    .query('editions')
    .withIndex('byPlayerAt', (q) => q.eq('playerId', playerId))
    .order('desc')
    .take(2);
  const mine = own[0] ?? null;
  /** L'édition d'avant, `null` à la première : un delta depuis le néant serait une progression
   *  inventée, et la fenêtre Nation n'imprime alors aucun signe. */
  const before = own[1] ?? null;

  const seatOf = new Map(seats.map((seat) => [seat._id as string, seat]));

  /** Le rang se lit sur le territoire, le premier en haut (79a) — calculé sur l'édition et non
   *  sur l'état, comme tout le reste de cette réponse. */
  const ranked = [...edition].sort((left, right) => right.territory - left.territory);
  const rankOf = new Map(ranked.map((line, index) => [line._id as string, index + 1]));

  return {
    at,
    /** `null` sur une édition finale : plus rien ne suit, et une « prochaine édition » y serait
     *  un rendez-vous qui n'aura pas lieu. */
    next: mine?.final === true ? null : at + PRESS_EDITION_HOURS * 3_600_000,
    final: mine?.final ?? false,
    mine:
      mine === null
        ? null
        : {
            rank: rankOf.get(mine._id as string) ?? 1,
            /** Le pseudo et le drapeau voyagent avec ma ligne parce qu'elle **est** une ligne du
             *  tableau : la page m'imprime à mon rang comme les autres, et sans eux le client
             *  devrait reconstituer mon nom depuis une seconde source. */
            nickname: seatOf.get(playerId as string)?.nickname ?? '',
            nation: seatOf.get(playerId as string)?.nation ?? null,
            defeated: seatOf.get(playerId as string)?.defeated ?? false,
            territory: mine.territory,
            industry: mine.industry,
            military: mine.military,
            deeds: mine.deeds,
            general: mine.general,
            /** L'heure de l'édition précédente, pour que la fenêtre Nation puisse dire
             *  « depuis l'édition de 11:00:00 » plutôt qu'un « depuis la dernière fois ». */
            since: before?.at ?? null,
            delta:
              before === null
                ? null
                : {
                    territory: mine.territory - before.territory,
                    industry: mine.industry - before.industry,
                    military: mine.military - before.military,
                    deeds: mine.deeds - before.deeds,
                    general: mine.general - before.general,
                  },
          },
    /** **Trois chiffres, et le troisième est un compteur d'activité.** Ni `industry` ni
     *  `military` ne figurent ici, et c'est structurel : ils ne sont pas omis à l'affichage,
     *  ils ne sont pas construits. */
    others: ranked.flatMap((line) => {
      if (line.playerId === playerId) return [];
      const seat = seatOf.get(line.playerId as string);
      return [
        {
          playerId: line.playerId,
          nickname: seat?.nickname ?? '',
          nation: seat?.nation ?? null,
          rank: rankOf.get(line._id as string) ?? 1,
          territory: line.territory,
          general: line.general,
          deeds: line.deeds,
          defeated: seat?.defeated ?? false,
        },
      ];
    }),
  };
}

/**
 * The one thing a notice cannot carry across the wire: a region **name**. The client holds no
 * region table, so an id would reach the headline raw. Everything else travels untouched — the
 * shape is the union the schema stores, member for member, so a kind added there breaks the
 * compilation in `src/data/serverView.ts` (the served notices are handed to the journal without a
 * cast) rather than reaching the journal as a row nobody words.
 */
function named(notice: Doc<'notices'>) {
  const nameOf = (regionId: string) => regionFacts(regionId)?.name ?? regionId;
  switch (notice.kind) {
    case 'buildingDemolished':
    case 'constructionCancelled':
    case 'constructionFinished':
    case 'garrisonEntered':
    case 'lootTaken':
    case 'sitePlundered':
    case 'siteSabotaged':
    case 'heapFull':
    case 'expeditionFoundNothing':
    case 'buildingStruck':
    case 'strikeDelivered':
    case 'strikeFoundNothing':
    case 'objectiveRevealed':
    case 'objectiveTaken':
      return { ...notice, regionName: nameOf(notice.regionId) };
    case 'lootDelivered':
      return { ...notice, regionName: nameOf(notice.regionId) };
    /** Un point d'avant le champ de région n'en a aucune : la dépêche se contente alors de son
     *  pays, qu'elle porte de toute façon. */
    case 'outpostRaised':
    case 'outpostRespecialized':
      return {
        ...notice,
        regionName: notice.regionId === null ? null : nameOf(notice.regionId),
      };
    case 'captureStarted':
    case 'captureSucceeded':
    case 'captureCancelled':
    case 'captureDispatch':
      return {
        ...notice,
        regionName: notice.site.kind === 'building' ? nameOf(notice.site.regionId) : null,
      };
    case 'recruitmentDelivered':
      return {
        ...notice,
        site:
          notice.site === null
            ? null
            : { building: notice.site.building, regionName: nameOf(notice.site.regionId) },
      };
    default:
      return notice;
  }
}

/** **Mon bâtiment frappé** (ADR 0046 §7), et à moi seul : absent, il est intact. */
function integrityView(building: Doc<'buildings'>, now: number) {
  const integrity = integrityOf(building, now);
  return integrity === 'intact' ? {} : { integrity, restoresAt: restoresAtOf(building, now)! };
}

const captureView = (capture: Doc<'captures'>, side: 'capturer' | 'defender') => ({
  id: capture._id as string,
  side,
  target:
    capture.target.kind === 'building'
      ? { kind: 'building' as const, id: capture.target.buildingId as string }
      : capture.target.kind === 'outpost'
        ? { kind: 'outpost' as const, id: capture.target.outpostId as string }
        : { kind: 'point' as const, id: capture.target.pointId as string },
  site: capture.site,
  regionName:
    capture.site.kind === 'building' ? (regionFacts(capture.site.regionId)?.name ?? null) : null,
  point: [capture.point.lon, capture.point.lat] as LonLat,
  clock: {
    progress: capture.progress,
    at: capture.progressAt,
    rate: capture.rate,
    durationMs: capture.durationMs,
    rest: capture.rest,
  },
  completesAt: capture.completesAt,
  stoppedAt: capture.stoppedAt ?? null,
  /** **Servi au seul capteur** (ADR 0044) : le défenseur ne lit pas la famine de l'autre. */
  suspended: side === 'capturer' && capture.suspended === true,
});

/** Where a dispatch happened, for the journal's locate button: the point the row stored, else the
 *  point of the region it names. One computation for every kind — a kind added to the schema with
 *  either field is located without a line here. */
function placed(notice: Doc<'notices'>) {
  const regionId =
    'regionId' in notice
      ? notice.regionId
      : 'site' in notice && notice.site !== null && 'regionId' in notice.site
        ? notice.site.regionId
        : null;
  const centre = regionId === null ? undefined : regionFacts(regionId)?.point;
  const place =
    ('point' in notice ? notice.point : undefined) ??
    (centre === undefined ? null : { lon: centre[0], lat: centre[1] });
  return { ...named(notice), place };
}

/**
 * **What the player's sentries saw pass** (ADR 0005, ADR 0019 §5, design sheet 04). Rows are read
 * off his own index — the fog is a ledger per observer, never a filtered scan of the movements
 * table (`WWS/docs/technique/brouillard-et-fanout.md`).
 *
 * **What travels is the stretch the window covers**, its media, its heading on leaving the radius
 * and the estimated arrival (design sheet 04, decision 4a of 13/09/2026). Not the whole thread:
 * `from` and `to` stay the two ends of the stretch, because serving both declared endpoints taught
 * the first sentry where the column was going, which is the one thing the fog is there to keep.
 * **Neither the type nor the composition nor the nation is here** either, and none of them is
 * fetched. A sentry watches a column go past; it does not read its flag, and it does not read its
 * orders.
 *
 * **Ultra breaks it once** (ADR 0047 §3), the third breach after Lisbon and the Lend-Lease
 * dispatch: a naval column a British station has heard carries its `destination`, a field of its
 * own — the point and the name its owner reads, nothing else — as the station heard it, and only
 * on the British observer's own row. The row writes it while a station listens
 * (`heardDestination`); this reads it and filters nothing, never the movement's live one.
 *
 * `headingAtMe` is the third ink of design sheet 04 and, Ultra or not, an **estimate**:
 * the heading is prolonged over what the column has left to walk, and the ink turns critical if
 * any of those points falls on ground the player recognises — his own soil, or the reach of one
 * of his outposts (`isAnchored`, the same reading the aim already gives him). A column that
 * passes beside him without coming for him is no longer critical; the label says « estimé ».
 */
/** La nation d'un relevé, servie au teneur de Lisbonne seul (P11) — rien sinon. */
const lisbonNation = (
  nationOf: ((ownerId: Id<'players'> | undefined) => string | undefined) | null,
  ownerId: Id<'players'> | undefined,
): { nation?: string } => {
  const nation = nationOf?.(ownerId);
  return nation === undefined ? {} : { nation };
};

async function detectedArcs(
  ctx: QueryCtx,
  player: Doc<'players'>,
  outposts: ReadonlyArray<Doc<'outposts'>>,
  now: number,
  /** **Lisbonne** (P11) : la nation de ce qu'il relève, à son teneur et à lui seul ; `null`
   *  partout ailleurs, et le relevé reste sans nation. */
  nationOf: ((ownerId: Id<'players'> | undefined) => string | undefined) | null,
) {
  const anchors = outposts.map(anchorOf);
  const home = homeCountryOf(player.nation);

  const sightings = await ctx.db
    .query('sightings')
    .withIndex('byPlayer', (q) => q.eq('playerId', player._id))
    .collect();

  const seen = [];
  for (const sighting of sightings) {
    /** A window that has not opened is not information yet. Past its close the row stays: the
     *  arc becomes the last known position ADR 0005 asks for, and the client decides which of
     *  the two states the two dates put it in. **Only the last window opened is served** (#412):
     *  past a hole, the stretch before it is gone, and the arc is dated from the reappearance. */
    const window = servedWindow(windowsOf(sighting), now);
    if (window === null) continue;
    /** Une ligne figée a perdu son mouvement : inutile de le chercher. */
    const movement = sighting.frozen === undefined ? await ctx.db.get(sighting.movementId) : null;
    /**
     * **Le mouvement est fini, le souvenir reste** (ADR 0024 §2). Le tronçon a été figé à la
     * disparition (`forgetMovement`) : il n'y a plus de route à rejouer, donc rien à
     * recalculer — l'arc est un souvenir, et un souvenir ne marche pas. Passé
     * `LAST_KNOWN_HOURS` il n'est plus servi du tout, et la réévaluation le ramasse.
     */
    if (movement === null) {
      const frozen = sighting.frozen;
      if (frozen === undefined || frozen.closedAt <= now - LAST_KNOWN_HOURS * 3_600_000) continue;
      seen.push({
        id: sighting._id as string,
        from: frozen.points[0] ?? { lon: 0, lat: 0 },
        to: frozen.points[frozen.points.length - 1] ?? { lon: 0, lat: 0 },
        points: frozen.points,
        legs: frozen.legs,
        distanceUnits: frozen.distanceUnits,
        costUnits: frozen.costUnits,
        landCost: undefined,
        /** Rien n'arrive plus : la date d'arrivée *est* celle de la fermeture, et le pion se
         *  tient au bout du fil. */
        arrivesAt: frozen.closedAt,
        headingDegrees: frozen.headingDegrees,
        /** Il ne reste rien à marcher : le cap ne se prolonge sur rien, et seul le point vu
         *  peut encore tomber sur du sol reconnu. */
        headingAtMe: isAnchored(
          [
            frozen.points[frozen.points.length - 1]?.lon ?? 0,
            frozen.points[frozen.points.length - 1]?.lat ?? 0,
          ],
          home,
          anchors,
        ),
        seenFrom: window.from,
        seenTo: frozen.closedAt,
        detector: sighting.detector,
        detectorRegion: await regionOfStation(ctx, sighting),
        ...lisbonNation(nationOf, sighting.ownerId),
        ...(frozen.destination === undefined ? {} : { destination: frozen.destination }),
        identification: compositionOf(sighting),
      });
      continue;
    }
    /** **La route où la fenêtre a été vue** (#727) : un coude pris sous une fenêtre close ne la
     *  déplace pas. */
    const force = seenForceOf(sighting, movement, window);
    const segment = seenSegment(force, window.from, window.to);
    const exit = segment.points[segment.points.length - 1]!;
    seen.push({
      id: movement._id as string,
      from: coordsOf(segment.points[0]!),
      /** The far end of the **stretch**, not of the trip: on a window that closes before the
       *  arrival these two differ, and that difference is the whole of decision 4a. */
      to: coordsOf(exit),
      points: segment.points.map(coordsOf),
      legs: segment.legs,
      distanceUnits: segment.distanceUnits,
      costUnits: segment.costUnits,
      landCost: force.landCost,
      arrivesAt: force.arrivesAt,
      headingDegrees: segment.headingDegrees,
      headingAtMe: headingReachesMe(force, exit, segment.headingDegrees, window.to, home, anchors),
      seenFrom: window.from,
      seenTo: window.to,
      ...seenReprise(force, window),
      /** **Ce que le joueur a de lui-même**, jamais de la colonne : le détecteur est une ligne
       *  de son propre plateau, et la station se nomme par sa région parce que c'est la seule
       *  qu'il puisse montrer du doigt sur sa carte. Deux stations sinon se lisent pareil. */
      detector: sighting.detector,
      detectorRegion: await regionOfStation(ctx, sighting),
      ...lisbonNation(nationOf, movement.playerId),
      ...(sighting.heardDestination === undefined
        ? {}
        : { destination: sighting.heardDestination }),
      identification: compositionOf(sighting),
    });
  }
  return seen;
}

/**
 * **La pile qu'un Guet a lue** (ADR 0037 §5), et la date de sa dernière lecture quand plus aucun
 * Guet ne la lit. Rien ici ne lit l'heure : la pile ne s'écrit sur la ligne que sous un Guet qui
 * voit, et un réveil à chaque borne de sa fenêtre la lit puis la fige (`readPile`).
 */
const compositionOf = (row: {
  readonly stack?: ReadonlyArray<UnitRole>;
  readonly readAt?: number;
}): Composition =>
  row.stack === undefined
    ? { pierced: false }
    : { pierced: true, stack: stackOf(row.stack), readAt: row.readAt ?? null };

const coordsOf = (point: LonLat) => ({ lon: point[0], lat: point[1] });

/**
 * **Une colonne retenue par un Fort sous les yeux de l'observateur** (ADR 0037 §6) : la reprise
 * du tronçon vu, quand la fenêtre couvre l'entrée — la part du tronçon déjà marchée alors. Elle
 * ne dit rien de plus que le saut d'`arrivesAt` déjà servi : la colonne ralentit sous ses yeux.
 */
function seenReprise(force: MarchingForce, sighting: SightWindow) {
  /** **Une retenue au bout** (#407) se sert de même, à part entière : le pion s'arrête au bout
   *  du tronçon à l'arrivée réelle. Avec un Fort dans la même fenêtre, la retenue l'emporte. */
  const at = [force.heldAt, force.resumed?.at].find(
    (instant) => instant !== undefined && instant > sighting.from && instant < sighting.to,
  );
  if (at === undefined) return {};
  const [from, entry, to] = [sighting.from, at, sighting.to].map((instant) =>
    timeShareAt(force, instant),
  ) as [number, number, number];
  return { resumed: { at, share: to > from ? (entry - from) / (to - from) : 0 } };
}

/**
 * **« Cap sur moi », estimated** (rule 5 of decision 4a). Without a destination — Ultra's is not
 * read here (#686) — the question is answered by prolonging the heading from the last point seen,
 * over the distance the column has left to walk, at the mesh of the very grid that says whose
 * ground a point is. The point seen counts too: a column caught standing on my soil is coming for
 * me whatever it does next.
 */
function headingReachesMe(
  force: MarchingForce,
  exit: LonLat,
  headingDegrees: number,
  seenTo: number,
  home: string | null,
  anchors: ReadonlyArray<OutpostReach>,
): boolean {
  const left = pathLengthKm(force.points) * (1 - distanceProgressAt(force, seenTo));
  return [exit, ...pointsAhead(exit, headingDegrees, left, GRID_STEP_KM)].some((point) =>
    isAnchored(point, home, anchors),
  );
}

/** The region a station listens from, and nothing for the three other detectors: the ground has
 *  no name of its own here, an outpost is named by the country the card already carries, and a
 *  camp is a pile at a point, which is not a place. */
async function regionOfStation(ctx: QueryCtx, sighting: Doc<'sightings'>): Promise<string | null> {
  if (sighting.detector !== 'station' || sighting.detectorId === null) return null;
  if (sighting.detectorRegion !== undefined) return sighting.detectorRegion;
  const building = await ctx.db.get(sighting.detectorId as Id<'buildings'>);
  return building === null ? null : (regionFacts(building.regionId)?.name ?? null);
}

/**
 * A site as the client reads it: `null` for the ground no living point of his reaches,
 * `{ outpostId: null }` for national soil, an id for an outpost. The two forms of a site are
 * already exclusive in one field, so a discriminated union here would only add a tag the
 * `null` carries by itself.
 */
const siteRef = (site: Site | null): { readonly outpostId: Id<'outposts'> | null } | null =>
  site === null ? null : { outpostId: site.kind === 'home' ? null : site.outpostId };

/** Une saison conclue fige la caisse à l'heure de la conclusion et n'annonce plus de débit. */
async function fundsServed(
  ctx: QueryCtx,
  player: Doc<'players'>,
  concludedAt: number | null,
  now: number,
) {
  const funds = await fundsOf(ctx, player, now);
  return concludedAt === null
    ? { stock: fundsAt(funds, now), perMinute: funds.perMinute }
    : { stock: fundsAt(funds, concludedAt), perMinute: 0 };
}

/**
 * **Les neutres de départ, figés** : un neutre pris par un autre reste neutre chez moi tant que je
 * n'ai pas relevé sa région tenue (`regionSightings.ownerId`) ; le capteur, lui, le lit à lui.
 */
async function neutralSitesOf(ctx: QueryCtx, seasonId: Id<'seasons'>, playerId: Id<'players'>) {
  const starting = (
    await ctx.db
      .query('buildings')
      .withIndex('bySeasonStartedNeutral', (q) =>
        q.eq('seasonId', seasonId).eq('startedNeutral', true),
      )
      .collect()
  ).filter((building) => building.playerId !== playerId);
  const served = [];
  for (const building of starting) {
    const survey = await ctx.db
      .query('regionSightings')
      .withIndex('byPlayerRegion', (q) =>
        q.eq('playerId', playerId).eq('regionId', building.regionId),
      )
      .unique();
    const point = pointOfBuilding(building);
    if ((survey?.ownerId ?? null) !== null || point === null) continue;
    served.push({
      id: building._id,
      key: canonicalBuildingKey(building.key),
      regionId: building.regionId,
      point,
    });
  }
  return served;
}

/** A building on ground no standing outpost (nor the home soil) reaches any more. An unknown
 *  region says nothing here: `constructions.start` refuses it on its own. */
const isReachedBuilding = (building: Doc<'buildings'>, sites: Sites): boolean => {
  const region = regionFacts(building.regionId);
  return region === null || isReached(pointOfBuilding(building), region, sites);
};

const heapOf = (economy: Economy, buildingId: Id<'buildings'>) => {
  const heap = economy.heaps[buildingId];
  return heap === undefined
    ? {}
    : {
        heap: {
          amount: heap.amount,
          cap: heap.cap,
          resource: heap.resource,
          ...(heap.fullSince === undefined ? {} : { fullSince: heap.fullSince }),
        },
      };
};
