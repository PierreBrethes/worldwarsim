import {
  BUILDABLE_BUILDINGS,
  canonicalBuildingKey,
  RESOURCES,
  type BuildCostKey,
  type BuildingKey,
  type DepositKey,
  type ResearchCard,
  type ResourceKey,
  type ChosenSpecialty,
  type Specialty,
} from './ids';
import {
  BUILDING_SPACING_KM,
  EXPLOITED_DEPOSITS,
  keyRefusal,
  nearestBuilding,
  placementRefusal,
  PRICE_ORDER,
  settlesDebt,
  siteOfPoint,
  UNIQUE_BUILDINGS,
  type PlacementRefusal,
  type Reach,
} from './economy';
import {
  currentStock,
  type Building,
  type BuildSpec,
  type Cost,
  type PlayerView,
  type Resource,
} from './player-view';
import { MAX_HQ_LEVEL } from '../../convex/constants';
import { distanceKm, type LonLat } from './geo';
import { buildingLabelId } from './building-label-id';
import { DEPOSIT_POINTS, depositAt, type DepositPoint } from './world';
import type { Asset } from './nation-assets';
import { ADM0_BY_NATION, isNation } from './nations';
import { hqDisabledAt, servedBuildings, withoutHqAt } from './integrity';
import { HQ_RAISE_DELAY_MS, hqRaiseRefusalOf, type HqRaiseRefusal } from './hq-raise';

/**
 * **The whole construction queue as one list**, head first — the running site and everything
 * paid for behind it. Every rule that used to ask "is a construction running" asks this instead.
 */
export const pledgedWork = (
  view: Pick<PlayerView, 'me'>,
): ReadonlyArray<{
  readonly key: BuildCostKey;
  readonly regionId: string;
  readonly outpostId: string | null;
  readonly point: LonLat | null;
  /** Seule la tête de file en porte un : elle monte, les autres attendent. */
  readonly minutesLeft?: number;
  /** Figée sous son QG désactivé (ADR 0046 §8). */
  readonly frozen?: true;
}> =>
  view.me.construction === null
    ? view.me.constructionQueue
    : [view.me.construction, ...view.me.constructionQueue];

/** Ce que la file bâtit, l'élévation d'un avant-poste retirée : elle ne pose rien sur un sol
 *  (précision du 15/09) — chaque entrée a son point (ADR 0029). */
const pledgedBuildings = (view: Pick<PlayerView, 'me'>) =>
  pledgedWork(view).flatMap((work) =>
    work.outpostId === null && work.point !== null && work.key !== 'outpost'
      ? [{ key: canonicalBuildingKey(work.key), lonLat: work.point }]
      : [],
  );

/** **L'entrée de file d'un bâtiment**, retrouvée par son point comme `upgradeHold` compte « déjà en
 *  file » : deux bâtiments d'une même région ont chacun la leur. `rank` : 0 en tête, qui monte. */
export function queuedAt(view: Pick<PlayerView, 'me'>, point: LonLat) {
  const works = pledgedWork(view);
  const rank = works.findIndex(
    (work) =>
      work.outpostId === null &&
      work.key !== 'outpost' &&
      work.point !== null &&
      samePoint(work.point, point),
  );
  return rank < 0 ? null : { entry: works[rank]!, rank };
}

const samePoint = (a: LonLat, b: LonLat): boolean => a[0] === b[0] && a[1] === b[1];

/**
 * **How close the ghost leaps onto a deposit or a quay** (ADR 0029 §3) — a pointer this near a
 * free deposit lands on its exact point, the one the server reads.
 * @a-mesurer choisi à l'œil pour qu'un gisement se prenne sans viser au pixel
 */
export const PLACING_SNAP_KM = 60;

/**
 * **The point under the pointer**, as the board reads it: where (`lonLat`, already snapped), on
 * whose ground (the region the map's polygons put it in, and its country), whether it lies on that
 * region's open-sea coast (`onRegionCoast`) and on land (`groundOf`, the atlas's land where the
 * grid drowns it, #224) — the server's own readings.
 * `region` is `null` at sea far from any coast, or while the region layer has not landed.
 */
export type Aim = {
  readonly lonLat: LonLat;
  readonly region: { readonly id: string; readonly name: string; readonly country: string } | null;
  /** `null`: the coast has not reached the board yet, so neither a port nor the water the grid
   *  sees has a verdict (`COAST_PENDING`). */
  readonly coastal: boolean | null;
  readonly onLand: boolean;
};

/** What the ghost says before the click: `null` refusal is a point the server takes. */
export type AimVerdict = {
  readonly refusal:
    | { readonly code: 'NO_GROUND' | 'COAST_PENDING' }
    | HqRaiseRefusal
    | { readonly code: Exclude<PlacementRefusal, 'TOO_CLOSE'> }
    | { readonly code: 'TOO_CLOSE'; readonly near: BuildingKey; readonly km: number }
    | null;
  /** Owed by the foundation **on this very point** — the debt names its deposit. */
  readonly free: boolean;
};

/** Every point a building of the player holds or is ordered on — what the spacing measures. */
const aroundOf = (view: PlayerView) => [
  ...view.me.buildings.map((building) => ({ key: building.key, lonLat: building.point })),
  ...pledgedBuildings(view),
];

/**
 * **A deposit nobody is known to work** — none of the player's own exploitations or orders on
 * it, and no surveyed exploitation of anybody else's (ADR 0029 §3: only an exploitation holds a
 * deposit). The server reads the very same entry at the order (`spotAt`); what the fog hides is
 * settled when the building would stand, and the holder becomes a survey.
 */
export function freeDeposits(view: PlayerView): ReadonlyArray<DepositPoint> {
  const held = depositHolders(view);
  return DEPOSIT_POINTS.filter((deposit) => !held.has(deposit.id));
}

/**
 * **Who is known to work each deposit** (map labels): mine (with the level standing, `null` while
 * only ordered) or a surveyed exploitation of anybody else's — its nation is not in the survey, so
 * the fog keeps it unsaid. `piece` is the label id of what stands on it (#445). A deposit absent
 * from the map is free.
 */
