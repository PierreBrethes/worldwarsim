import { withoutHqAt } from './integrity';
import { searcherLevel } from './research';
import { loadCapacityOf, loadsAt, loopBaseOf } from './logistics';
import type { PlayerView, TroopStation, TroopView } from './player-view';
import type { BuildingKey } from './ids';
import { PROJECTION_BY_DOMAIN, isProjectionKey, marchingTroopIds, projectionKeyOf } from './troops';

/**
 * **Les premiers pas** (ADR 0027 §2) : six gestes à faire dans la vraie partie, pas une partie
 * d'essai. Chacun se lit dans l'état qu'il laisse, jamais dans un clic sur « suivant » ; ce qui
 * passe vite (un mouvement arrive, un lot se forme) est retenu par la place une fois vu.
 *
 * L'ordre suit ce qu'une place neuve permet : rien ne bouge avant le QG, qui amène la première
 * troupe et le camion ; ramasser vient tôt parce qu'une exploitation hors du socle ne rapporte
 * rien sans lui (ADR 0041) ; l'avant-poste vient en dernier parce qu'il demande le plus.
 */
export const FIRST_STEPS = ['hq', 'move', 'harvest', 'form', 'research', 'deliver'] as const;

export type FirstStep = (typeof FIRST_STEPS)[number];

/** La liste ouverte, ou passée — on la reprend depuis l'aide. `folded` : retenu avant #607, lu comme `open`. */
export type FirstStepsShown = 'open' | 'folded' | 'skipped';

/** What the place keeps: the steps once seen done, and how the list stands. */
export type FirstSteps = {
  readonly done: ReadonlyArray<FirstStep>;
  readonly shown: FirstStepsShown;
};

/** What the bubble says, named here and worded in `fr.firstSteps.cue`. */
type CueSay =
  | 'hq'
  | 'move'
  | 'tiles'
  | 'pieces'
  | 'center'
  | 'research'
  | 'truck'
  | 'load'
  | 'outpost'
  | 'exploitation'
  | 'harvest'
  | 'toLoading';

/** Where the bubble stands — over a rack of the personal board, or on the map under a piece or
 *  a mast — and what it says there. */
export type FirstStepCue =
  | {
      readonly kind: 'rack';
      readonly rack: 'tiles' | 'research';
      readonly say: CueSay;
      /** The tile the bubble names: it points at that one, not at whichever stands under it. */
      readonly tile: BuildingKey;
    }
  | { readonly kind: 'map'; readonly station: TroopStation; readonly say: CueSay };

const filled = (load: Readonly<Record<string, number>> | undefined): boolean =>
  load !== undefined && Object.values(load).some((amount) => amount > 0);

/** **Une exploitation qui entasse** (ADR 0041 §1) : la fondation sous son plafond n'a pas de tas. */
const heapingIds = (view: PlayerView): ReadonlySet<string> =>
  new Set(
    view.me.buildings.flatMap((building) =>
      building.heap !== undefined && building.heap.cap > 0 ? [building.id] : [],
    ),
  );

/** **Ce que le QG offre** (`garrisonTheGift`, `convex/constructions.ts`) : une compagnie et un
 *  camion. Former se lit au-delà, sans quoi le cadeau cocherait le pas. */
const beyondTheGift = (troops: ReadonlyArray<TroopView>): boolean => {
  const count = (wanted: (troop: TroopView) => boolean) => troops.filter(wanted).length;
  return (
    count((troop) => troop.role === 'infantry' && troop.tier === 1) > 1 ||
    count((troop) => troop.role === 'landTransport') > 1 ||
    troops.some(
      (troop) => troop.role !== 'landTransport' && (troop.role !== 'infantry' || troop.tier !== 1),
    )
  );
};

/**
 * **The steps this view shows done** — in what is under way, and in the durable trace each
 * gesture leaves, so that a place already played checks its steps on the first look: a troop
 * stood away from the headquarters has moved, a troop other than the gift company was formed,
 * a depot holding something or a delivery told in the journal was delivered.
 */
export function stepsDoneIn(view: PlayerView): ReadonlyArray<FirstStep> {
  const { me } = view;
  const mine = view.arcs.flatMap((arc) => (arc.state === 'mine' ? [arc] : []));
  const hqIds = new Set(
    me.buildings.flatMap((building) => (building.key === 'hq' ? [building.id] : [])),
  );
  const heaping = heapingIds(view);
  const seen: Readonly<Record<FirstStep, boolean>> = {
    hq: me.hqLevel > 0,
    move:
      mine.some((arc) => arc.type !== 'return') ||
      me.troops.some(
        ({ stationedAt: at }) =>
          at.kind === 'point' ||
          at.kind === 'outpost' ||
          (at.kind === 'building' && !hqIds.has(at.buildingId)),
      ),
    harvest: me.troops.some((troop) =>
      (troop.tour?.stops ?? []).some((stop) => stop.kind === 'site' && heaping.has(stop.id)),
    ),
    form: me.recruiting.length > 0 || beyondTheGift(me.troops),
    research: me.research.running !== null || me.research.researched.length > 0,
    deliver:
      mine.some((arc) => arc.delivery === true) ||
      me.outposts.some((outpost) => filled(outpost.depot)) ||
      /** Le retour d'une tournée qui ramasse se dit aussi `supplyDelivered`, sans charge livrée. */
      view.journal.some(
        (dispatch) => dispatch.kind === 'supplyDelivered' && dispatch.delivered !== undefined,
      ),
  };
  return FIRST_STEPS.filter((step) => seen[step]);
}