export function depositHolders(
  view: Pick<PlayerView, 'me' | 'surveyedInstallations'>,
): ReadonlyMap<
  string,
  { readonly mine: boolean; readonly level: number | null; readonly piece: string }
> {
  const holders = new Map<string, { mine: boolean; level: number | null; piece: string }>();
  const take = (lonLat: LonLat, mine: boolean, level: number | null, piece: string) => {
    const point = depositAt(lonLat);
    if (point !== null && !holders.has(point.id)) holders.set(point.id, { mine, level, piece });
  };
  for (const building of view.me.buildings)
    if (EXPLOITED_DEPOSITS[building.key] !== undefined)
      take(building.point, true, building.level, buildingLabelId(building));
  for (const order of pledgedBuildings(view))
    if (EXPLOITED_DEPOSITS[order.key] !== undefined)
      take(order.lonLat, true, null, buildingLabelId({ key: order.key, point: order.lonLat }));
  for (const seen of view.surveyedInstallations)
    if (EXPLOITED_DEPOSITS[seen.key] !== undefined)
      take(seen.point, false, null, `installation-${seen.id}`);
  return holders;
}

/** The player's standing outposts as the reach reads them. `reachKmOf` comes from the balance
 *  table (`convex/constants.ts`), which the pure domain may not import. */
export const reachesOf = (
  view: Pick<PlayerView, 'me'>,
  reachKmOf: (level: number) => number,
): Reach[] =>
  view.me.outposts
    .filter((outpost) => outpost.standsAt === null)
    .map((outpost) => ({
      id: outpost.id,
      lonLat: outpost.lonLat,
      reachKm: reachKmOf(outpost.level),
    }));

/**
 * **A point the player may build on**: on national soil, or within an outpost's reach — what the
 * pose refuses as `OUT_OF_REACH`, and what the sweep (#249) says « hors de portée ».
 */
export function depositReached(
  view: Pick<PlayerView, 'me'>,
  point: Pick<DepositPoint, 'lonLat' | 'country'>,
  reaches: ReadonlyArray<Reach>,
): boolean {
  const home = isNation(view.me.nation) ? ADM0_BY_NATION[view.me.nation] : null;
  return siteOfPoint(point.lonLat, point.country === home, reaches) !== null;
}

/**
 * **The placement rule, under the pointer** (ADR 0029). The facts are the view's and the map's;
 * the rule is `placementRefusal`, the very one `constructions.start` refuses with, so the ghost can
 * never offer a point the server sends back — save what the fog keeps from the player.
 */
export function aimVerdict(
  view: PlayerView,
  key: BuildingKey,
  aim: Aim,
  reaches: ReadonlyArray<Reach>,
): AimVerdict {
  return verdictAmong(view, key, aim, reaches, freeDeposits(view));
}

/** `aimVerdict`, the free deposits read once by a caller that asks about many points. */
function verdictAmong(
  view: PlayerView,
  key: BuildingKey,
  aim: Aim,
  reaches: ReadonlyArray<Reach>,
  open: ReadonlyArray<DepositPoint>,
): AimVerdict {
  const deposit = depositAt(aim.lonLat);
  const free = view.me.foundation.some((due) =>
    settlesDebt(due, { key, deposit: deposit?.deposit ?? null }),
  );
  if (aim.region === null) return { refusal: { code: 'NO_GROUND' }, free };
  /** **La relève** (ADR 0048 §3-4) : sans QG, un QG se pose gratis, à son heure, sur son sol libre
   *  — la fonction même du serveur (`hqRaiseRefusalOf`), sur la couleur que la vue sert. */
  if (key === 'hq' && withoutHqOf(view)) {
    const raise = raiseRefusalOfView(view, aim.region);
    if (raise !== null) return { refusal: raise, free: true };
  }
  if (aim.coastal === null && (key === 'port' || !aim.onLand))
    return { refusal: { code: 'COAST_PENDING' }, free };
  const around = aroundOf(view);
  const spot = {
    reached: depositReached(view, { lonLat: aim.lonLat, country: aim.region.country }, reaches),
    onLand: aim.onLand,
    deposit: deposit === null ? null : { key: deposit.deposit, taken: !open.includes(deposit) },
    coastal: aim.coastal === true,
    nearest: nearestBuilding(aim.lonLat, around),
    already:
      view.me.buildings.some((building) => building.key === key && building.captured !== true) ||
      pledgedBuildings(view).some((order) => order.key === key),
  };
  const refusal = placementRefusal(
    key,
    spot,
    view.me.hqLevel,
    view.buildCatalog[key].lockedBy,
    hqDisabledOf(view, view.loadedAt),
  );
  const raising = key === 'hq' && withoutHqOf(view);
  if (refusal === null) return { refusal: null, free: free || raising };
  if (refusal === 'TOO_CLOSE' && spot.nearest !== null) {
    return {
      refusal: { code: 'TOO_CLOSE', near: spot.nearest.key, km: BUILDING_SPACING_KM },
      free,
    };
  }
  return { refusal: { code: refusal as Exclude<PlacementRefusal, 'TOO_CLOSE'> }, free };
}

/**
 * **The standing twin a unique key aimed at its own point raises** (#579): the point is the
 * spacing, the same disc that refuses a neighbour as `TOO_CLOSE`. Elsewhere, and for any key
 * that may stand twice, nothing — the ghost keeps its refusal.
 */
export function raisableUnder(view: PlayerView, key: BuildingKey, lonLat: LonLat): Building | null {
  if (!UNIQUE_BUILDINGS.includes(key)) return null;
  return (
    view.me.buildings.find(
      (building) =>
        building.key === key &&
        building.captured !== true &&
        distanceKm(building.point, lonLat) < BUILDING_SPACING_KM,
    ) ?? null
  );
}

/** A free deposit a held key calls (#239), with what the pose would say on its very point. */
export type DepositCall = {
  readonly deposit: DepositPoint;
  /** `null`: the pose takes it — the magnet pulls and the thread aims at it. */
  readonly refusal: AimVerdict['refusal'];
};

/**
 * **The deposits a held exploitation calls** (#239): every free one of its kinds wakes on the
 * map, but only those `aimVerdict` would take attract — the very rule the server refuses with.
 * The deposit's own region and country stand in for the polygons: they are baked with its point.
 */
export function depositCalls(
  view: PlayerView,
  key: BuildingKey,
  kinds: ReadonlyArray<DepositKey>,
  reaches: ReadonlyArray<Reach>,
): DepositCall[] {
  const free = freeDeposits(view);
  return free
    .filter((deposit) => kinds.includes(deposit.deposit))
    .map((deposit) => ({
      deposit,
      refusal: verdictAmong(
        view,
        key,
        {
          lonLat: deposit.lonLat,
          region: { id: deposit.regionId, name: '', country: deposit.country },
          coastal: false,
          onLand: true,
        },
        reaches,
        free,
      ).refusal,
    }));
}

/** The nearest of some deposits to a point, and how far, `null` when there is none. */
export function nearestDeposit<T extends { readonly deposit: DepositPoint }>(
  calls: ReadonlyArray<T>,
  from: LonLat,
): { readonly call: T; readonly km: number } | null {
  let best: { call: T; km: number } | null = null;
  for (const call of calls) {
    const km = distanceKm(from, call.deposit.lonLat);
    if (best === null || km < best.km) best = { call, km };
  }
  return best;
}

/**
 * **Where the ghost leaps**: the closest of a list of points within `PLACING_SNAP_KM` of the
 * pointer, or the pointer itself.
 */
export function snapTo(pointer: LonLat, magnets: ReadonlyArray<LonLat>): LonLat {
  let best: LonLat = pointer;
  let bestKm = PLACING_SNAP_KM;
  for (const magnet of magnets) {
    const km = distanceKm(pointer, magnet);
    if (km <= bestKm) {
      best = magnet;
      bestKm = km;
    }
  }
  return best;
}

/**
 * Why **no point at all** takes a key — `null` when one may. Where the aim answers "not here",
 * this answers "nowhere yet", which is the only question the mobilisation order and the supply
 * chart ever ask: they name a building, never a ground.
 */
export type PlacementCondition =
  /** `card: null` — rien ne se pose avant le QG ; sinon la carte de recherche qui la tient. */
  | { readonly kind: 'locked'; readonly card: ResearchCard | null }
  | {
      readonly kind: 'deposit';
      readonly deposits: ReadonlyArray<DepositKey>;
      /** The nearest free one from the headquarters (#239), `null` before it or when none is. */
      readonly nearest: { readonly country: string; readonly km: number } | null;
    };

export type Placement = {
  readonly key: BuildingKey;
  /** `null` as soon as a point may take it. */
  readonly condition: PlacementCondition | null;
  /** Owed by the season's foundation: placed for nothing and standing at once. */
  readonly free: boolean;
};

/**
 * **Whether a key can go down anywhere at all.** A key a research card still holds names the
 * card; an exploitation with no free deposit of its kind the pose would take (`depositCalls`)
 * names the deposit, and the nearest free one. Everything else is a matter of aiming.
 */
export function placementOf(
  view: PlayerView,
  key: BuildingKey,
  /** The player's standing outposts (`reachesOf`): what the pose reads, point by point. */
  reaches: ReadonlyArray<Reach>,
  /** The deposits a debt of the foundation names, when it names one. */
  only?: ReadonlyArray<DepositKey>,
): Placement {
  const lockedBy = view.buildCatalog[key].lockedBy;
  const free = view.me.foundation.some((due) => due.key === key);
  const hqLevel = view.me.hqLevel;
  const impossible =
    !BUILDABLE_BUILDINGS.includes(key) ||
    (key === 'hq' ? hqLevel > 0 : hqLevel === 0) ||
    keyRefusal(key, hqLevel, lockedBy) !== null;
  if (impossible) {
    return { key, condition: { kind: 'locked', card: hqLevel === 0 ? null : lockedBy }, free };
  }
  const deposits = only ?? EXPLOITED_DEPOSITS[key];
  if (deposits === undefined) return { key, condition: null, free };
  // Une règle, une fonction (#239): the key opens when the pose would take one of its deposits.
  const calls = depositCalls(view, key, deposits, reaches);
  if (calls.some((call) => call.refusal === null)) return { key, condition: null, free };
  const hq = view.me.buildings.find((building) => building.key === 'hq')?.point;
  const nearest = hq === undefined ? null : nearestDeposit(calls, hq);
  return {
    key,
    condition: {
      kind: 'deposit',
      deposits,
      nearest: nearest === null ? null : { country: nearest.call.deposit.country, km: nearest.km },
    },
    free,
  };
}

/**
 * What holds a **raise** back, `null` when nothing does. Raising is not placing: the point is
 * already written and never moves (ADR 0029), so neither the spacing nor the deposit has anything
 * to say — which is why this reads the three refusals `constructions.start` can
 * still raise, and not `placementRefusal`.
 *
 * None of them is re-decided here. The queue and the headquarters ceiling arrive cooked in the
 * view (`me.construction`, `me.constructionQueue`, `building.cappedByHq`); the bill is the
 * served cost against the served stock. A fourth rule appearing in this function would mean the
 * view is short of a field — the answer is to serve it, never to guess it.
 */
export type UpgradeHold =
  /** Ground no standing outpost of the player's reaches (`OUT_OF_OUTPOST_REACH`) — the levels
   *  of the ones that stand, from which the text measures the widest reach. */
  | { readonly kind: 'outOfReach'; readonly outpostLevels: ReadonlyArray<number> }
  /** No headquarters yet: nothing rises before it (`HQ_FIRST`). */
  | { readonly kind: 'hqFirst' }
  /** Son QG désactivé ne lance plus de chantier (`BUILDING_DISABLED`, ADR 0046 §8). */
  | { readonly kind: 'hqDisabled' }
  /** An order already stands on this point — one entry per point, running or queued. */
  | { readonly kind: 'alreadyQueued' }
  /** Le QG ne passe pas son niveau maximal : le serveur refuse `MAX_LEVEL_REACHED`. */
  | { readonly kind: 'maxLevel'; readonly maximum: number }
  | { readonly kind: 'cappedByHq' }
  | {
      readonly kind: 'materials';
      readonly resource: ResourceKey;
      readonly needed: number;
      readonly available: number;
    };