export const litStepOf = (done: ReadonlyArray<FirstStep>): FirstStep | null =>
  FIRST_STEPS.find((step) => !done.includes(step)) ?? null;

/** Nothing to learn in a Blitz, for an observer, or in a concluded season. Nor while his
 *  headquarters waits to be raised: the launch's steps would ask what `HQ_FIRST` refuses, and the
 *  raise has its own line in « à faire » (ADR 0048 §3). */
export const firstStepsApply = (view: PlayerView): boolean =>
  view.mode !== 'blitz' &&
  !view.me.defeated &&
  view.season.outcome.concludedAt === null &&
  !withoutHqAt(view.me.hqFellAt, view.me.buildings);

/** **The step on show** — the one lit, while the list is neither passed nor finished. */
export const shownStepOf = (view: PlayerView): FirstStep | null =>
  firstStepsApply(view) && view.firstSteps.shown !== 'skipped'
    ? litStepOf(view.firstSteps.done)
    : null;

/** Without an outpost of mine, the delivery begins by founding one. */
export const outpostFirst = (view: PlayerView): boolean => view.me.outposts.length === 0;

/** Where the gesture of a step is made, as this view allows it; `null` when nothing on the
 *  board can take it yet (no troop to lift). */
export function cueOf(step: FirstStep, view: PlayerView): FirstStepCue | null {
  const marching = marchingTroopIds(view.arcs);
  const standing = (wanted: (troop: TroopView) => boolean) =>
    view.me.troops.find(
      (troop) => wanted(troop) && !marching.has(troop.id) && troop.stationedAt.kind !== 'home',
    );
  const onPiece = (troop: TroopView | undefined, say: CueSay): FirstStepCue | null =>
    troop === undefined ? null : { kind: 'map', station: troop.stationedAt, say };
  /** A troop is formed by selecting its site on the map (#163): the bubble stands on its mast. */
  const onSite = (wanted: (key: BuildingKey) => boolean, say: CueSay): FirstStepCue => {
    const site = view.me.buildings.find((building) => wanted(building.key));
    return site === undefined
      ? { kind: 'rack', rack: 'tiles', say: 'tiles', tile: PROJECTION_BY_DOMAIN.land }
      : { kind: 'map', station: { kind: 'building', buildingId: site.id }, say };
  };
  switch (step) {
    case 'hq':
      return { kind: 'rack', rack: 'tiles', say: 'hq', tile: 'hq' };
    case 'move':
      return onPiece(
        standing(() => true),
        'move',
      );
    case 'form':
      return onSite(isProjectionKey, 'pieces');
    case 'research':
      return searcherLevel(view.me.buildings) !== null
        ? { kind: 'rack', rack: 'research', say: 'research', tile: 'researchCenter' }
        : { kind: 'rack', rack: 'tiles', say: 'center', tile: 'researchCenter' };
    case 'harvest': {
      const heaping = heapingIds(view);
      if (heaping.size === 0)
        return { kind: 'rack', rack: 'tiles', say: 'exploitation', tile: 'farm' };
      /** Une tournée part d'un point de chargement (`tourRefusalOf`), ou de la caserne quand un QG
       *  ou un entrepôt la boucle (`loopBaseOf`) : sans eux, le camion doit d'abord rentrer. */
      const loads = new Set(
        view.me.buildings.flatMap((building) =>
          loadsAt('landTransport').includes(building.key) ? [building.id] : [],
        ),
      );
      const ready = (troop: TroopView) => {
        const at = troop.stationedAt;
        if (at.kind === 'outpost') return true;
        if (at.kind !== 'building') return false;
        if (loads.has(at.buildingId)) return true;
        const here = view.me.buildings.find((building) => building.id === at.buildingId);
        return here !== undefined && loopBaseOf(troop.role, here, view.me.buildings) !== null;
      };
      const truck = standing((troop) => troop.role === 'landTransport' && ready(troop));
      if (truck !== undefined) return onPiece(truck, 'harvest');
      const away = standing((troop) => troop.role === 'landTransport');
      return away === undefined
        ? onSite((key) => key === projectionKeyOf('landTransport'), 'truck')
        : onPiece(away, 'toLoading');
    }
    case 'deliver': {
      if (outpostFirst(view))
        return onPiece(
          standing(() => true),
          'outpost',
        );
      const truck = standing((troop) => loadCapacityOf(troop.role) > 0);
      return truck === undefined
        ? onSite((key) => key === projectionKeyOf('landTransport'), 'truck')
        : onPiece(truck, 'load');
    }
  }
}