/**
 * When the missing matter will be there. **A refusal that counts is a wall; a refusal that
 * dates itself is a plan** — "il faut 72 de charbon (0 disponibles)" tells a player he has
 * lost, "disponible dans 4 h 20" tells him to come back.
 *
 * `never` is the one that earns its place. When nothing produces the matter — no mine, so no
 * coal, ever — a countdown would be a lie, and the honest sentence names the building to
 * raise. The ceiling is its own case, `overCap`: the matter is produced, but a bill above what
 * the warehouses hold is not waiting on time, it is waiting on a warehouse. With no producer
 * as well, the producer comes first.
 */
export type Availability =
  | { readonly kind: 'now' }
  | { readonly kind: 'inMinutes'; readonly minutes: number }
  | { readonly kind: 'never' }
  | { readonly kind: 'overCap'; readonly cap: number };

export function availabilityOf(needed: number, held: Resource, stock: number): Availability {
  if (stock >= needed) return { kind: 'now' };
  if (held.ratePerHour <= 0) return { kind: 'never' };
  if (needed > held.cap) return { kind: 'overCap', cap: held.cap };
  return { kind: 'inMinutes', minutes: ((needed - stock) / held.ratePerHour) * 60 };
}

/**
 * **The price a tile reads**: nothing for a free foundation, a new building's price when the
 * kept level pays it or none stands, else the next level of the lowest standing one. With several
 * of a key, the server may debit another level by the aimed point (`convex/constructions.ts`):
 * flagged, not solved.
 */
export function tileCostOf(
  free: boolean,
  kept: number | null,
  lowest: { readonly nextLevelCost: Cost } | null,
  newCost: Cost,
): Cost {
  if (free) return {};
  return lowest === null || kept !== null ? newCost : lowest.nextLevelCost;
}

export type TileBillLine = {
  readonly resource: ResourceKey;
  readonly due: number;
  readonly held: number;
  readonly missing: number;
  readonly availability: Availability;
};

/**
 * **A tile's bill, line by line** — the price in the order the server refuses in (`PRICE_ORDER`),
 * each matter with what is held now, what is missing and when it will be there. An empty list
 * is a bill that can be paid. Which price is read (free, kept, new, raise) is the caller's.
 */
export function tileBillOf(
  cost: Cost,
  resourceOf: (resource: ResourceKey) => Resource,
  loadedAt: number,
  now: number,
): ReadonlyArray<TileBillLine> {
  return PRICE_ORDER.flatMap((resource) => {
    const due = cost[resource] ?? 0;
    if (due <= 0) return [];
    const reserve = resourceOf(resource);
    const stock = currentStock(reserve, loadedAt, now);
    // A negation, so that a stock which is not a number holds nothing.
    const held = stock >= 0 ? stock : 0;
    return [
      {
        resource,
        due,
        held,
        missing: held >= due ? 0 : due - held,
        availability: availabilityOf(due, reserve, held),
      },
    ];
  });
}

/** A raise as the rules read it — the facts both ends hold: `reached` (a standing outpost, or
 *  the home soil, covers the point), the headquarters level, an entry already on the point,
 *  and the headquarters ceiling. */
export type RaiseFacts = {
  readonly reached: boolean;
  readonly hqLevel: number;
  /** Son QG désactivé (`hqDisabledAt`, ADR 0046 §8) : il ne lance plus de chantier. */
  readonly hqDisabled: boolean;
  readonly queued: boolean;
  /** Le QG est à son dernier niveau (`MAX_HQ_LEVEL`) : rien d'autre ne s'élève au-delà de lui. */
  readonly atMaxLevel: boolean;
  readonly cappedByHq: boolean;
};

export type RaiseRefusal =
  | 'OUT_OF_OUTPOST_REACH'
  | 'HQ_FIRST'
  | 'BUILDING_DISABLED'
  | 'ALREADY_QUEUED_HERE'
  | 'MAX_LEVEL_REACHED'
  | 'CAPPED_BY_HQ';

/**
 * **The one rule for raising a building**, read by the tile in hand, the site sheet and
 * `constructions.start` alike (ADR 0015): the refusal is the server's code, in the server's
 * order. The bill is not here — it is the stock's, which only the screen reads live.
 */
export function raiseRefusalOf(facts: RaiseFacts): RaiseRefusal | null {
  if (!facts.reached) return 'OUT_OF_OUTPOST_REACH';
  if (facts.hqLevel === 0) return 'HQ_FIRST';
  if (facts.hqDisabled) return 'BUILDING_DISABLED';
  if (facts.queued) return 'ALREADY_QUEUED_HERE';
  if (facts.atMaxLevel) return 'MAX_LEVEL_REACHED';
  if (facts.cappedByHq) return 'CAPPED_BY_HQ';
  return null;
}

/** **Son QG est désactivé**, lu sur sa vue par la fonction même du serveur (`hqDisabledAt`). */
export const hqDisabledOf = (view: PlayerView, now: number): boolean =>
  hqDisabledAt(servedBuildings(view.me.buildings), now);

/** **La relève lue sur sa vue** : son sol est la région servie sous son site national, libre
 *  quand elle porte sa couleur. */
function raiseRefusalOfView(
  view: PlayerView,
  region: { readonly id: string; readonly country: string } | null,
  now = view.loadedAt,
): HqRaiseRefusal | null {
  const homeCountry = isNation(view.me.nation) ? ADM0_BY_NATION[view.me.nation] : '';
  /** Son sol est la région servie sous le site national (`{ outpostId: null }`) ; `null` est un
   *  sol qu'aucun de ses sites ne tient. */
  const homeRegions = view.me.regions.filter((one) => one.site?.outpostId === null);
  const linked = (id: string) => view.me.regions.find((one) => one.id === id)?.linked === true;
  return hqRaiseRefusalOf({
    now,
    hqFellAt: view.me.hqFellAt!,
    homeCountry,
    /** Sans visée, une région libre de son sol : il ne reste que ce qui tient sans lieu. */
    region:
      region === null
        ? { country: homeCountry, linked: true }
        : { country: region.country, linked: linked(region.id) },
    homeRegions: homeRegions.map((one) => ({ country: homeCountry, linked: one.linked })),
  });
}

/**
 * **Où en est la relève, avant toute visée** (ADR 0048 §3-4) : `null` s'il a son QG ; sinon
 * l'heure d'ouverture, et ce qui la retient sans lieu (trop tôt, sol tenu), à l'horloge de l'écran.
 * La fiche nation, la ligne « à faire » et la tuile du QG le disent.
 */
export function raiseStandingOf(
  view: PlayerView,
  now: number,
): { readonly opensAt: number; readonly refusal: HqRaiseRefusal | null } | null {
  if (!withoutHqOf(view)) return null;
  return {
    opensAt: view.me.hqFellAt! + HQ_RAISE_DELAY_MS,
    refusal: raiseRefusalOfView(view, null, now),
  };
}

/** **Il est sans QG** (ADR 0048 §2), lu sur sa vue par la fonction même du serveur (`withoutHqAt`). */
export const withoutHqOf = (view: PlayerView): boolean =>
  withoutHqAt(view.me.hqFellAt, view.me.buildings);

/** Le seul bâtiment qui plafonne seul : le QG au niveau `MAX_HQ_LEVEL`, les autres s'arrêtent à
 *  lui (`cappedByHq`). La règle du serveur (`convex/constructions.ts`) et de l'écran. */
export const atMaxHqLevel = (key: BuildingKey, level: number): boolean =>
  key === 'hq' && level >= MAX_HQ_LEVEL;

export function upgradeHold(building: Building, view: PlayerView, now: number): UpgradeHold | null {
  const refusal = raiseRefusalOf({
    reached: building.unreached !== true,
    hqLevel: view.me.hqLevel,
    hqDisabled: hqDisabledOf(view, now),
    // One entry per point: the server allows a single queued raise there.
    queued: pledgedBuildings(view).some((work) => samePoint(work.lonLat, building.point)),
    atMaxLevel: atMaxHqLevel(building.key, building.level),
    cappedByHq: building.cappedByHq,
  });
  switch (refusal) {
    case 'OUT_OF_OUTPOST_REACH':
      return {
        kind: 'outOfReach',
        outpostLevels: view.me.outposts
          .filter((outpost) => outpost.standsAt === null)
          .map((outpost) => outpost.level),
      };
    case 'HQ_FIRST':
      return { kind: 'hqFirst' };
    case 'BUILDING_DISABLED':
      return { kind: 'hqDisabled' };
    case 'ALREADY_QUEUED_HERE':
      return { kind: 'alreadyQueued' };
    case 'MAX_LEVEL_REACHED':
      return { kind: 'maxLevel', maximum: MAX_HQ_LEVEL };
    case 'CAPPED_BY_HQ':
      return { kind: 'cappedByHq' };
    case null:
      break;
  }

  // The first shortfall in resource order, never a list: a bill is paid whole or not at all
  // (`debit` checks every cost before debiting any), so naming one is naming the blockage.
  for (const resource of RESOURCES) {
    const needed = building.nextLevelCost[resource] ?? 0;
    if (needed === 0) continue;
    const available = currentStock(view.me.resources[resource], view.loadedAt, now);
    if (available < needed) return { kind: 'materials', resource, needed, available };
  }
  return null;
}

/**
 * **Ce qui empêche de monter un avant-poste**, `null` quand rien ne l'empêche — la règle de la
 * précision du 15/09 (ADR 0020 §10), lue par les deux bouts : le bouton du panneau de garnison
 * et la mutation qui met en file. Deux copies auraient divergé, et la divergence aurait été un
 * bouton qui offre ce que le serveur refuse (ADR 0015 : rien n'est grisé, la phrase dit
 * pourquoi).
 *
 * Quatre, et pas une de plus : le niveau maximal, la désactivation — *on ne rénove pas sous le
 * feu* —, une élévation déjà en file sur ce point, et la facture. Aucune garnison n'est exigée
 * et aucun palier de quartier général : l'avant-poste est déjà debout, monter n'est pas poser.
 */
export type OutpostRaiseHold =
  | { readonly kind: 'maxLevel'; readonly maximum: number }
  | { readonly kind: 'disabled' }
  | { readonly kind: 'hqDisabled' }
  | { readonly kind: 'alreadyQueued' }
  | {
      readonly kind: 'materials';
      readonly resource: ResourceKey;
      readonly needed: number;
      readonly available: number;
    };

/** L'avant-poste tel que la règle le lit — jamais un document, jamais une vue : les deux bouts
 *  n'ont pas les mêmes en main, et ils doivent poser la même question. */
export type OutpostRaise = {
  readonly level: number;
  readonly disabled: boolean;
  /** Son QG désactivé (ADR 0046 §8) : la file des chantiers est la sienne, il n'en lance plus. */
  readonly hqDisabled: boolean;
  /** Une élévation de **ce** point déjà payée et en file. Une seconde attendrait un niveau que
   *  la première n'a pas encore atteint, donc tarifé faux. */
  readonly queued: boolean;
  readonly stocks: Readonly<Record<ResourceKey, number>>;
};

export function outpostRaiseHold(
  outpost: OutpostRaise,
  cost: Cost,
  maximum: number,
): OutpostRaiseHold | null {
  if (outpost.level >= maximum) return { kind: 'maxLevel', maximum };
  if (outpost.disabled) return { kind: 'disabled' };
  if (outpost.hqDisabled) return { kind: 'hqDisabled' };
  if (outpost.queued) return { kind: 'alreadyQueued' };
  return shortfallOf(outpost.stocks, cost);
}

/** Le premier manque dans l'ordre des ressources, jamais une liste : une facture se paie
 *  entière ou pas du tout (`debit`), donc en nommer une est nommer le blocage. */
function shortfallOf(
  stocks: Readonly<Record<ResourceKey, number>>,
  cost: Cost,
): Extract<OutpostRaiseHold, { kind: 'materials' }> | null {
  for (const resource of RESOURCES) {
    const needed = cost[resource] ?? 0;
    if (needed === 0) continue;
    const available = stocks[resource];
    if (available < needed) return { kind: 'materials', resource, needed, available };
  }
  return null;
}

/**
 * **Ce qui empêche de choisir ou de changer de spécialisation** (ADR 0037 §3, §7, §11), lu par
 * la fiche, la rose et la mutation. Au niveau 1 le choix passe par l'élévation ; un point d'avant
 * la refonte, généraliste au niveau 2 ou 3, choisit une fois sans chantier ni acier — rien ne le
 * retient alors. Un point spécialisé change par un chantier : il doit être en service, sans autre
 * chantier en file, et payer sa facture (`respecialtyBill`).
 */
export type SpecialtyRefusal =
  | { readonly kind: 'levelOne' }
  | { readonly kind: 'held' }
  | Exclude<OutpostRaiseHold, { kind: 'maxLevel' }>;

export type SpecialtyChange = OutpostRaise & { readonly specialty: Specialty };

/** **L'élévation au niveau 2 porte le choix** (ADR 0037 §3) : un geste, un chantier. Lu par la
 *  mutation, la rose et la fiche ; le niveau 3 garde la spécialisation du niveau 2. */
export const raiseChoosesSpecialty = (level: number): boolean => level === 1;

/** **Le choix gratuit** (ADR 0037 §11) : le seul cas où un niveau 2 sans spécialisation existe. */
export const choosesFreely = (outpost: Pick<SpecialtyChange, 'level' | 'specialty'>): boolean =>
  outpost.level >= 2 && outpost.specialty === 'general';

export function specialtyRefusalOf(
  outpost: SpecialtyChange,
  specialty: ChosenSpecialty,
  bill: Cost,
): SpecialtyRefusal | null {
  if (outpost.level < 2) return { kind: 'levelOne' };
  if (outpost.specialty === specialty) return { kind: 'held' };
  if (choosesFreely(outpost)) return null;
  if (outpost.disabled) return { kind: 'disabled' };
  if (outpost.hqDisabled) return { kind: 'hqDisabled' };
  if (outpost.queued) return { kind: 'alreadyQueued' };
  return shortfallOf(outpost.stocks, bill);
}

/**
 * **Ce qui empêche de fonder**, `null` quand rien ne l'empêche (révision du 15/09 de l'ADR 0020
 * §10 : fonder se paie). La seule retenue qui vive ici est la facture — la composition de la
 * colonne et le sol sont l'affaire de `foundingRefusal`, que le serveur refuse avec —, et elle
 * est lue par les deux bouts : la rose n'offre pas la branche que `debit` refuserait.
 *
 * Même forme et même ordre que `outpostRaiseHold` : la première matière qui manque, jamais une
 * liste, parce qu'une facture se paie entière ou pas du tout.
 */
export function foundationHold(
  view: PlayerView,
  now: number,
): Extract<OutpostRaiseHold, { kind: 'materials' }> | null {
  for (const resource of RESOURCES) {
    const needed = view.outpostFoundation.cost[resource] ?? 0;
    if (needed === 0) continue;
    const available = currentStock(view.me.resources[resource], view.loadedAt, now);
    if (available < needed) return { kind: 'materials', resource, needed, available };
  }
  return null;
}

/** Les avant-postes qu'une élévation en file vise déjà — la lecture cliente de `queued`. */
export const pledgedOutposts = (view: PlayerView): ReadonlySet<string> =>
  new Set(pledgedWork(view).flatMap((work) => (work.outpostId === null ? [] : [work.outpostId])));

/**
 * **Ce qui empêche de raser**, `null` quand rien ne l'empêche (demande de Pierre, 15/09). Lu par
 * la rose, la fiche et la mutation — une seconde table aurait offert une branche que le serveur
 * refuse (ADR 0015).
 *
 * Le quartier général est le seul bâtiment qu'on ne rase pas (question 39). Son motif d'origine,
 * « jamais éliminé », est tombé avec l'ADR 0048 ; la règle tient parce que raser son QG pour le
 * relever ailleurs, gratis, serait un déplacement du QG à coût nul (ADR 0048 §7, à trancher par
 * Pierre). **Une capture en
 * cours retient** (ADR 0039 §5, décision (b) du 04/11) : sans elle, raser annulerait la prise,
 * et l'Évacuation en ferait un repli sans perte. Toutes les nations.
 *
 * **Rien ici ne parle d'une file de démolition** : raser est immédiat — il n'y a pas de chantier
 * à attendre, donc pas d'état « déjà en cours » à lire. Le jour où la démolition prendrait du
 * temps, c'est ici que la retenue viendrait.
 */
export type DemolitionRefusal = 'NOT_YOURS' | 'HQ_NEVER_DEMOLISHED' | 'DEMOLITION_UNDER_CAPTURE';

/** Le bâtiment tel que la règle le lit — jamais un document, jamais une vue : les deux bouts
 *  n'ont pas les mêmes en main, et ils doivent poser la même question. */
export type Demolition = {
  readonly key: BuildingKey;
  /** Trouvé parmi les siens : un mât adverse relevé n'est pas un bâtiment qu'on rase. */
  readonly mine: boolean;
  /** Une capture qui court sur lui — pas une arrêtée faute d'infanterie. */
  readonly underCapture: boolean;
};

export const demolitionRefusalOf = (building: Demolition): DemolitionRefusal | null =>
  !building.mine
    ? 'NOT_YOURS'
    : building.key === 'hq'
      ? 'HQ_NEVER_DEMOLISHED'
      : building.underCapture
        ? 'DEMOLITION_UNDER_CAPTURE'
        : null;

/**
 * **Un chantier commencé ne s'annule plus** (#587, décision du 19/11) : la file entière se rend, la
 * tête qui court non — elle a déjà consommé le temps de la file, et la reprendre à mi-chemin
 * ouvrirait un aller-retour gratuit entre matière et temps. Le serveur (`constructions.cancel`) et
 * la tête de file, qui dit sa phrase à la place du bouton, lisent cette seule fonction.
 */
/**
 * **Un chantier a commencé** dès qu'il a été daté, et le reste figé sous un QG désactivé
 * (ADR 0046 §8) : il a consommé du temps de la file. Le seul prédicat de ce qui se rembourse
 * (annuler, raser, démanteler) et de la tête que la vue sert.
 */
export const workStarted = (work: {
  readonly finishesAt: number | null;
  readonly frozenMs?: number | undefined;
}): boolean => work.finishesAt !== null || work.frozenMs !== undefined;

export const cancelWorkRefusalOf = (work: {
  readonly started: boolean;
}): 'CONSTRUCTION_ALREADY_STARTED' | null => (work.started ? 'CONSTRUCTION_ALREADY_STARTED' : null);

/** Une capture telle que le refus la lit, des deux côtés : ce qu'elle vise, et si elle court. */
export type Siege = { readonly targetId: string; readonly stoppedAt?: number | null };

/**
 * **Une capture court-elle sur l'une de ces cibles ?** Le seul prédicat du refus de raser et de
 * démanteler (#450) : une capture arrêtée faute d'infanterie ne retient rien.
 */
export const besieged = (sieges: ReadonlyArray<Siege>, targetIds: ReadonlyArray<string>): boolean =>
  sieges.some((siege) => (siege.stoppedAt ?? null) === null && targetIds.includes(siege.targetId));

/** La lecture cliente de `underCapture` : les captures que je subis. */
export const underCaptureOf = (view: PlayerView, buildingId: string): boolean =>
  besieged(
    view.captures
      .filter((capture) => capture.side === 'defender')
      .map((capture) => ({ targetId: capture.target.id, stoppedAt: capture.stoppedAt })),
    [buildingId],
  );

/**
 * **La réserve de l'Évacuation industrielle** (ADR 0039 §5) : un niveau par type, le plus haut
 * rasé. Vide pour toute nation sans l'atout, qui n'y écrit jamais.
 */
export type Evacuated = PlayerView['me']['evacuated'];

export const keptOf = (reserve: Evacuated, key: BuildingKey): number | null =>
  reserve.find((held) => held.key === canonicalBuildingKey(key))?.level ?? null;

/** La réserve après qu'un niveau y entre : le plus haut des deux reste. */
export function keeping(reserve: Evacuated, key: BuildingKey, level: number): Evacuated {
  const canonical = canonicalBuildingKey(key);
  const held = keptOf(reserve, canonical);
  if (held !== null && held >= level) return reserve;
  return [...reserve.filter((one) => one.key !== canonical), { key: canonical, level }];
}

/** La réserve après la pose qui la consomme. */
export const spending = (reserve: Evacuated, key: BuildingKey): Evacuated =>
  reserve.filter((one) => one.key !== canonicalBuildingKey(key));

/**
 * **Le niveau auquel une pose de la réserve sort du chantier** : le niveau gardé, sous le plafond
 * du QG (rien ne monte au-dessus de lui, `cappedByHq`), jamais sous le premier. `finish` le lit à
 * l'échéance, l'écran avec le QG d'aujourd'hui.
 */
export const keptLevelOf = (kept: number, hqLevel: number): number =>
  Math.max(1, Math.min(kept, hqLevel));

/**
 * **Ce qu'un rasage garde**, `null` sans l'atout : le niveau que la réserve tiendra, et s'il ne
 * change rien (un niveau rasé qui ne dépasse pas la réserve). La fiche le dit avant le clic, la
 * mutation l'écrit après — un seul calcul.
 */
export function evacuationOf(
  asset: Asset | null,
  reserve: Evacuated,
  building: { readonly key: BuildingKey; readonly level: number },
): { readonly level: number; readonly unchanged: boolean } | null {
  if (asset !== 'industrialEvacuation') return null;
  const held = keptOf(reserve, building.key);
  const unchanged = held !== null && held >= building.level;
  return { level: unchanged ? held : building.level, unchanged };
}

/**
 * **Ce qui empêche de démanteler son propre avant-poste** (décision de Pierre, 16/09), `null`
 * quand rien ne l'empêche. Deux empêchements, lus par la rose et par la mutation — une seconde
 * table aurait offert une branche que le serveur refuse (ADR 0015).
 *
 * **Un chantier n'en est pas un** : un point qui n'est pas encore debout se démantèle comme les
 * autres, et ce qui est en file s'annule selon la règle de la file. Ce qu'on retire là est une
 * promesse, pas une bâtisse.
 *
 * **Servir un mouvement retient, en revanche.** Un point dans la portée duquel une colonne
 * marche a pu chiffrer son allure : le retirer sous ses pieds ferait bouger un horaire déjà
 * annoncé. La lecture est `isServed`, servie au client par `serving`,
 * et il n'y en a pas deux.
 */
export type OutpostDismantleRefusal = 'NOT_YOURS' | 'OUTPOST_SERVING' | 'DISMANTLE_UNDER_CAPTURE';

/** L'avant-poste tel que la règle le lit — jamais un document, jamais une vue : les deux bouts
 *  n'ont pas les mêmes en main, et ils doivent poser la même question. */
export type OutpostDismantle = {
  readonly mine: boolean;
  readonly serving: boolean;
  /** Une capture qui court sur le point ou l'un des bâtiments qu'il ancre (#450) : démanteler
   *  les raserait, et annulerait la prise. */
  readonly besieged: boolean;
};

export const outpostDismantleRefusalOf = (
  outpost: OutpostDismantle,
): OutpostDismantleRefusal | null =>
  !outpost.mine
    ? 'NOT_YOURS'
    : outpost.serving
      ? 'OUTPOST_SERVING'
      : outpost.besieged
        ? 'DISMANTLE_UNDER_CAPTURE'
        : null;

/**
 * **Ce que l'entrepôt rasé fait perdre, matière par matière** (5a : rien n'est rendu, et le
 * stock au-dessus du nouveau plafond est écrêté). Vide pour tout ce qui ne stocke pas — et
 * `depot` historique compte comme un entrepôt, comme partout ailleurs depuis le 09/09.
 *
 * La popin de confirmation le dit en chiffres avant le clic, et le serveur l'applique après
 * (`clipToStorage`) : c'est la même soustraction, jamais deux.
 */
export function demolitionClipping(
  building: Building,
  view: PlayerView,
  now: number,
): ReadonlyArray<{ readonly resource: ResourceKey; readonly lost: number }> {
  if (canonicalBuildingKey(building.key) !== 'warehouse') return [];
  return RESOURCES.flatMap((resource) => {
    const held = view.me.resources[resource];
    const stock = currentStock(held, view.loadedAt, now);
    const lost = stock - (held.cap - view.storageCapPerLevel * building.level);
    return lost > 0 ? [{ resource, lost }] : [];
  });
}

/**
 * **How far a site has risen, 0 to 1** — the share of its duration already spent. The view
 * serves only the minutes left; the duration is the scale's (`buildMinutes`), the same the
 * server dated the site by, so the share is read and not invented. Clamped: a site dated
 * under an older scale, or a clock a little ahead, never overflows.
 */
export const riseOf = (minutesLeft: number, totalMinutes: number): number =>
  totalMinutes <= 0 ? 1 : Math.min(1, Math.max(0, 1 - minutesLeft / totalMinutes));

/**
 * **A building site as the board stands it** (mode chantier): paid and waiting its turn — a
 * plan inked on the ground —, a first level rising, or a standing building raised a level. Only
 * the head of the queue is dated (`constructionQueue` carries no due time, and none is invented
 * here); a queued raise draws nothing, the building already stands. An outpost's works stay on
 * its own mast.
 */
export type WorkSite = {
  /** La ligne de travail (`me.construction` ou `me.constructionQueue`) que ce mât porte. */
  readonly workId: string;
  readonly phase: 'queued' | 'rising' | 'raising';
  readonly key: BuildingKey;
  readonly regionId: string;
  readonly regionName: string;
  /** Where the works stand (ADR 0029). */
  readonly point: LonLat | null;
  /** The level the works will stand at. */
  readonly level: number;
  /** Its place in the queue, 0 at the head. */
  readonly rank: number;
  readonly finishesAt: number | null;
  /** What the whole level lasts: the catalog's for a first level, the building's for a raise. */
  readonly minutes: number;
  /** **Figé** sous son QG désactivé (ADR 0046 §8) : ce qu'il lui reste, qui ne décompte pas. */
  readonly frozenMinutesLeft?: number;
};

/** **How far a site has risen at `now`** (`riseOf`) : a frozen one holds where it stopped, an
 *  undated one stands whole. The one reading of the crane and of the poster. */
export const siteRiseAt = (
  site: Pick<WorkSite, 'finishesAt' | 'minutes' | 'frozenMinutesLeft'>,
  now: number,
): number =>
  site.finishesAt === null
    ? 1
    : riseOf(site.frozenMinutesLeft ?? (site.finishesAt - now) / 60_000, site.minutes);

type RisingWork = Pick<
  NonNullable<PlayerView['me']['construction']>,
  'id' | 'key' | 'outpostId' | 'point' | 'regionId' | 'regionName' | 'minutesLeft'
> & { readonly minutes?: number; readonly kept?: number; readonly frozen?: true };

export function workSitesOf(
  me: Pick<PlayerView['me'], 'buildings' | 'construction' | 'constructionQueue' | 'hqLevel'>,
  catalog: Readonly<Record<BuildingKey, BuildSpec>>,
  loadedAt: number,
): WorkSite[] {
  const sites: WorkSite[] = [];
  /** Le chantier de tête, seul à monter. */
  const rising = (work: RisingWork, rank: number) => {
    if (work.outpostId !== null || work.key === 'outpost') return;
    const key = work.key;
    const at = work.point;
    const standing =
      at === null
        ? undefined
        : me.buildings.find((building) => samePoint(building.point, at) && building.key === key);
    sites.push({
      workId: work.id,
      phase: standing === undefined ? 'rising' : 'raising',
      key,
      regionId: work.regionId,
      regionName: work.regionName,
      point: work.point,
      level:
        standing === undefined
          ? work.kept === undefined
            ? 1
            : keptLevelOf(work.kept, me.hqLevel)
          : standing.level + 1,
      rank,
      finishesAt: loadedAt + work.minutesLeft * 60_000,
      ...(work.frozen === true ? { frozenMinutesLeft: work.minutesLeft } : {}),
      /** Dated at the start: the length the server wrote, not today's headquarters level. */
      minutes:
        work.minutes ?? (standing === undefined ? catalog[key].minutes : standing.nextLevelMinutes),
    });
  };
  if (me.construction !== null) rising(me.construction, 0);
  me.constructionQueue.forEach((queued, k) => {
    if (queued.outpostId !== null || queued.key === 'outpost' || queued.level !== 1) return;
    sites.push({
      workId: queued.id,
      phase: 'queued',
      key: queued.key,
      regionId: queued.regionId,
      regionName: queued.regionName,
      point: queued.point,
      level: queued.kept === undefined ? 1 : keptLevelOf(queued.kept, me.hqLevel),
      rank: k + 1,
      finishesAt: null,
      minutes: catalog[queued.key].minutes,
    });
  });
  return sites;
}
