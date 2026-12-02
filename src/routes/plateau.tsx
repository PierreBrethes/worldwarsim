import { campPinId, outpostPinId, pinsOf } from '@/domain/pins';
import { contactFacingsOf, contactsOf, pairingOf, stableFacings } from '@/domain/contacts';
import { PIN_APPROACH_DISTANCE } from '@/map/engine/pins';
import {
  DISPATCH_VIEW_DISTANCE,
  homeViewDistanceOf,
  PLACE_VIEW_DISTANCE,
} from './-plateau/view-distance';
import { useTokenDrag } from '@/map/TokenDrag';
import { boardsUnderTheEyes } from '@/map/cues';
import { loadReadingOf, sourceStockOf, type TokenSource } from './-plateau/load-reading';
import { Navigate, createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import { useConvex, useMutation, useQuery } from 'convex/react';
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { contactKm, outpostReachKm } from '../../convex/constants';
import { effectiveSpecialty, isOnWatch, lookoutKmOf, sameLiaison } from '@/domain/outposts';
import { drawnLiaisonsIn, holdsPatrolTroop, outpostNameIn, withoutPatrols } from '@/domain/patrol';
import { offersOf, type GroundFacts, type Offer, type OfferTarget } from '@/domain/offers';
import { fr } from '@/i18n/fr';
import { ControlsCard, CornerCard } from '@/map/ControlsCard';
import { isTyping } from '@/map/typing';
import { type Dismantled, type MapCombat, WorldMap } from '@/map/WorldMap';
import { homewardOf, REPORT_HOLD_MS, scenesToPlay } from '@/domain/combat-on-map';
import { withoutHeld } from '@/domain/journal';
import type { TakeDepot } from '@/map/MapLabels';
import type { DropVerdict, PieceClick } from '@/map/engine';
import {
  navigateOnce,
  readWindows,
  withWindow,
  withoutWindow,
  type BoardSearch,
  type BoardWindow,
} from './-plateau/board-search';
import { chipOf, forbiddenGroundOf } from '@/domain/drop-order';
import { aimPlaceOf, cargoOpenUnder, handAimOf } from './-plateau/hand-aim';
import { useHandAim } from './-plateau/useHandAim';
import { endingOf } from '@/domain/ending';
import { useOpenedOnce } from './-plateau/useOpenedOnce';
import { fallMomentOf, momentOf, type Moment } from '@/domain/moments';
import { useRaceRings } from './-plateau/useRaceRings';
import { raceLeadOf } from '@/domain/race-rings';
import { useHeldRegions } from './-plateau/useHeldRegions';
import { dropRefusalOf, useOrderPreview, type ChainedFirst } from './-plateau/useOrderPreview';
import {
  ChainTab,
  chainChipOf,
  firstPointOf,
  marchPreviewOf,
  secondDropOf,
  useChainKey,
  useEscapeKey,
} from './-plateau/blitzkrieg-hand';
import { chainRefusalOf } from '@/domain/blitzkrieg';
import { aimLabel, gateLabel } from '@/domain/labels';
import { useTourSheet } from './-plateau/useTourSheet';
import { TourSheet } from './-plateau/TourSheet';
import { usePlacing } from './-plateau/usePlacing';
import { BoardWindows } from './-plateau/BoardWindows';
import { SheetCount } from './-plateau/Window';
import { Shell } from '@/shell/Shell';
import { SelectionSheetReport, sheetHeight, sheetLift, type SheetCycle } from '@/shell/BottomSheet';
import { cycleOf, type FamilySpot } from '@/domain/family-cycle';
import { familiesOf, liftsAsPile } from './-plateau/board-families';
import { BareMapPort } from '@/shell/sole-surface';
import {
  forgetThen,
  garrisonRetouched as garrisonRetouchedBy,
  retouches,
  sheetAfterTouch,
  siteRetouched,
} from './-plateau/retouch';
import { useFrameOnOpen } from './-plateau/useFrameOnOpen';
import { MAT_LIFT, PHONE_LIFT, boardBottomPx, useNarrowScreen } from '@/shell/viewport';
import { HoldEntrance } from '@/shell/EntranceVeil';
import { ErrorScreen } from '@/shell/ErrorScreen';
import { StaleSeat } from '@/shell/StaleSeat';
import {
  buildLabels,
  ownerFlags,
  type MapLabel,
  type MapMarker,
  type Reach,
} from '@/domain/labels';
import { type BuildingKey } from '@/domain/ids';
import { produces } from '@/domain/economy';
import { isNation, nationInk } from '@/domain/nations';
import type { LonLat } from '@/domain/geo';
import { maquettesOf, sealedSites, useHeapInstant } from './-plateau/maquettes';
import { withVitrine } from './-plateau/vitrine';
import { producingSites, workingSites } from '@/domain/producing';
import type { Atlas } from '@/domain/atlas';
import type { Foundation } from '@/map/engine/sea';
import { loadRegionIndex, type HoveredRegion } from '@/domain/world';
import { placesOf, type Place } from '@/domain/place-search';
import {
  compassOf,
  type Compass,
  type CompassAction,
  type CompassTarget,
  type OrderAction,
  isOrder,
} from '@/domain/compass-rose';
import { atAirfieldOf, boardPlacesOf } from '@/domain/compass-logistics';
import { MapButtons, type Corner } from './-plateau/MapButtons';
import { armedColumn, freeCapacityOf } from '@/domain/armed-column';
import {
  courseOfArc,
  courseRefusalOf,
  nextCourseTurnAt,
  steersCourse,
} from '@/domain/carrier-doctrine';
import { positionAt } from '@/domain/interception';
import { pilePieces } from '@/domain/pile-pieces';
import {
  buildingLabelId,
  razingStill,
  leavingStill,
  campsOf,
  campsShown,
  markerOfStation,
  markersOf,
  mastPointsOf,
  objectiveMarkerId,
  strategicMarkerId,
  standingPilesOf,
  marchingPiecesOf,
  type MaquetteAt,
} from './-plateau/board-markers';
import { handReachOf, movementReachOf } from '@/domain/board-reach';
import { depositHolders, reachesOf } from '@/domain/construction';
import { sweepCandidates } from '@/domain/deposit-sweep';
import type { DepositKey } from '@/domain/ids';
import type { SweepRequest } from '@/map/SweepOverlay';
import { SweepButton } from '@/shell/SweepButton';
import {
  aimAt,
  carry,
  clickPile,
  composeHand,
  boardingDropOf,
  type Hand,
  type PileClick,
} from '@/domain/hand';
import {
  groupCompassOf,
  groupSlotsOf,
  holds,
  matchingOrder,
  squadLeadOf,
  toggleIn,
  type Selection,
} from '@/domain/selection';
import { SelectionBar } from './-plateau/SelectionBar';
import { carriersFor } from '@/domain/cargo-tag';
import type { DropHint, PieceFrom } from '@/map/DropHint';
import { openingFrameOf, playedTheatre } from '@/domain/theatres';
import {
  boardingRefusalDetails,
  disbandRefusalOf,
  disbandSpanKm,
  disbandSpotsAt,
  type DisbandGround,
} from '@/domain/movement-orders';
import {
  stackOf,
  type CombatReport,
  type JournalDispatch,
  type ReplayView,
  type PlayerView,
  type TroopStation,
  type TroopView,
} from '@/domain/player-view';
import { underwayOf, type RecruitmentDue, type Underway } from '@/domain/underway';
import {
  carrierIn,
  hasSiteSheet,
  formingSiteOf,
  isProjectionKey,
  opensSiteOnClick,
  marchingTroopIds,
  stationAtCombat,
  stationKeyOf,
  troopsAt,
  unitsOf,
  type MarchStation,
} from '@/domain/troops';
import { pilePlace, stationNames, type RegionAt } from '@/domain/station-name';
import { highlightOf, stackLabelId } from '@/domain/force-highlight';
import { useIndicatorToggles } from '@/data/indicatorToggles';
import { briefingSeen, markBriefingSeen } from '@/data/settings';
import { adoptSeason } from '@/data/adoptSeason';
import { convexClient } from '@/data/convexClient';
import { usePresence } from '@/data/presence';
import { useBoardView } from '@/data/useBoardView';
import { keepSeat, readSession, type Seat } from '@/data/session';
import { dismissEntrance, useEntering } from '@/data/entrance';
import { adaptServerView } from '@/data/serverView';
import { useTelegraph } from '@/data/telegraph';
import { errorCode, errorMessage, handleError, unexpected } from '@/data/errors';
import { notify } from '@/shell/notifications';
import { binPoint, centreOf, flyFlows, mapPoint, spent as flySpent } from '@/shell/flights';
import { useMapMotion } from '@/data/mapMotion';
import { useSupplyFlights } from './-plateau/useSupplyFlights';
import { GarrisonPanel } from './-plateau/GarrisonPanel';
import { DemolitionCard } from './-plateau/DemolitionCard';
import { DismantleCard } from './-plateau/DismantleCard';
import { RazeContext, razeOf } from './-plateau/RazeButton';
import {
  useSendOrder,
  useChangeCourse,
  wireOrigin,
  choiceOf,
  groupKeyOf,
  type OrderChoice,
  type Previewed,
  type Sent,
} from './-plateau/order-wire';
import { SentNotice } from './-plateau/SentNotice';
import { UnderwayColumn } from './-plateau/UnderwayColumn';
import { LayersGrid, LayersSheet } from '@/shell/LayersSheet';
import { GroundPanel } from './-plateau/GroundPanel';
import { cursorReading, depositsInRegion } from './-plateau/cursor-reading';
import { createScaleStore, PlaceStrip } from './-plateau/PlaceStrip';
import { CombatToasts } from './-plateau/CombatToasts';
import { useFrontSound } from './-plateau/FrontTape';
import { DispatchSheet } from './-plateau/DispatchSheet';
import { ReplayDeck, ReplayLaunch } from './-plateau/ReplayDeck';
import { heldUnlessReplay } from '@/map/frame-need';
import { REPLAY_MS, SINK_HOLD_MS, type ReplayStep } from '@/domain/replay';
import { WAIT_MS } from '@/map/engine/combats';
import { NextActions } from './-plateau/NextActions';
import { stepChipOf } from '@/domain/todo-chips';
import { FootBar } from '@/shell/foot';
import { debtKey } from './-plateau/FoundationRows';
import { BriefingSheet } from './-plateau/BriefingSheet';
import { FirstStepsList, useFirstSteps } from './-plateau/FirstSteps';
import { shownStepOf } from '@/domain/first-steps';
import { absenceTourOf } from '@/domain/absence-tour';
import type { MapMotion } from '@/domain/map-motion';
import { HandSheet } from './-plateau/HandSheet';
import { handOffersOf } from './-plateau/hand-offers';
import { offerPilesOf } from './-plateau/offer-piles';
import { LivePoster } from './-plateau/MapPoster';
import { posterOf } from '@/domain/map-poster';
import { LootCrateCard } from './-plateau/LootCrateCard';
import { BuildingCard } from './-plateau/BuildingCard';
import { buildingClickOf, garrisonDoorOf } from './-plateau/building-card';
import { CampBadge } from './-plateau/CampBadge';
import { ObjectiveBadge } from './-plateau/ObjectiveBadge';
import { StrategicPointBadge } from './-plateau/StrategicPointBadge';
import type { LootRumor } from './-plateau/JournalWindow';

/** **Le mât qu'on s'apprête à raser**, et l'endroit du geste. Un identifiant plutôt que la ligne
 *  de la vue : la vue se réinvalide sous la carte, et une copie prise au clic afficherait un
 *  niveau périmé au moment de confirmer. */
type Demolition = { buildingId: string; x: number; y: number };

/** **Le point qu'on s'apprête à démonter**, et l'endroit du geste — même contrat que `Demolition`
 *  et pour la même raison : l'identifiant voyage, la ligne se relit dans la vue. */
type Dismantling = { outpostId: string; x: number; y: number };

/** The garrison panel's subject and the point it is anchored to. */
type OpenGarrison = {
  readonly station: TroopStation;
  readonly preselect: ReadonlyArray<string>;
  readonly x: number;
  readonly y: number;
};

type OpenLoot = { readonly id: string; readonly x: number; readonly y: number };

/** Le camp relevé dont le cartouche est ouvert, et le point où il se pose. */
type OpenCamp = { readonly id: string; readonly x: number; readonly y: number };
type OpenObjective = { readonly id: string; readonly x: number; readonly y: number };

/** **La marche que la route chiffre sous un pointeur arrêté** (ADR 0026 §6), et le point où
 *  l'heure s'affiche. */
type RestAim = OrderChoice & { readonly x: number; readonly y: number };

const EMPTY_HAND: Hand = { kind: 'empty' };

/** Ce qu'une pile de la sélection a lu sur une cible : de quoi envoyer son propre ordre. */
type GroupRead = {
  readonly station: MarchStation;
  readonly troopIds: ReadonlyArray<string>;
  readonly compass: Compass | null;
};

/** L'identifiant que porte une pile sur la carte : son étiquette posée, ou sa garnison. */
const pileIdOf = (station: MarchStation): string =>
  station.kind === 'point' ? stackLabelId(station) : stationKeyOf(station);

/** **L'ordre qui vient de partir**, tant que le cartouche « transmis » le dit (refonte mobile,
 *  1d) : de quoi le suivre, et le nom de l'ordre que la branche portait. */
type SentOrder = Sent & { readonly order: string };

const WorkSheet = lazy(() =>
  import('./-plateau/WorkSheet').then((module) => ({ default: module.WorkSheet })),
);

const PersonalBoard = lazy(() =>
  import('./-plateau/PersonalBoard').then((module) => ({ default: module.PersonalBoard })),
);

/**
 * **Where a building is *used*, never where it is maintained.** One rule for all of them, so
 * that a click means the same thing everywhere: *see what this building does for me.* The
 * record is complete on purpose — a key added to the domain without a destination has to break
 * the compilation, never produce a dead click.
 */
const WINDOW_OF_BUILDING: Readonly<Record<BuildingKey, BoardWindow>> = {
  hq: 'personalBoard',
  farm: 'personalBoard',
  mine: 'personalBoard',
  oilWell: 'personalBoard',
  arsenal: 'personalBoard',
  warehouse: 'personalBoard',
  depot: 'personalBoard',
  listening: 'personalBoard',
  /** Le Centre de recherche ouvre l'arbre (#123). */
  researchCenter: 'research',
  barracks: 'site',
  airfield: 'site',
  port: 'site',
  /** La ville de la Blitz se lit dans sa modale : ce qu'elle verse, et qui s'y tient. */
  city: 'site',
};

export const Route = createFileRoute('/plateau')({
  validateSearch: (raw: Record<string, unknown>): BoardSearch => {
    const search: BoardSearch = {};
    if (typeof raw.country === 'string') search.country = raw.country;
    const windows = readWindows(raw);
    if (windows.length) search.windows = windows;
    if (typeof raw.building === 'string' && raw.building.length > 0) search.building = raw.building;
    if (typeof raw.season === 'string' && raw.season.length > 0) search.season = raw.season;
    if (typeof raw.report === 'string' && raw.report.length > 0) search.report = raw.report;
    return search;
  },
  /** **La saison d'une notification se retient avant le chargement, puis quitte l'adresse** : la
   *  redirection rejoue la route sans le paramètre, avec la place déjà active. */
  beforeLoad: async ({ search }) => {
    if (search.season === undefined) return;
    const { season, ...rest } = search;
    await adoptSeason(season, {
      token: readSession(),
      seatsOf: (token) =>
        convexClient === null
          ? Promise.resolve([])
          : convexClient.query(api.accounts.seats, { token }),
      keepSeat,
    });
    throw redirect({ to: '/plateau', search: rest, replace: true });
  },
  // The loader only fetches the atlas and the seat; the view comes from the subscription,
  // so the errors that used to surface here now surface at render — see `BoardError`.
  // Imported at the call: the router keeps a route's loader in the entry chunk, and this one
  // reads the engine's frame, so every page of the game, the public front page first, was
  // downloading three.js to show a sheet of paper.
  loader: () => import('@/data/loadGame').then((module) => module.loadGame()),
  pendingComponent: Loading,
  errorComponent: ({ error, reset }) => <BoardError error={error} reset={reset} />,
  component: Board,
});

/**
 * The outcomes of a failed board subscription. Three are ordinary and get a route of their own:
 * a season still in the lobby and a seat whose owner has not entered the war both send the
 * player back to the lobby, and a seat the server does not know gets dropped. Everything else
 * is a genuine failure and says so.
 */
function BoardError({ error, reset }: { error: unknown; reset: () => void }) {
  const code = errorCode(error);
  if (code === 'SEASON_NOT_LAUNCHED' || code === 'NOT_AT_WAR') {
    return <Navigate to="/salon" replace />;
  }
  if (code === 'NO_SEAT' || code === 'SEASON_GONE') return <StaleSeat to="/accueil" />;
  return <ErrorScreen error={error} reset={reset} />;
}

function Board() {
  const entry = Route.useLoaderData();
  if (entry.state === 'none') return <NoGame />;
  return <LiveBoard atlas={entry.atlas} ground={entry.ground} seat={entry.seat} />;
}

function NoGame() {
  const navigate = useNavigate();
  /** No board will come: this sheet is not read behind the entrance's veil. */
  useEffect(dismissEntrance, []);
  return (
    <div className="flex h-full items-center justify-center bg-[var(--desk)] px-6">
      <div className="hud paper-grain w-[520px] max-w-full border border-[var(--ink)] px-[30px] pt-[22px] pb-6 text-center">
        <p className="text-fine tracking-[.06em] text-[var(--ink-soft)] uppercase">
          {fr.board.unavailableKicker}
        </p>
        <h1 className="mt-3 border-t-2 border-b border-[var(--ink)] py-3 font-(family-name:--font-display) text-head leading-none font-extrabold tracking-[.03em] text-[var(--ink)] uppercase">
          {fr.board.noGameTitle}
        </h1>
        <p className="mt-4 text-body leading-[1.55] text-[var(--ink)]">{fr.board.noGameBody}</p>
        <button
          type="button"
          onClick={() => void navigate({ to: '/accueil' })}
          className="mt-5 w-full cursor-pointer border border-[var(--ink)] py-[10px] text-fine tracking-[.06em] text-[var(--ink)] uppercase hover:bg-[var(--ink)] hover:text-[var(--paper)]"
        >
          {fr.board.backHome}
        </button>
      </div>
    </div>
  );
}

function LiveBoard({ atlas, ground, seat }: { atlas: Atlas; ground: Foundation; seat: Seat }) {
  const { server, interrupted } = useBoardView(seat);
  usePresence(seat);
  // The adapted view is memoized because it is the identity every panel keys on: rebuilding
  // it on each render would redo the labels and the compass on every keystroke elsewhere. The
  // previous one lends its unchanged subtrees, so a new answer only renews what it changed.
  const previousView = useRef<PlayerView | null>(null);
  const view = useMemo(() => {
    if (server === undefined) return null;
    previousView.current = adaptServerView(server, previousView.current);
    return previousView.current;
  }, [server]);
  useFrontSound(view, seat.seasonId, interrupted);
  if (view === null) return <Loading />;
  return (
    <>
      {interrupted && (
        <div
          role="status"
          className="hud paper-grain fixed top-[calc(var(--board-top)/var(--hud-scale)_+_12px)] left-1/2 z-[var(--z-notice)] -translate-x-1/2 border border-l-[3px] border-[var(--critical)] px-3 py-2 text-fine text-[var(--ink)] float"
        >
          {fr.board.linkLost}
        </div>
      )}
      <BoardContent atlas={atlas} ground={ground} view={view} seat={seat} />
    </>
  );
}

function BoardContent({
  atlas,
  ground,
  view,
  seat,
}: {
  atlas: Atlas;
  ground: Foundation;
  view: PlayerView;
  seat: Seat;
}) {
  const routeSearch = Route.useSearch();
  const { country, windows = [], building: focused, report } = routeSearch;
  /**
   * **Une seule surface ouverte sous le seuil** (piste A, passe 2, qui révise le 15/09) : la pile
   * est rendue entière, et une fenêtre qu'une autre recouvre se ferme d'elle-même (`Window.tsx`) —
   * fermer celle du dessus rend la carte, pas la précédente.
   */
  const narrow = useNarrowScreen();
  const blitz = view.mode === 'blitz';
  /** A Blitz shows no ground card on hover alone; a country picked by click keeps its whole card. */
  const quietHover = blitz && country == null;
  /** La fiche de survol du sol est dépliée (#725) : la barrette n'a plus à dire « sous le curseur ». */
  const [groundOpen, setGroundOpen] = useState(false);
  const blitzTheatre = useMemo(
    () => playedTheatre({ mode: view.mode, theatre: view.theatre }),
    [view.mode, view.theatre],
  );
  const ending = endingOf(view);
  const navigate = useNavigate({ from: Route.fullPath });
  const [hoveredCountry, setHoveredCountry] = useState<string | null>(null);
  const [hoveredRegion, setHoveredRegion] = useState<HoveredRegion | null>(null);
  const [demolition, setDemolition] = useState<Demolition | null>(null);
  /** Les maquettes confirmées au rasage (#326) : la carte joue l'affaissement de celle que la vue
   *  suivante perd. */
  const [razing, setRazing] = useState<ReadonlyArray<string>>([]);
  const [leaving, setLeaving] = useState<ReadonlyArray<Dismantled>>([]);
  const [dismantling, setDismantling] = useState<Dismantling | null>(null);
  // Two sources for one accent: a thread caught anywhere along its length, and the pawn's own
  // label. They are separate because the render loop announces "nothing under the pointer" on
  // the frame after the pointer slides from one to the other, and a single variable would let
  // that echo erase the accent the other just lit.
  const [hoveredArc, setHoveredArc] = useState<string | null>(null);
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  /**
   * **The whole movement flow, in one direction.** A piece is lifted — off the map, or prepared
   * in a garrison —, put down on the map, confirmed — and the only way back is to put it back.
   * Nothing here can redirect a movement already gone: there is no state for it, and that is
   * the guarantee rather than a missing button (decision 13a).
   */
  const [garrison, setGarrison] = useState<OpenGarrison | null>(null);
  /** **La fiche d'un chantier**, au téléphone (#587) : la ligne de travail touchée sur la carte. */
  const [workId, setWorkId] = useState<string | null>(null);
  /** **La pièce en main, seule source** (ADR 0026 §6) : la colonne armée et la main du moteur
   *  en dérivent, et `clickPile` est la seule règle qui la change sur la carte. */
  const [hand, setHand] = useState<Hand>(EMPTY_HAND);
  /** **La première jambe posée d'une Guerre éclair** (ADR 0039 §6) : la main tient la colonne au
   *  point de la première cible, le temps de viser la seconde. */
  const [chain, setChain] = useState<ChainedFirst | null>(null);
  /** **Le dernier aperçu de la main** : au doigt, la rose s'ouvre au lever, quand l'arrêt qui
   *  avait mesuré la première jambe est déjà oublié. */
  const lastSeen = useRef<{ choice: OrderChoice; preview: Previewed } | undefined>(undefined);
  /** La dernière seconde jambe que le serveur a pesée sous la main, lue au lâcher. */
  const lastThen = useRef<
    { choice: OrderChoice; then: ReturnType<typeof useOrderPreview>['then'] } | undefined
  >(undefined);
  /** **Plusieurs piles prises ensemble** (#130) : Maj + clic, le lasso, ou au doigt l'appui long
   *  sur le plateau puis les touchers (`picking`). Levée, une pile choisie emmène les autres. */
  const [selection, setSelection] = useState<Selection>([]);
  const [picking, setPicking] = useState(false);
  /** Ce que G ou U n'ont pas pu faire, dit dans la barre jusqu'au prochain choix. */
  const [barRefusal, setBarRefusal] = useState<string | null>(null);
  /** Maj tenue au dernier appui : un clic sur une pile, figurine ou étiquette, la choisit. */
  const shifted = useRef(false);
  useEffect(() => {
    const read = (event: PointerEvent) => {
      shifted.current = event.shiftKey;
    };
    document.addEventListener('pointerdown', read, true);
    return () => document.removeEventListener('pointerdown', read, true);
  }, []);
  const [departures, setDepartures] = useState(0);
  /** Chaque levée est une fiche neuve : ses cases repartent de ce qu'on vient de prendre. */
  const [lifts, setLifts] = useState(0);
  /** **La main d'un glisser** : la pastille sous le pointeur dit tout, la fiche se tait le temps
   *  du geste (POC « Manipuler les pions »). */
  const [dragged, setDragged] = useState<Hand | null>(null);
  const column = useMemo(
    () => (hand.kind === 'held' ? armedColumn(view, hand.station, hand.troopIds) : null),
    [view, hand],
  );
  /** Ce que le moteur porte sous le pointeur : la pile posée ou la garnison d'où la main l'a
   *  prise, par l'identifiant que porte sa pile. */
  const forbidden = forbiddenGroundOf(column?.rule.roles ?? []);
  const holding = useMemo(
    () =>
      hand.kind === 'empty'
        ? null
        : {
            pileId: pileIdOf(hand.station),
            troopIds: hand.troopIds,
            forbidden,
          },
    [hand, forbidden],
  );
  const [resting, setResting] = useState<RestAim | null>(null);
  /** **La visée du doigt** (#586), sous le seuil : ce que le toucher a désigné et le verbe qui part
   *  par défaut. Elle reste après le lever du doigt et nourrit l'aperçu comme l'arrêt du pointeur ;
   *  fermer, reposer la pièce ou recomposer la main la retire. */
  const handAimState = useHandAim(hand);
  const { aim, verb: aimedVerb } = handAimState;
  /** La rose de la pile en main et sa cible, lues par la carte : la fiche y prend « fonder » et
   *  ses offres (`handOffersOf`). */
  const [heldRose, setHeld] = useState<{ compass: Compass; target: CompassTarget } | null>(null);
  const setHeldCompass = useCallback(
    (compass: Compass | null, target: CompassTarget | null) =>
      setHeld(compass === null || target === null ? null : { compass, target }),
    [],
  );
  const [sent, setSent] = useState<SentOrder | null>(null);
  /** La carte ouverte au coin bas-droit — une seule à la fois, la colonne ne déborde pas. */
  const [corner, setCorner] = useState<Corner | null>(null);
  /** **Sonder la carte** (#249) : la dernière espèce sondée, et l'onde en cours. La Blitz n'a pas
   *  de gisements : ni bouton, ni onde. */
  const [sweepSpecies, setSweepSpecies] = useState<DepositKey>('iron');
  const [sweep, setSweep] = useState<SweepRequest | null>(null);
  const launchSweep = useCallback(
    (species: DepositKey) => {
      setSweepSpecies(species);
      setSweep({
        nonce: Date.now(),
        species,
        candidates: sweepCandidates(view, species, reachesOf({ me: view.me }, outpostReachKm)),
      });
    },
    [view],
  );
  const endSweep = useCallback(() => setSweep(null), []);
  const [sweepStatus, setSweepStatus] = useState<string | null>(null);
  const sweepButton = blitz ? null : (
    <SweepButton species={sweepSpecies} onSweep={launchSweep} status={sweepStatus} />
  );
  /** Les cases cochées du panneau de garnison ouvert — remontées pour la seule mise en avant :
   *  la composition reste au panneau, qui seul la soumet. */
  const [garrisonPicked, setGarrisonPicked] = useState<ReadonlyArray<string>>([]);
  /** De quoi nommer la région d'une pile, dès que la carte a chargé ses régions. */
  const [regionAt, setRegionAt] = useState<RegionAt | null>(null);
  const keepRegionAt = useCallback((lookup: RegionAt) => setRegionAt(() => lookup), []);
  /** De quoi nommer la maquette sous un point, dès que la carte est prête (#205). */
  const [maquetteAt, setMaquetteAt] = useState<MaquetteAt | null>(null);
  const keepMaquetteAt = useCallback((lookup: MaquetteAt) => setMaquetteAt(() => lookup), []);
  /** Le sol sous un point, lu comme la rose le lit : la fiche d'un camp y prend côte et pied (#588). */
  const [groundFacts, setGroundFacts] = useState<((lonLat: LonLat) => GroundFacts) | null>(null);
  const keepGroundFacts = useCallback(
    (lookup: (lonLat: LonLat) => GroundFacts) => setGroundFacts(() => lookup),
    [],
  );
  const [orderError, setOrderError] = useState<string | null>(null);
  /** L'échelle de la carte, lue par la barrette sans passer par le rendu du plateau (#721). */
  const [scaleStore] = useState(createScaleStore);
  const [focus, setFocus] = useState<{
    readonly ids: ReadonlyArray<string>;
    readonly places?: ReadonlyArray<LonLat>;
    readonly lift?: number;
    readonly distance?: number;
    readonly onPiece?: boolean;
    readonly nonce: number;
  } | null>(null);
  /**
   * **La dépêche ouverte depuis une notification d'attaque**, sous le seuil (lot mobile-3, §6),
   * par l'identifiant de son engagement. Au-dessus du seuil c'est le journal qui la porte en
   * manchette (`journalLead`) — une seule adresse, deux cadres.
   */
  const [openedReport, setOpenedReport] = useState<string | null>(null);
  const [journalLead, setJournalLead] = useState<string | null>(null);
  /** **Le rejeu en cours** (surface 4.7) : la vue servie, la phrase de sa dépêche, et ce que le
   *  bandeau commande — la carte le joue tant qu'il est là. */
  const [replay, setReplay] = useState<{
    readonly view: ReplayView;
    readonly said: string;
    readonly step: ReplayStep | null;
    readonly playing: boolean;
    readonly stepping: { readonly direction: 1 | -1; readonly nonce: number } | null;
  } | null>(null);
  /** Une pose de rose en cours, cachée sous une feuille si l'on n'y prend garde : un point qu'une
   *  surface basse va couvrir est remonté au-dessus d'elle (`WorldMap.reveal`). */
  const [reveal, setReveal] = useState<{
    readonly at: LonLat;
    readonly floor: number;
    readonly nonce: number;
  } | null>(null);
  /** La place que la feuille à l'aperçu peut prendre au pied du plateau : la rose s'ouvre
   *  au-dessus. L'aperçu épouse son contenu jusqu'à mi-hauteur, et la fiche d'une troupe armée,
   *  avec ses cibles, y monte (refonte mobile, 1b) : mesurée au tiers, elle laissait la troupe
   *  sous la feuille. */
  const [selectionSheet, setSelectionSheet] = useState<number | null>(null);
  /** **Ce que la surface ouverte couvre de la carte** : l'objet touché se recadre une fois,
   *  au-dessus d'elle, quand elle est mesurée (`useFrameOnOpen`). */
  /** Le sujet a déjà été cadré une fois : ce qui le sert encore (un cran lâché, le plateau qui se
   *  déplie) ne bouge la carte que s'il est caché. Remis à zéro par chaque nouvelle demande. */
  const reframing = useRef(false);
  const {
    ask,
    cancel: cancelFrame,
    forget: forgetFrame,
    replay: replayFrame,
  } = useFrameOnOpen<
    | { readonly kind: 'journey'; readonly ids: ReadonlyArray<string> }
    | { readonly kind: 'reveal'; readonly at: LonLat }
  >(
    selectionSheet === null ? null : selectionSheet + boardBottomPx(),
    useCallback((request, covered) => {
      if (request.kind === 'reveal')
        setReveal({ at: request.at, floor: covered, nonce: Date.now() });
      else
        setFocus({
          ids: request.ids,
          lift: covered / 2,
          onPiece: true,
          ...(reframing.current ? { hiddenBy: covered } : {}),
          nonce: Date.now(),
        });
    }, []),
    selectionSheet !== null || (focused ?? null) !== null,
  );
  const frameOnOpen = useCallback(
    (request: Parameters<typeof ask>[0]) => {
      reframing.current = false;
      ask(request);
    },
    [ask],
  );
  const reframe = useCallback(
    (covered?: number) => {
      reframing.current = true;
      replayFrame(covered);
    },
    [replayFrame],
  );
  /** Une feuille lâchée sur un cran (peek, half) : ce qu'elle couvre, c'est son cran visé. */
  const stepSheet = useCallback((goal: number) => reframe(goal + boardBottomPx()), [reframe]);
  const sheetPorts = useMemo(() => ({ report: setSelectionSheet, onStep: stepSheet }), [stepSheet]);
  const pointAt = useRef<((clientX: number, clientY: number) => LonLat | null) | null>(null);
  const keepPointAt = useCallback((lookup: typeof pointAt.current) => {
    pointAt.current = lookup;
  }, []);
  const [selectedRumorId, setSelectedRumorId] = useState<string | null>(null);
  const [selectedLoot, setSelectedLoot] = useState<OpenLoot | null>(null);
  const [selectedCamp, setSelectedCamp] = useState<OpenCamp | null>(null);
  const [selectedObjective, setSelectedObjective] = useState<OpenObjective | null>(null);
  const [selectedPoint, setSelectedPoint] = useState<OpenObjective | null>(null);
  /** La fiche d'un de mes bâtiments, au bureau (#671) : posée au clic, ou au centre sans point. */
  const [selectedBuilding, setSelectedBuilding] = useState<OpenObjective | null>(null);
  const toggles = useIndicatorToggles();
  const hoveredMovement = hoveredLabel ?? hoveredArc;
  const lootRumors = useQuery(api.lootRumors.list, seat);
  const searchArea = useMemo(() => {
    const rumor = lootRumors?.find((candidate) => candidate.id === selectedRumorId);
    if (rumor === undefined) return null;
    return {
      center: [rumor.center.lon, rumor.center.lat] as LonLat,
      radiusKm: rumor.radiusKm,
      state: rumor.state,
    };
  }, [lootRumors, selectedRumorId]);

  /**
   * **Le repère des panneaux est le plateau, jamais la fenêtre.** Ils sont posés en absolu dans
   * ce cadre — qui commence sous la manchette et le bandeau, et à droite du rail — alors que le
   * clic arrive en coordonnées d'écran. Les convertir contre `document.body` les décalait de la
   * hauteur des barres et de la largeur du rail ; le décalage a grandi avec le bandeau des
   * ressources, et un cartouche qui ne tombe pas sur son sprite ne désigne plus rien.
   */
  const board = useRef<HTMLDivElement>(null);
  /** Le point du plateau où poser un panneau. Sans pointeur — une ligne de la carte « à faire
   *  maintenant » ouvre la même porte au clavier comme à la souris — il se pose au centre plutôt
   *  que dans le coin haut-gauche, où il masquerait le bandeau. */
  const boardPoint = useCallback((clientX?: number, clientY?: number) => {
    const rect = board.current?.getBoundingClientRect();
    if (clientX === undefined || clientY === undefined)
      return { x: (rect?.width ?? 0) / 2, y: (rect?.height ?? 0) / 2 };
    return { x: clientX - (rect?.left ?? 0), y: clientY - (rect?.top ?? 0) };
  }, []);

  /**
   * **En visée, sous le seuil, un toucher choisit** : la fiche d'un camp, d'un objectif ou d'une
   * caisse prendrait la place de la visée — une surface à la fois — et la désarmerait sous le
   * doigt qui nomme sa destination. La rose s'ouvre seule, comme au clic droit.
   */
  const aimingOnPhone = narrow && column !== null;

  /** **Une seule fermeture par feuille** : le bouton, le lancer, la carte nue, le retour et le
   *  toucher de l'objet déjà ouvert passent tous par ces fonctions (#584). */
  const closeLoot = useCallback(() => setSelectedLoot(null), []);
  const closeCamp = useCallback(() => setSelectedCamp(null), []);
  const closeObjective = useCallback(() => setSelectedObjective(null), []);
  const closePoint = useCallback(() => setSelectedPoint(null), []);
  const closeBuilding = useCallback(() => setSelectedBuilding(null), []);
  /** **Une seule fiche de carte à la fois** : chaque ouvreur ferme les quatre autres, par ici.
   *  `keep` nomme celle qu'il va basculer lui-même, que son retouché doit encore lire ouverte. */
  const closeMapSheets = useCallback(
    (keep?: 'camp' | 'objective' | 'point' | 'loot' | 'building') => {
      if (keep !== 'camp') setSelectedCamp(null);
      if (keep !== 'objective') setSelectedObjective(null);
      if (keep !== 'point') setSelectedPoint(null);
      if (keep !== 'loot') setSelectedLoot(null);
      if (keep !== 'building') setSelectedBuilding(null);
    },
    [],
  );
  /** Passé sous le seuil téléphone, la fiche du bureau n'a plus de surface : elle ne survit pas. */
  useEffect(() => {
    if (narrow) setSelectedBuilding(null);
  }, [narrow]);

  const openLoot = useCallback(
    (ids: ReadonlyArray<string>, clientX: number, clientY: number) => {
      const first = ids[0];
      if (first === undefined || aimingOnPhone) return;
      closeMapSheets('loot');
      setSelectedLoot((previous) => {
        const rank = previous === null ? -1 : ids.indexOf(previous.id);
        const id = ids[(rank + 1) % ids.length] ?? first;
        return sheetAfterTouch(narrow, previous, { id, ...boardPoint(clientX, clientY) });
      });
    },
    [boardPoint, aimingOnPhone, narrow, closeMapSheets],
  );

  const openCamp = useCallback(
    (campId: string, clientX: number, clientY: number) => {
      if (aimingOnPhone) return;
      closeMapSheets('camp');
      setSelectedCamp((previous) =>
        sheetAfterTouch(narrow, previous, { id: campId, ...boardPoint(clientX, clientY) }),
      );
    },
    [boardPoint, aimingOnPhone, narrow, closeMapSheets],
  );

  const openObjective = useCallback(
    (objectiveId: string, clientX: number, clientY: number) => {
      if (aimingOnPhone) return;
      closeMapSheets('objective');
      setSelectedObjective((previous) =>
        sheetAfterTouch(narrow, previous, { id: objectiveId, ...boardPoint(clientX, clientY) }),
      );
    },
    [boardPoint, aimingOnPhone, narrow, closeMapSheets],
  );
  const openStrategic = useCallback(
    (pointId: string, clientX: number, clientY: number) => {
      if (aimingOnPhone) return;
      closeMapSheets('point');
      setSelectedPoint((previous) =>
        sheetAfterTouch(narrow, previous, { id: pointId, ...boardPoint(clientX, clientY) }),
      );
    },
    [boardPoint, aimingOnPhone, narrow, closeMapSheets],
  );

  /** Un relevé que le délai a périmé emporte le cartouche qui le lisait : la carte ne garde pas
   *  ouverte une fiche sur une ligne que le serveur ne sert plus (ADR 0024 §2). */
  useEffect(() => {
    setSelectedCamp((previous) =>
      previous !== null && !view.camps.some((camp) => camp.id === previous.id) ? null : previous,
    );
  }, [view.camps]);

  /** A negative observation removes the private marker and any card still attached to it. */
  useEffect(() => {
    setSelectedLoot((previous) =>
      previous !== null &&
      !view.lootSightings.some((sighting) => sighting.id === previous.id && sighting.present)
        ? null
        : previous,
    );
  }, [view.lootSightings]);

  const select = useCallback(
    (name: string | null) => {
      void navigate({
        search: (previous) => {
          const { country: _dropped, ...rest } = previous;
          return name ? { ...rest, country: name } : rest;
        },
        replace: true,
      });
    },
    [navigate],
  );
  const selectRumor = useCallback(
    (rumor: LootRumor) =>
      setSelectedRumorId((selected) => (selected === rumor.id ? null : rumor.id)),
    [],
  );

  /**
   * **One selection state, two doors.** The widget's *stationnaire* card and the building's own
   * mast open this same panel with the same troops pre-checked — never two flows for one thing.
   * The camera goes to the mast either way, so the panel always names something one can see.
   */
  /** Une troupe en route n'est pas posée : elle pend du mouvement qui la porte, et c'est son
   *  pion qui la dessine. La même exclusion que le widget, lue sur la même liste. */
  const marching = useMemo(() => marchingTroopIds(view.arcs), [view.arcs]);

  /** Une pile partie, tombée, ou une Blitz — une pièce par unité, pas d'escouade — sort de la
   *  sélection d'elle-même. */
  const chosen = useMemo(
    () =>
      blitz || view.me.defeated
        ? []
        : selection.filter(
            (station) => troopsAt(view.me, stationKeyOf(station), marching).length > 0,
          ),
    [blitz, view.me, selection, marching],
  );
  const selectedPiles = useMemo(() => chosen.map(pileIdOf), [chosen]);
  /** La pièce en main emmène la sélection quand elle en est. */
  const grouped = hand.kind === 'held' && chosen.length >= 2 && holds(chosen, hand.station);
  /** **Ce que la Guerre éclair peut prendre en main** : une colonne seule, ni groupée ni reprise
   *  en mer. Maj, la languette et la pastille lisent la même condition. */
  const chainable =
    hand.kind === 'held' && !grouped && hand.course === undefined && view.me.asset === 'blitzkrieg';
  const chainKey = useChainKey(chainable && chain === null);
  const clearSelection = useCallback(() => {
    setSelection([]);
    setPicking(false);
    setBarRefusal(null);
  }, []);
  const choose = useCallback((next: (was: Selection) => Selection) => {
    setSelection(next);
    setBarRefusal(null);
  }, []);

  /** Fermée, la garnison lâche aussi le cadrage qu'elle avait demandé : un cran lâché ensuite ne
   *  doit pas ramener la carte sur elle. */
  const closeGarrison = useMemo(
    () => forgetThen(forgetFrame, () => setGarrison(null)),
    [forgetFrame],
  );
  const garrisonRetouched = useCallback(
    (station: TroopStation) =>
      garrisonRetouchedBy(
        narrow,
        garrison === null ? null : stationKeyOf(garrison.station),
        stationKeyOf(station),
      ),
    [narrow, garrison],
  );

  const openGarrison = useCallback(
    (station: TroopStation, preselect: ReadonlyArray<string>, at: { x: number; y: number }) => {
      setHand(EMPTY_HAND);
      /** **Un observateur lit sa garnison, il ne la compose plus** (décision du 31/08) : les
       *  cases partent avec `observing` et « préparer » avec elles, mais le panneau s'ouvre —
       *  une porte qui ne s'ouvre que parfois se lit comme une panne, et ses troupes restent
       *  les siennes à regarder. */
      setGarrison({ station, preselect, ...at });
      setGarrisonPicked(preselect);
      const marker = markerOfStation({ me: view.me }, station);
      /** **Sous le seuil la garnison est une feuille à mi-hauteur** (A7) : la carte remonte le
       *  point au-dessus d'elle plutôt que de le cadrer dessous. */
      if (marker === null) return;
      if (narrow) frameOnOpen({ kind: 'journey', ids: [marker] });
      else {
        forgetFrame();
        setFocus({ ids: [marker], nonce: Date.now() });
      }
    },
    [view.me, narrow, frameOnOpen, forgetFrame],
  );

  /**
   * **Recentrer, jamais commander.** La fiche de nation nomme une adresse, le plateau est ce qui
   * s'y rend : une station qui a un marqueur est cadrée par lui, une pile posée par son point.
   */
  const locateStation = useCallback(
    (station: TroopStation, distance?: number) => {
      const marker = markerOfStation({ me: view.me }, station);
      if (marker !== null)
        setFocus({
          ids: [marker],
          ...(distance === undefined ? {} : { distance }),
          nonce: Date.now(),
        });
    },
    [view.me],
  );

  /** **En Blitz, une pièce par unité** (15/10) : les unités qui se tiennent à une adresse. */
  /** Ce que les règles de la main lisent à une adresse : la pile, qui dit qui porte qui, et en
   *  Blitz ses unités. */
  const unitsAt = useCallback(
    (station: MarchStation) => {
      const pile = troopsAt(view.me, stationKeyOf(station), marching);
      return blitz
        ? { pile, units: unitsOf(pile).map((unit) => unit.map((troop) => troop.id)) }
        : { pile };
    },
    [blitz, view.me, marching],
  );

  const liftHand = useCallback((next: Hand) => {
    setHand(next);
    setChain(null);
    lastSeen.current = undefined;
    lastThen.current = undefined;
    setLifts((count) => count + 1);
    setGarrison(null);
    setOrderError(null);
  }, []);

  const dropHand = useMemo(
    () =>
      forgetThen(forgetFrame, () => {
        setHand(EMPTY_HAND);
        setChain(null);
        lastSeen.current = undefined;
        lastThen.current = undefined;
        setResting(null);
      }),
    [forgetFrame],
  );

  /**
   * **Maj + clic, ou au doigt un toucher pendant qu'on choisit** (#130) : la pile entre dans la
   * sélection ou en sort, avec celle qu'on tenait. Sans Maj, un clic hors de la sélection la défait
   * et lève comme toujours ; sur une pile choisie, il lève le groupe.
   */
  const selectClick = useCallback(
    (click: PileClick): boolean => {
      if (blitz || view.me.defeated || click.kind !== 'pile') return false;
      if (shifted.current || picking) {
        const held = hand.kind === 'held' ? hand.station : null;
        choose((was) =>
          toggleIn(
            held === null || holds(was, held) || stationKeyOf(held) === stationKeyOf(click.station)
              ? was
              : [...was, held],
            click.station,
          ),
        );
        if (hand.kind === 'held') dropHand();
        return true;
      }
      if (chosen.length > 0 && !holds(chosen, click.station)) clearSelection();
      return false;
    },
    [blitz, view.me.defeated, picking, hand, chosen, choose, dropHand, clearSelection],
  );

  /** **Un clic sur une de mes piles** : il lève, repose, ou vise — `clickPile` décide, et le
   *  plateau rend vrai quand la pile cliquée devient la destination. */
  const applyPileClick = useCallback(
    (click: PileClick, clientX: number, clientY: number): boolean => {
      const move = clickPile(hand, click, unitsAt(click.station));
      if (move.kind === 'pose') return true;
      if (move.kind === 'drop') dropHand();
      else {
        // Une troupe de la pile déployée compose la main : la fiche, remontée sur la main, en
        // reprend les cases — et la caméra ne bouge pas sous le doigt qui coche.
        liftHand(move.hand);
        /** La fiche monte à l'aperçu : la pièce levée remonte au-dessus d'elle, sans quoi le
         *  toucher qui la repose tomberait sur la feuille. */
        const at = narrow && click.kind === 'pile' ? pointAt.current?.(clientX, clientY) : null;
        if (at) frameOnOpen({ kind: 'reveal', at });
        else forgetFrame();
      }
      return false;
    },
    [hand, liftHand, dropHand, narrow, unitsAt, frameOnOpen, forgetFrame],
  );

  /**
   * **Un clic sur un mât ouvre ce à quoi ce bâtiment sert**, et il n'y a plus qu'une réponse par
   * bâtiment (61a). Pour un site de projection c'est sa modale — ce qu'il forme et ce qu'il tient
   * debout, composition de pile comprise ; pour les autres, la surface où vit leur ligne. La clé
   * se lit dans la vue plutôt que dans l'URL, donc une instance rasée n'en trouve simplement
   * aucune.
   *
   * **Sauf quand une colonne s'y tient : ce à quoi le bâtiment sert, c'est alors elle.** Un
   * bâtiment sans modale de site — le quartier général au premier chef — n'a pas de cadre qui
   * porte une garnison, et la troupe offerte au lancement y stationne (`seasons.endow`). Elle se
   * lisait sur la fiche de nation et ne se manœuvrait nulle part : depuis la disparition du
   * widget de troupes (30/08), plus aucune porte n'ouvrait sa pile. Le mât garde donc **une**
   * destination — il n'y a jamais deux réponses au même clic, l'une exclut l'autre — mais elle
   * suit ce qui se tient là : une garnison quand il y en a une, la ligne du bâtiment sinon.
   */
  /** **Retourner à la même adresse ne pousse rien** (#584) : toucher le mât d'un site déjà
   *  sélectionné ne doit pas empiler une entrée que « retour » aurait à défaire. */
  const goTo = useCallback(
    (to: (previous: BoardSearch) => BoardSearch) => {
      navigateOnce(navigate, routeSearch, to);
    },
    [navigate, routeSearch],
  );
  /** **La porte d'une garnison de bâtiment** : une unité seule se lève comme le clic sur une pile
   *  (#301), plusieurs ouvrent le panneau. Le mât la prend pour les bâtiments sans fiche, la ligne
   *  « Garnison » de la fiche pour les autres. */
  const enterGarrison = useCallback(
    (buildingId: string, clientX?: number, clientY?: number) => {
      const station: TroopStation = { kind: 'building', buildingId };
      const garrison = troopsAt(view.me, stationKeyOf(station), marching);
      const door = garrisonDoorOf(view.me.defeated, garrison);
      if (door === 'lift') {
        const click: PileClick = {
          kind: 'pile',
          station,
          troopIds: garrison.map((troop) => troop.id),
        };
        if (selectClick(click)) return true;
        applyPileClick(click, clientX ?? window.innerWidth / 2, clientY ?? window.innerHeight / 2);
        return true;
      }
      if (door === 'panel') {
        if (garrisonRetouched(station)) closeGarrison();
        else openGarrison(station, [], boardPoint(clientX, clientY));
        return true;
      }
      return false;
    },
    [
      view.me,
      marching,
      selectClick,
      applyPileClick,
      garrisonRetouched,
      closeGarrison,
      openGarrison,
      boardPoint,
    ],
  );
  const buildingGarrison = useMemo(() => {
    if (selectedBuilding === null) return null;
    const { id, x, y } = selectedBuilding;
    const garrison = troopsAt(
      view.me,
      stationKeyOf({ kind: 'building', buildingId: id }),
      marching,
    );
    if (garrisonDoorOf(view.me.defeated, garrison) === null) return null;
    return {
      units: unitsOf(garrison).length,
      onOpen: () => {
        closeBuilding();
        enterGarrison(id, x, y);
      },
    };
  }, [selectedBuilding, view.me, marching, closeBuilding, enterGarrison]);
  const openBuilding = useCallback(
    (buildingId: string, clientX?: number, clientY?: number) => {
      const standing = view.me.buildings.find((candidate) => candidate.id === buildingId);
      if (standing === undefined) return;
      /** **Sous le seuil, le toucher en visée agit et ne lit pas** : il lit *et* agit au repos, et
       *  la modale fermait la visée qu'il venait de diriger sur ce mât — un port ne pouvait plus
       *  être visé du doigt. */
      if (narrow && column !== null) return;
      /** **En Blitz, un bâtiment qui tient une de mes unités la lève** (retour de Pierre, 15/10) :
       *  il ne recrute pas tant qu'elle y est (U6), et l'unité sortie d'une formation n'avait
       *  qu'une porte, la modale, ses cases puis « préparer ». */
      if (blitz && !view.me.defeated) {
        const station: TroopStation = { kind: 'building', buildingId };
        const unit = unitsAt(station).units?.[0];
        if (unit !== undefined) {
          liftHand({ kind: 'held', station, troopIds: unit });
          return;
        }
      }
      /** **Au bureau, en Mondiale, le mât d'un de mes bâtiments ouvre sa fiche** (#671) : ce qu'il
       *  rend, ce que coûte le niveau suivant. Le volet du plateau ne se déplie pas ; sa tuile
       *  s'allume. Une seule fiche de carte à la fois. */
      const sheet = buildingClickOf(
        narrow,
        view,
        buildingId,
        Date.now(),
        windows,
        troopsAt(view.me, stationKeyOf({ kind: 'building', buildingId }), marching),
      );
      if (sheet !== null) {
        setGarrison(null);
        setHand(EMPTY_HAND);
        setDemolition(null);
        setDismantling(null);
        forgetFrame();
        closeMapSheets('building');
        setSelectedBuilding({ id: buildingId, ...boardPoint(clientX, clientY) });
        goTo((previous) => ({
          ...previous,
          windows: sheet.windows,
          building: buildingId,
        }));
        return;
      }
      /** **En Mondiale, un site de projection se sélectionne** (#163, comme dans Warcraft III) :
       *  l'anneau sur son mât, et la bande du plateau personnel montre ce qu'il forme. Sa fiche
       *  s'ouvre depuis la bande. */
      /** Retoucher ce mât ne ferme rien : c'est une sélection, pas une feuille. */
      if (!blitz && !narrow && isProjectionKey(standing.key)) {
        setGarrison(null);
        setHand(EMPTY_HAND);
        forgetFrame();
        setFocus({ ids: [buildingLabelId(standing)], nonce: Date.now() });
        goTo((previous) => {
          const windows = (previous.windows ?? []).filter((open) => open !== 'site');
          return { ...withWindow({ ...previous, windows }, 'personalBoard'), building: buildingId };
        });
        return;
      }
      /** La modale ferme la visée en cours : elle est le début d'un ordre, pas son milieu. */
      /** **En Blitz tout bâtiment tenu a sa modale** : le QG forme l'infanterie, la ville dit ce
       *  qu'elle verse, et la garnison s'y compose comme dans une caserne. */
      const siteModal = opensSiteOnClick(view.mode, standing.key);
      /** Sa fiche est déjà ouverte : le doigt qui revient dessus la ferme (#584). */
      if (siteModal && siteRetouched(narrow, windows, focused, buildingId)) {
        void navigate({ search: (previous) => withoutWindow(previous, 'site') });
        return;
      }
      /** Le Centre de recherche a sa fiche au téléphone, comme un site : le retoucher la ferme. */
      const research = narrow && standing.key === 'researchCenter';
      if (
        research &&
        retouches(narrow, windows.includes('research') ? { id: focused ?? '' } : null, buildingId)
      ) {
        void navigate({ search: (previous) => withoutWindow(previous, 'research') });
        return;
      }
      if (siteModal || research) {
        setGarrison(null);
        setHand(EMPTY_HAND);
        setWorkId(null);
        if (narrow) frameOnOpen({ kind: 'journey', ids: [buildingLabelId(standing)] });
        else {
          forgetFrame();
          setFocus({ ids: [buildingLabelId(standing)], nonce: Date.now() });
        }
      } else if (enterGarrison(buildingId, clientX, clientY)) {
        /** **L'observateur garde la ligne, pas la pile** (décision du 31/08) : le panneau de
         *  garnison n'a qu'une sortie — « préparer » — et l'ouvrir à un défait promettrait
         *  l'ordre que `requirePlayable` refuse (`garrisonDoorOf` le dit). Son mât continue donc
         *  d'ouvrir la ligne du bâtiment, et ses troupes se lisent où elles se lisent déjà pour
         *  tous — la fenêtre Nation, une ligne par station (`stationGroups`). */
        return;
      }
      goTo((previous) => {
        const next = withWindow(previous, siteModal ? 'site' : WINDOW_OF_BUILDING[standing.key]);
        /** Un site resté ouvert se retargeterait sur ce bâtiment, qui n'a pas de fiche de site. */
        const windows = (next.windows ?? []).filter((open) => siteModal || open !== 'site');
        return { ...next, windows, building: buildingId };
      });
    },
    [
      navigate,
      boardPoint,
      view,
      marching,
      narrow,
      column,
      blitz,
      liftHand,
      unitsAt,
      frameOnOpen,
      forgetFrame,
      focused,
      windows,
      goTo,
      enterGarrison,
      closeMapSheets,
    ],
  );

  /** **Le mât d'un chantier ouvre sa fiche** (#587), au téléphone : le doigt qui y revient la ferme. */
  const openWork = useCallback(
    (id: string) => {
      setGarrison(null);
      setHand(EMPTY_HAND);
      closeMapSheets();
      setWorkId((open) => (retouches(narrow, open === null ? null : { id: open }, id) ? null : id));
      const at = [view.me.construction, ...view.me.constructionQueue].find(
        (work) => work?.id === id,
      )?.point;
      if (at) frameOnOpen({ kind: 'reveal', at });
    },
    [narrow, view.me.construction, view.me.constructionQueue, frameOnOpen, closeMapSheets],
  );

  /**
   * **La porte d'un avant-poste, ouverte depuis « à faire maintenant »** (précision du 15/09).
   * Le mât se recadre et le panneau de garnison s'ouvre — c'est là que vit l'élévation, et le
   * même geste que `openBuilding` donne à une caserne au repos. Il n'y a pas de position d'écran
   * à viser : la ligne se clique au bas-gauche, le panneau s'ancre au centre.
   */
  const openOutpost = useCallback(
    (outpostId: string) => {
      const station: TroopStation = { kind: 'outpost', outpostId };
      openGarrison(station, [], { x: window.innerWidth / 2, y: window.innerHeight / 2 });
    },
    [openGarrison],
  );

  /**
   * **L'étiquette d'une adresse à moi** : une pile posée se lève entière (ADR 0026 §6) ; un
   * avant-poste ouvre sa garnison (ses figurines, elles, lèvent la pile), d'où « préparer » met la pile en
   * main. **Un observateur ne lève rien** (décision du 31/08) : il lit la pile au panneau.
   */
  const openStack = useCallback(
    (station: TroopStation, clientX: number, clientY: number): boolean => {
      if (station.kind !== 'point' || view.me.defeated) {
        if (garrisonRetouched(station)) closeGarrison();
        else openGarrison(station, [], boardPoint(clientX, clientY));
        return false;
      }
      const troopIds = troopsAt(view.me, stationKeyOf(station), marching).map((troop) => troop.id);
      const click: PileClick = { kind: 'pile', station, troopIds };
      if (selectClick(click)) return false;
      return applyPileClick(click, clientX, clientY);
    },
    [
      openGarrison,
      closeGarrison,
      garrisonRetouched,
      boardPoint,
      view.me,
      marching,
      applyPileClick,
      selectClick,
    ],
  );

  /**
   * The fan the right click opens. Armed, it holds **only** the marches the server will accept
   * for that target — same function, same rule (ADR 0015). Unarmed, it is the ordinary fan.
   */
  /** Ce que la pile armée peut encore charger (`freeCapacityOf`). */
  const freeCapacity = useMemo(
    () => (column === null ? 0 : freeCapacityOf({ me: view.me }, column.troopIds)),
    [column, view.me],
  );

  const tourSheet = useTourSheet(seat, view, setOrderError);
  /** **La rose d'une pile de la sélection**, lue comme si elle était en main. */
  const pileCompass = useCallback(
    (target: CompassTarget, station: MarchStation, troopIds: ReadonlyArray<string>) =>
      compassOf(
        target,
        view,
        armedColumn(view, station, troopIds).rule,
        station,
        freeCapacityOf(view, troopIds),
        troopIds,
        Date.now(),
      ),
    [view],
  );
  /** Ce que chaque pile de la sélection a lu, par la cible de l'ordre du groupe : l'envoi y
   *  reprend la branche de chacune. */
  const groupReads = useRef(new Map<string, ReadonlyArray<GroupRead>>());
  /** L'envoi du groupe, qui lit l'aperçu, l'envoi et la fin du geste déclarés plus bas. */
  const groupSend = useRef<(reads: ReadonlyArray<GroupRead>, action: CompassAction) => void>(
    () => {},
  );
  /** **La sélection lue sur une cible** : la pile en main d'abord, puis les autres entières. */
  const readGroup = useCallback(
    (target: CompassTarget, lead: Hand & { kind: 'held' }, others: Selection) => {
      const reads: ReadonlyArray<GroupRead> = [
        { station: lead.station, troopIds: lead.troopIds },
        ...others.map((station) => ({
          station,
          troopIds: troopsAt(view.me, stationKeyOf(station), marching).map((troop) => troop.id),
        })),
      ].map((pile) => ({ ...pile, compass: pileCompass(target, pile.station, pile.troopIds) }));
      const group = groupCompassOf(
        reads.map((read) => read.compass),
        groupSlotsOf(
          view,
          reads.map((read) => read.troopIds),
        ),
      );
      for (const action of group?.actions ?? [])
        if (isOrder(action)) groupReads.current.set(groupKeyOf(action), reads);
      return group;
    },
    [view, marching, pileCompass],
  );
  const compassOfTarget = useCallback(
    (target: CompassTarget) =>
      grouped && hand.kind === 'held'
        ? readGroup(
            target,
            hand,
            chosen.filter((station) => stationKeyOf(station) !== stationKeyOf(hand.station)),
          )
        : compassOf(
            target,
            view,
            column?.rule ?? null,
            column?.station ?? null,
            freeCapacity,
            column?.troopIds ?? null,
            Date.now(),
          ),
    [view, column, freeCapacity, grouped, hand, chosen, readGroup],
  );

  const motion = useMapMotion();
  useSupplyFlights(view, motion);
  const foundHere = useMutation(api.movements.foundOutpostHere);
  const startConstruction = useMutation(api.constructions.start);
  const raiseOutpost = useMutation(api.constructions.raiseOutpost);
  const boardTransport = useMutation(api.movements.board);
  const disembark = useMutation(api.movements.disembark);
  const bombard = useMutation(api.movements.bombard);
  const startPatrol = useMutation(api.patrols.start);
  const recallPatrol = useMutation(api.patrols.recall);
  /** **Rappeler une ronde en route** (#376), d'« En cours » ou de l'étiquette de sa colonne. */
  const recallPatrolNow = useCallback(
    (troopId: string) =>
      void recallPatrol({ ...seat, troopId: troopId as Id<'troops'> }).catch((problem: unknown) =>
        handleError(problem, setOrderError),
      ),
    [recallPatrol, seat],
  );
  /** **Lancer une ronde** (#376), de la carte ou de la fiche : la main se repose à l'issue. */
  const launchPatrol = useCallback(
    (troopId: string, ends: readonly [string, string]) => {
      setOrderError(null);
      startPatrol({
        ...seat,
        troopId: troopId as Id<'troops'>,
        ends: ends.map((end) => end as Id<'outposts'>),
      }).then(
        () => {
          notify(fr.patrol.started, 'info');
          dropHand();
        },
        (problem: unknown) => {
          handleError(problem, setOrderError);
          dropHand();
        },
      );
    },
    [startPatrol, seat, dropHand],
  );
  const deliver = useMutation(api.logistics.deliver);
  const airdrop = useMutation(api.logistics.airdrop);
  const loadTransport = useMutation(api.logistics.load);
  /** **Charger** (ADR 0028 §4) : des jetons du plateau personnel ou d'un dépôt, glissés sur un
   *  transport ; la main montre alors toutes les étiquettes de transport. */
  const [carryingTokens, setCarryingTokens] = useState(false);
  const tokens = useTokenDrag<TokenSource>({
    stock: (from, resource) => sourceStockOf(view, from, resource, Date.now()),
    read: (from, carrierId, resource, picked) =>
      loadReadingOf(view, carrierId, from, resource, picked, Date.now()),
    drop: (_from, carrierId, resource, amount) => {
      setOrderError(null);
      const carrier = document.querySelector(`[data-carrier-id="${carrierId}"]`);
      const depot = typeof _from === 'string' ? undefined : _from.outpostId;
      loadTransport({ ...seat, troopId: carrierId as Id<'troops'>, resource, amount }).then(
        () => {
          // Confirmé : les jetons partent du bac, ou du dépôt, vers l'étiquette du transport.
          const lonLat = view.me.outposts.find((one) => one.id === depot)?.lonLat;
          const from = depot === undefined ? binPoint(resource) : lonLat && mapPoint(lonLat);
          if (carrier !== null && from)
            void flyFlows([{ resource, amount, from, to: centreOf(carrier) }], motion);
          notify(fr.logistics.loaded(amount, fr.resources[resource]), 'info');
        },
        (problem: unknown) => handleError(problem, setOrderError),
      );
    },
    onHold: setCarryingTokens,
  });
  /** Prendre au dépôt, toujours la même fonction : la carte ne se redessine pas pour une
   *  identité neuve (#189). La prise lit le glisser du dernier rendu. */
  const latestTokens = useRef(tokens);
  useEffect(() => {
    latestTokens.current = tokens;
  });
  const takeDepot = useCallback<TakeDepot>(
    (outpostId, resource, event) => latestTokens.current.start({ outpostId }, resource, event),
    [],
  );

  /** **L'ordre parti, la feuille se referme seule** (refonte mobile, 1d) : sous le seuil, le
   *  cartouche « transmis » prend le relais le temps qu'on le lise. */
  const afterSent = useCallback(
    (filed: Sent, label: string) => {
      if (narrow) setSent({ ...filed, order: label });
      setDepartures((count) => count + 1);
      dropHand();
    },
    [narrow, dropHand],
  );
  const sendOrder = useSendOrder(seat);
  const changeCourse = useChangeCourse(seat);
  /** **Tirer un passager hors de l'étiquette** (POC du 16/10) : il descend au pied de son
   *  transport, sur-le-champ — la règle de `movements.disembark`, que l'étiquette a déjà lue. */
  const disembarkFromTag = useCallback(
    (troopIds: ReadonlyArray<string>) => {
      setOrderError(null);
      disembark({ ...seat, troopIds: troopIds.map((troopId) => troopId as Id<'troops'>) }).catch(
        (problem: unknown) => handleError(problem, setOrderError),
      );
    },
    [disembark, seat],
  );
  /** **Un ordre en vol** : un second lâcher n'envoie pas les mêmes troupes deux fois, et la fiche
   *  attend son issue pour revenir. */
  const inFlight = useRef(false);
  const settle = useCallback(() => {
    inFlight.current = false;
    setDragged(null);
  }, []);
  const carryEnded = useCallback(() => {
    if (!inFlight.current) setDragged(null);
  }, []);
  /** **La pile en main monte à bord d'un transport** : l'embarquement de la rose et celui d'une
   *  pièce lâchée sur sa pile partent du même appel. */
  const boardHand = useCallback(
    (troopIds: ReadonlyArray<string>, carrierId: string) => {
      setOrderError(null);
      return boardTransport({
        ...seat,
        troopIds: troopIds.map((troopId) => troopId as Id<'troops'>),
        carrierId: carrierId as Id<'troops'>,
      });
    },
    [boardTransport, seat],
  );
  /** L'aperçu du serveur sous la main, lu par l'envoi pour nommer la destination. */
  const previewNow = useRef<{ choice: OrderChoice; preview: Previewed } | undefined>(undefined);
  const actOnCompass = useCallback(
    (action: CompassAction, at: { x: number; y: number }) => {
      /** **Un ordre de colonne en vol, une fois** : le second lâcher n'envoie pas les mêmes troupes
       *  deux fois, et la main ne se repose qu'à l'issue (refus compris). */
      const sendColumn = (send: () => Promise<Sent>, label: string) => {
        if (inFlight.current) return;
        inFlight.current = true;
        setOrderError(null);
        send().then(
          (filed) => {
            settle();
            afterSent(filed, label);
          },
          (problem: unknown) => {
            settle();
            handleError(problem, setOrderError);
            dropHand();
          },
        );
      };
      /** The chip already said no (#258): nothing goes to the server, and the hand says why. */
      const heldAtDrop = (order: OrderAction) => {
        const refusal = dropRefusalOf(previewNow.current, choiceOf(order));
        if (refusal === null) return false;
        setOrderError(refusal);
        dropHand();
        return true;
      };
      /** **La seconde cible lâchée** (Guerre éclair) : refusée, rien ne part, ni l'une ni l'autre,
       *  et le refus est dit (ADR 0015). */
      if (chain !== null) {
        if (column === null) return;
        const chosen = isOrder(action) ? choiceOf(action) : null;
        /** Le dernier verdict pesé : au doigt, la rose s'ouvre après l'arrêt qui l'a mesuré. */
        const drop = secondDropOf(view.me.asset, chain, chosen, lastThen.current, column.rule);
        if (drop.refusal !== null || chosen === null) {
          setOrderError(drop.refusal);
          dropHand();
          return;
        }
        const then = drop.then;
        sendColumn(
          () =>
            sendOrder(chain.station, column.troopIds, chain.first, chain.preview, chosen.aim).then(
              (filed) =>
                then === null
                  ? filed
                  : { ...filed, destination: fr.blitzkrieg.sent(filed.destination, then) },
            ),
          chain.first.label,
        );
        return;
      }
      switch (action.key) {
        /**
         * **L'élévation part de la carte, par la mutation d'`UpgradeControl` et pas une autre**
         * (décisions 54a et 57a). Le doublon est assumé — monter un niveau se fait ici et dans
         * les fenêtres — mais il n'y a toujours qu'un seul appelant de `constructions.start` par
         * surface, et c'est la même fonction que le serveur refuse. Le refus a déjà été lu par
         * `upgradeHold` avant l'ouverture ; ce qui reste est la course — deux clics dans la même
         * seconde — et elle se dit au bandeau d'erreur du plateau, comme un refus de fondation.
         */
        case 'upgrade':
          setOrderError(null);
          startConstruction({
            ...seat,
            building: action.buildingKey,
            regionId: action.regionId,
            point: { lon: action.point[0], lat: action.point[1] },
          }).then(
            () => {
              const raised = view.me.buildings.find(
                (one) => one.key === action.buildingKey && one.regionId === action.regionId,
              );
              flySpent(raised?.nextLevelCost ?? {}, action.point, motion);
            },
            (problem: unknown) => handleError(problem, setOrderError),
          );
          return;
        /**
         * **Raser demande une confirmation, et rien d'autre ne la demande** (demande du 15/09) :
         * c'est le seul ordre du jeu qui efface sans passe d'armes et sans contrepartie, donc la
         * carte au bout du geste énumère ce qui part avant que le mot *irréversible* soit lu.
         */
        case 'demolish':
          setOrderError(null);
          setDemolition({ buildingId: action.buildingId, x: at.x, y: at.y });
          return;
        /**
         * **La même mutation que le panneau de garnison** (décision du 16/09) : la rose ajoute
         * une porte à l'élévation d'un point, elle n'en ouvre pas une seconde. Le refus a déjà
         * été lu par `outpostRaiseHold` avant l'ouverture ; ce qui reste est la course, et elle
         * se dit au bandeau.
         */
        case 'raiseOutpost':
          setOrderError(null);
          raiseOutpost({
            ...seat,
            outpostId: action.outpostId as Id<'outposts'>,
            ...(action.specialty === null ? {} : { specialty: action.specialty }),
          }).catch((problem: unknown) => handleError(problem, setOrderError));
          return;
        /**
         * **Démanteler demande la même confirmation que raser**, et elle en dit davantage : un
         * point emporte la couleur de son sol et les mâts qu'il ancre, ce qu'aucune bulle
         * n'aurait la place d'énumérer.
         */
        case 'dismantle':
          setOrderError(null);
          setDismantling({ outpostId: action.outpostId, x: at.x, y: at.y });
          return;
        /** **Embarquer au point du transport est immédiat** (révision de l'ADR 0025, 15/10) : pas
         *  d'aperçu ni de slot, la pile armée monte à bord et la visée se referme. */
        case 'board':
          if (column === null) return;
          boardHand(column.troopIds, action.carrierId).then(dropHand, (problem: unknown) =>
            handleError(problem, setOrderError),
          );
          return;
        /** **Livrer** (ADR 0028 §4) : la pastille l'a dit, le transport part au lâcher. **Larguer** :
         *  l'avion part de même, paie l'aller-retour et rentre seul. */
        case 'deliver':
        case 'airdrop': {
          if (column === null || heldAtDrop(action)) return;
          const order = {
            ...seat,
            origin: wireOrigin(column.station),
            troopIds: column.troopIds.map((troopId) => troopId as Id<'troops'>),
          };
          sendColumn(
            () =>
              (action.key === 'deliver'
                ? deliver({ ...order, outpostId: action.outpostId as Id<'outposts'> })
                : airdrop({
                    ...order,
                    target:
                      action.target.kind === 'outpost'
                        ? { kind: 'outpost', outpostId: action.target.outpostId as Id<'outposts'> }
                        : {
                            kind: 'squad',
                            point: { lon: action.target.point[0], lat: action.target.point[1] },
                          },
                  })
              ).then((filed) => ({ ...filed, destination: action.destination })),
            action.label,
          );
          return;
        }
        case 'patrol':
          launchPatrol(action.troopId, action.ends);
          return;
        /** **Bombarder est immédiat** (B20) : la branche est l'ordre, aucune colonne ne part ;
         *  la pièce reste posée et la main se repose. */
        case 'bombard':
          setOrderError(null);
          bombard({
            ...seat,
            troopId: action.troopId as Id<'troops'>,
            target:
              action.target.kind === 'camp'
                ? { kind: 'camp', campId: action.target.campId as Id<'campSightings'> }
                : { kind: 'track', movementId: action.target.movementId as Id<'movements'> },
          }).then(dropHand, (problem: unknown) => handleError(problem, setOrderError));
          return;
        /** **L'ordre part au lâcher** (POC « Manipuler les pions », 16/10) : la pastille sous
         *  la main l'a déjà dit, il n'y a plus de carte à confirmer. */
        case 'aim':
        case 'plunder':
        case 'strike':
        case 'capture':
        case 'collect': {
          if (grouped) {
            if (heldAtDrop(action)) return;
            // Never the lead alone: a group read that is gone is said, not half sent.
            const reads = groupReads.current.get(groupKeyOf(action));
            if (reads === undefined) {
              setOrderError(fr.selection.reread);
              dropHand();
            } else groupSend.current(reads, action);
            return;
          }
          if (column === null) return;
          if (heldAtDrop(action)) return;
          if (hand.kind === 'held' && hand.course !== undefined) {
            const movementId = hand.course;
            const chosen = choiceOf(action);
            /** La même règle que la pastille (`courseTargetRefusalOf`). */
            if (!steersCourse(chosen)) {
              setOrderError(fr.errors.COURSE_TARGET_ON_MISSION());
              dropHand();
              return;
            }
            const seen = previewNow.current;
            sendColumn(
              () =>
                changeCourse(
                  movementId,
                  chosen,
                  seen !== undefined &&
                    JSON.stringify(seen.choice.aim) === JSON.stringify(chosen.aim)
                    ? seen.preview
                    : undefined,
                ),
              fr.course.sent,
            );
            return;
          }
          /** **Maj tenue au lâcher** (Guerre éclair) : la première jambe se pose, la colonne reste
           *  en main au point de la première cible ; rien ne part encore. */
          const first = (() => {
            const chosen = choiceOf(action);
            const seen = previewNow.current ?? lastSeen.current;
            if (!chainKey.ref.current || seen === undefined) return null;
            if (JSON.stringify(seen.choice.aim) !== JSON.stringify(chosen.aim)) return null;
            const marched = marchPreviewOf(chosen, seen.preview);
            return marched !== null &&
              chainRefusalOf(view.me.asset, chosen, marched.route.legs) === null
              ? { chosen, marched }
              : null;
          })();
          if (first !== null) {
            liftHand({
              kind: 'held',
              station: firstPointOf(first.marched),
              troopIds: column.troopIds,
            });
            setChain({ station: column.station, first: first.chosen, preview: first.marched });
            setResting(null);
            return;
          }
          sendColumn(() => {
            const chosen = choiceOf(action);
            const seen = previewNow.current;
            return sendOrder(
              column.station,
              column.troopIds,
              chosen,
              // The stop the server measured may be another target than the one let go on.
              seen !== undefined && JSON.stringify(seen.choice.aim) === JSON.stringify(chosen.aim)
                ? seen.preview
                : undefined,
            );
          }, action.label);
          return;
        }
        /**
         * **La fondation, depuis le clic droit sur la pile qui fonde** (décision du 29/08). Le
         * point naît généraliste : il n'y a rien à choisir (ADR 0037 §1).
         */
        case 'found':
          setOrderError(null);
          foundHere({
            ...seat,
            point: { lon: action.point[0], lat: action.point[1] },
            /** Le sol sous la pile, tel que la carte le dessine : le serveur n'a pas les
             *  polygones et ne peut que vérifier le pays. Au dézoom il n'y a pas de région, et
             *  `null` laisse le repli répondre. */
            regionId: action.regionId,
            troopIds: action.troopIds.map((troopId) => troopId as Id<'troops'>),
          }).then(dropHand, (problem: unknown) => handleError(problem, setOrderError));
      }
    },
    [
      motion,
      view.me.buildings,
      foundHere,
      startConstruction,
      raiseOutpost,
      boardHand,
      bombard,
      deliver,
      airdrop,
      dropHand,
      column,
      hand,
      seat,
      sendOrder,
      changeCourse,
      afterSent,
      settle,
      grouped,
      launchPatrol,
      chain,
      chainKey.ref,
      liftHand,
      view.me.asset,
    ],
  );

  /** **Échap garde la première seule** (Guerre éclair) : la première jambe posée part en attaque
   *  simple. */
  const sendFirstAlone = useCallback(() => {
    if (chain === null || hand.kind !== 'held' || inFlight.current) return;
    inFlight.current = true;
    setOrderError(null);
    const { station, first, preview } = chain;
    sendOrder(station, hand.troopIds, first, preview).then(
      (filed) => {
        settle();
        afterSent(filed, first.label);
      },
      (problem: unknown) => {
        settle();
        handleError(problem, setOrderError);
        dropHand();
      },
    );
  }, [chain, hand, sendOrder, settle, afterSent, dropHand]);
  useEscapeKey(hand.kind !== 'empty', chain !== null, {
    sendFirst: sendFirstAlone,
    putBack: dropHand,
  });

  /** **Une pièce dont les troupes ne sont plus là se repose seule** — parties, tombées, ou un
   *  observateur qui vient de capituler : la main ne tient pas ce que la vue ne sert plus. */
  useEffect(() => {
    if (hand.kind === 'empty') return;
    /** Une flotte reprise en mer (#449) est là tant que son mouvement vole. */
    const here = new Set(
      hand.course !== undefined
        ? (
            view.arcs.find((arc) => arc.id === hand.course && arc.state === 'mine') as
              { troopIds: ReadonlyArray<string> } | undefined
          )?.troopIds
        : troopsAt(view.me, stationKeyOf(chain?.station ?? hand.station), marching).map(
            (troop) => troop.id,
          ),
    );
    if (view.me.defeated || !hand.troopIds.every((troopId) => here.has(troopId))) dropHand();
  }, [hand, chain, view.me, view.arcs, marching, dropHand]);

  /** **Les cases de la fiche latérale composent la main**, sans la lâcher (`composeHand`). Un
   *  ordre choisi pour l'ancienne composition ne vaut plus pour la nouvelle. */
  const compose = useCallback(
    (troopIds: ReadonlyArray<string>) => {
      if (hand.kind === 'held' && hand.troopIds.join() === troopIds.join()) return;
      const move = composeHand(hand, troopIds, {
        ...(hand.kind === 'held' ? unitsAt(hand.station) : {}),
        /** Au doigt, « Aucune » laisse la fiche ouverte : elle dit « rien à envoyer ». */
        keepEmpty: narrow,
      });
      if (move.kind !== 'lift') {
        dropHand();
        return;
      }
      setHand(move.hand);
    },
    [hand, dropHand, unitsAt, narrow],
  );

  const restAt = useCallback(
    (action: OrderAction | null, at: { x: number; y: number }) =>
      setResting(action === null ? null : { ...choiceOf(action), ...at }),
    [],
  );

  const {
    placing,
    placingCard,
    calls,
    setPlacingAim,
    hold,
    dismissPlacing,
    placeAt,
    holdTile,
    placeTile,
    foundation,
    armed,
    mobilizeError,
    setMobilizeError,
  } = usePlacing(view, seat, motion, setOrderError);

  /**
   * **Échap referme ce qui est posé sur la carte, une couche par touche** : les fenêtres d'abord,
   * la visée et la pose ensuite — chacune a sa propre sortie —, puis les cartes et panneaux ancrés
   * à un point. La rose, en capture, arrête la touche avant tous.
   */
  useEffect(() => {
    if (windows.length > 0 || column !== null || placing !== null) return;
    const close = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setGarrison(null);
      setDemolition(null);
      setDismantling(null);
      setSelectedLoot(null);
      setSelectedCamp(null);
      setSelectedObjective(null);
      setSelectedBuilding(null);
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [windows.length, column, placing]);

  const { held, knownRegionById, suspendedUntilByRegion, surveyClock } = useHeldRegions(
    seat,
    view.me.ink,
  );
  const cut = useMemo(
    () => ({
      unlinked: view.me.regions.filter((region) => !region.linked).map((region) => region.id),
      producing: new Set(
        view.me.buildings
          .filter((building) => produces(building.key))
          .map((building) => building.regionId),
      ),
    }),
    [view.me.regions, view.me.buildings],
  );

  const reachedOutposts = useMemo(
    () =>
      view.me.outposts.map(({ id, lonLat, level, standsAt }) => ({
        id,
        lonLat,
        reachKm: outpostReachKm(level),
        standsAt,
      })),
    [view.me.outposts],
  );

  /** **Mes avant-postes en service et leurs liaisons tracées** (#375) : un chantier ou un point
   *  désactivé n'a ni lavis ni liaison ; sans charbon, pas de vigie. Rien en Blitz. */
  const outpostZones = useMemo(() => {
    if (blitz) return null;
    const silent = view.me.upkeep.listeningSilent;
    const points = view.me.outposts.filter(isOnWatch).map((outpost) => ({
      id: stationKeyOf({ kind: 'outpost', outpostId: outpost.id }),
      lonLat: outpost.lonLat,
      reachKm: outpostReachKm(outpost.level),
      lookoutKm: silent ? null : lookoutKmOf(outpost),
      wholeLookout: effectiveSpecialty(outpost) === 'lookout',
      // Up close its beam leaves its projector (#468).
      site: outpostPinId(outpost.id),
    }));
    const station = (outpostId: string) => stationKeyOf({ kind: 'outpost', outpostId });
    const drawn = drawnLiaisonsIn({ outposts: view.me.outposts });
    const liaisons = drawn.map(([a, b]) => [station(a), station(b)] as [string, string]);
    /** **Une ronde se lit sur le trait de sa liaison** (#377), tant que la carte la trace. */
    const patrolled = view.me.troops.flatMap(({ patrol }) =>
      patrol !== undefined && drawn.some((pair) => sameLiaison(pair, patrol.ends))
        ? [[station(patrol.ends[0]), station(patrol.ends[1])] as [string, string]]
        : [],
    );
    return { points, liaisons, patrolled, ink: nationInk(view.me.nation) };
  }, [blitz, view.me.outposts, view.me.troops, view.me.nation, view.me.upkeep.listeningSilent]);

  /** **Une troupe de ronde en main** (#376) : la carte montre et vise ses liaisons. */
  const patrolHand = useMemo(
    () =>
      hand.kind === 'held' && holdsPatrolTroop(view, hand.troopIds)
        ? (ends: readonly [string, string]) =>
            fr.compass.liaisonName(outpostNameIn(view.me, ends[0]), outpostNameIn(view.me, ends[1]))
        : null,
    [hand, view],
  );

  // Every building stands at the point written at its placement (ADR 0029), and so does the
  // work that will raise it; an outpost carries its own point, because it *is* a point and
  // colours no ground (fiche 03).
  const holders = useMemo(
    () => depositHolders({ me: view.me, surveyedInstallations: view.surveyedInstallations }),
    [view.me, view.surveyedInstallations],
  );
  const markers = useMemo<ReadonlyArray<MapMarker>>(
    () => markersOf(view, { marching, regionAt, toggles, calls, holders, knownRegionById }),
    // Les champs de `view` que les marqueurs lisent, pas la vue entière : elle se réinvalide sans cesse.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      marching,
      regionAt,
      view.me,
      view.loadedAt,
      view.buildCatalog,
      view.lootSightings,
      view.camps,
      view.objectives,
      view.strategicPoints,
      view.surveyedInstallations,
      view.neutralSites,
      knownRegionById,
      toggles.buildings,
      toggles.deposits,
      calls,
      holders,
      view.mode,
      toggles.objectives,
    ],
  );

  /**
   * **‹ et › de l'en-tête d'une fiche, au téléphone** (#593) : l'objet voisin de sa famille, qui
   * prend la place de la fiche ouverte — la carte y va par `frameOnOpen`, jamais `journeyTo`, et
   * rien ne s'empile dans l'historique : Retour ferme, il ne revient pas à la précédente.
   */
  const families = useMemo(() => familiesOf(view, markers, marching), [view, markers, marching]);
  const cycleOfFamily = (
    family: ReadonlyArray<FamilySpot>,
    openId: string | null | undefined,
    go: (id: string) => void,
  ): SheetCycle | undefined => {
    const around = narrow && openId ? cycleOf(family, openId) : null;
    return around === null
      ? undefined
      : { at: openId!, onPrev: () => go(around.prev), onNext: () => go(around.next) };
  };
  const frameMarker = (marker: string | null) => {
    if (marker !== null) frameOnOpen({ kind: 'journey', ids: [marker] });
  };
  const handCycle = cycleOfFamily(
    families.pile,
    hand.kind === 'held' ? stationKeyOf(hand.station) : null,
    (key) => {
      const station = families.stations.get(key);
      if (station === undefined) return;
      clearSelection();
      const pile = troopsAt(view.me, key, marching);
      if (liftsAsPile(view.me, station, pile))
        liftHand({ kind: 'held', station, troopIds: pile.map((troop) => troop.id) });
      else openGarrison(station, [], boardPoint());
      frameMarker(markerOfStation({ me: view.me }, station));
    },
  );
  const outpostCycle = cycleOfFamily(
    families.outpost,
    garrison?.station.kind === 'outpost' ? garrison.station.outpostId : null,
    (outpostId) => openGarrison({ kind: 'outpost', outpostId }, [], boardPoint()),
  );
  const siteCycle = cycleOfFamily(
    families.building,
    windows.includes('site') ? focused : null,
    (buildingId) => {
      const standing = view.me.buildings.find((candidate) => candidate.id === buildingId);
      if (standing === undefined) return;
      frameMarker(buildingLabelId(standing));
      void navigate({
        search: (previous) => ({ ...previous, building: buildingId }),
        replace: true,
      });
    },
  );
  const campCycle = cycleOfFamily(families.camp, selectedCamp?.id, (id) => {
    closeMapSheets('camp');
    setSelectedCamp({ id, ...boardPoint() });
    frameMarker(campPinId(id));
  });
  const objectiveCycle = cycleOfFamily(families.objective, selectedObjective?.id, (id) => {
    closeMapSheets('objective');
    setSelectedObjective({ id, ...boardPoint() });
    frameMarker(objectiveMarkerId(id));
  });
  const pointCycle = cycleOfFamily(families.point, selectedPoint?.id, (id) => {
    closeMapSheets('point');
    setSelectedPoint({ id, ...boardPoint() });
    frameMarker(strategicMarkerId(id));
  });

  const { arcs, loadedAt, captures, mode, journal } = view;
  const raceRings = useRaceRings(
    view.season.race,
    view.strategicPoints,
    view.season.outcome.concludedAt !== null,
  );
  const strategicMasts = useMemo(
    () =>
      mastPointsOf(
        view.strategicPoints,
        view.season.outcome.concludedAt !== null,
        view.season.race,
      ),
    [view.strategicPoints, view.season.outcome.concludedAt, view.season.race],
  );
  const raceLead = useMemo(
    () =>
      raceLeadOf(
        view.season.outcome.concludedAt === null ? view.season.race : null,
        view.strategicPoints,
      ),
    [view.season.outcome.concludedAt, view.season.race, view.strategicPoints],
  );
  const ink = view.me.ink;
  const troops = view.me.troops;
  const asset = view.me.asset;
  /** **La fiche relit le cap à l'heure du client** (#449) : à la mi-parcours, sans attendre une
   *  vue neuve, que la Mondiale calme peut faire attendre des heures. */
  const [courseAt, setCourseAt] = useState(() => Date.now());
  const courseNow = Math.max(loadedAt, courseAt);
  const courseTurn = nextCourseTurnAt(arcs, asset, courseNow);
  useEffect(() => {
    if (courseTurn === null) return;
    const timer = setTimeout(() => setCourseAt(Date.now()), Math.max(0, courseTurn - Date.now()));
    return () => clearTimeout(timer);
  }, [courseTurn]);
  const labels = useMemo(() => {
    const built = buildLabels(
      { arcs, loadedAt, captures, mode, journal, raceRings, me: { ink, troops, asset } },
      markers,
      courseNow,
    );
    return mode === 'blitz'
      ? ownerFlags(
          built,
          (regionId) => {
            const held = knownRegionById.get(regionId);
            return held === undefined ? null : nationInk(held.nation);
          },
          ink,
        )
      : built;
  }, [
    arcs,
    loadedAt,
    captures,
    mode,
    journal,
    raceRings,
    ink,
    troops,
    asset,
    markers,
    knownRegionById,
    courseNow,
  ]);

  /** La pile entière, par n'importe laquelle de ses pièces — ou, `single`, la troupe pressée
   *  longuement (POC du 16/10). La garnison d'un bâtiment ou d'un avant-poste se lève par ses
   *  figurines comme une pile posée. */
  const pileOf = useCallback(
    (pileId: string) => {
      const pile = markers.find(
        (marker): marker is Extract<MapMarker, { kind: 'stack' }> =>
          marker.kind === 'stack' && marker.id === pileId,
      );
      const building = view.me.buildings.find(
        (candidate) => stationKeyOf({ kind: 'building', buildingId: candidate.id }) === pileId,
      );
      const outpost = view.me.outposts.find(
        (candidate) => stationKeyOf({ kind: 'outpost', outpostId: candidate.id }) === pileId,
      );
      const station: TroopStation | undefined =
        pile?.station ??
        (building && { kind: 'building', buildingId: building.id }) ??
        (outpost && { kind: 'outpost', outpostId: outpost.id });
      return station === undefined || station.kind === 'home' ? null : { station, pile };
    },
    [markers, view.me.buildings, view.me.outposts],
  );
  const pileClickOf = useCallback(
    (hit: PieceClick, single = false): PileClick | null => {
      const found = pileOf(hit.pileId);
      if (found === null) return null;
      const { station, pile } = found;
      const troopId = hit.troopIds[0];
      return single && troopId !== undefined
        ? { kind: 'troop', station, troopId }
        : {
            kind: 'pile',
            station,
            /** En Blitz, la figurine touchée est une unité (15/10) : `clickPile` la lève entière. */
            troopIds:
              blitz && hit.troopIds.length > 0
                ? hit.troopIds
                : withoutPatrols(
                    view.me,
                    pile?.pieces.troopIds ??
                      troopsAt(view.me, hit.pileId, marching).map((troop) => troop.id),
                  ),
          };
    },
    [pileOf, view.me, marching, blitz],
  );

  /** Une pièce dessinée, ou l'étiquette d'une de mes piles posées : la pile qu'elle désigne. */
  const clickOfFrom = useCallback(
    (from: PieceFrom, single = false): PileClick | null => {
      if (from.kind === 'piece') return pileClickOf(from.hit, single);
      if (from.kind === 'movement') return null;
      if (from.station.kind !== 'point' && from.station.kind !== 'outpost') return null;
      const troopIds = troopsAt(view.me, stationKeyOf(from.station), marching).map(
        (troop) => troop.id,
      );
      return { kind: 'pile', station: from.station, troopIds: withoutPatrols(view.me, troopIds) };
    },
    [pileClickOf, view.me, marching],
  );

  /**
   * **Le glisser prend la pièce** (15/10) : une troupe déployée seule — c'est ainsi qu'une pile se
   * scinde —, ou la pile ; en Blitz, l'unité touchée, ou la première de l'étiquette.
   */
  const takePiece = useCallback(
    (from: PieceFrom, single: boolean): Hand | null => {
      const click = clickOfFrom(from, single);
      if (click === null) return null;
      const rules = unitsAt(click.station);
      const next: Hand =
        rules.units !== undefined && from.kind === 'stack'
          ? (() => {
              const move = clickPile(EMPTY_HAND, click, rules);
              return move.kind === 'lift' ? move.hand : EMPTY_HAND;
            })()
          : carry(hand, click, rules.pile);
      if (next.kind === 'empty') return null;
      if (next !== hand) liftHand(next);
      return next;
    },
    [clickOfFrom, unitsAt, hand, liftHand],
  );
  /** **Reprendre une flotte en mer** (Doctrine du porte-avions, ADR 0039 §4) : la règle du
   *  serveur dit oui, et la main la prend à sa position du moment ; sinon le refus est dit, et
   *  la flotte reste sur son fil. */
  const takeCourse = useCallback(
    (arcId: string): Hand | null => {
      const arc = view.arcs.find((one) => one.id === arcId);
      /** L'atout est de la Mondiale seule : en Blitz, la flotte ne se saisit pas. */
      if (arc?.state !== 'mine' || blitz) return null;
      const now = Date.now();
      const course = courseOfArc(arc);
      const refusal = courseRefusalOf(view.me.asset, course, now);
      if (refusal !== null) {
        setOrderError(fr.errors[refusal]({}));
        return null;
      }
      const next: Hand = {
        kind: 'held',
        /** En mer, la règle vient de le dire : la position n'a ni pays ni côte à nommer. */
        station: {
          kind: 'point',
          lonLat: positionAt(course.force, now),
          country: '',
          afloat: true,
          ground: 'sea',
          coastal: false,
        },
        troopIds: arc.troopIds,
        course: arc.id,
      };
      clearSelection();
      liftHand(next);
      return next;
    },
    [view.arcs, view.me.asset, blitz, clearSelection, liftHand],
  );
  const carryPiece = useCallback(
    (from: PieceFrom, single: boolean): boolean => {
      /** Entre ses deux cibles, la colonne se reprend où elle se tient (Guerre éclair). */
      if (
        chain !== null &&
        hand.kind === 'held' &&
        from.kind === 'piece' &&
        from.hit.pileId === pileIdOf(hand.station)
      ) {
        setDragged(hand);
        return true;
      }
      if (from.kind === 'movement') {
        const taken = takeCourse(from.arcId);
        setDragged(taken);
        return taken !== null;
      }
      const next = takePiece(from, single);
      // A troop taken alone, or a pile outside the selection, goes by itself.
      if (next?.kind === 'held' && (single || !holds(chosen, next.station))) clearSelection();
      setDragged(next);
      return next !== null;
    },
    [takePiece, takeCourse, chosen, clearSelection, chain, hand],
  );
  /** Released where a long press took one troop, the click lifts that troop alone. */
  const pieceClick = useCallback(
    (hit: PieceClick): boolean => {
      if (hit.single === true) return takePiece({ kind: 'piece', hit }, true) !== null;
      const click = pileClickOf(hit);
      if (click === null || selectClick(click)) return false;
      return applyPileClick(click, hit.clientX, hit.clientY);
    },
    [pileClickOf, applyPileClick, takePiece, selectClick],
  );

  /** **Le lasso** (#130) : il ajoute ce qu'il entoure à ce qui était choisi quand il a commencé. */
  const lassoBase = useRef<Selection | null>(null);
  const lasso = useCallback(
    (pileIds: ReadonlyArray<string>, done: boolean) => {
      if (blitz || view.me.defeated) return;
      const base = (lassoBase.current ??= chosen);
      if (done) lassoBase.current = null;
      const next = pileIds
        .flatMap((id) => pileOf(id)?.station ?? [])
        .reduce<Selection>((was, station) => (holds(was, station) ? was : [...was, station]), base);
      if (next.map(pileIdOf).join() !== selectedPiles.join()) choose(() => next);
    },
    [blitz, view.me.defeated, chosen, pileOf, selectedPiles, choose],
  );

  /** **La sélection part** (#130) : un ordre par pile, la branche que chacune avait lue sur la
   *  cible ; le serveur relit chacun avec sa propre règle, et son slot. */
  const sendGroup = useCallback(
    (reads: ReadonlyArray<GroupRead>, action: CompassAction) => {
      if (inFlight.current) return;
      const orders = reads.flatMap(({ station, troopIds, compass }) => {
        const own = matchingOrder(compass, action);
        return own !== undefined && isOrder(own) ? [{ station, troopIds, own }] : [];
      });
      if (orders.length !== reads.length) {
        setOrderError(fr.selection.partRefused(reads.length - orders.length, reads.length, null));
        dropHand();
        return;
      }
      inFlight.current = true;
      setOrderError(null);
      void Promise.allSettled(
        orders.map(({ station, troopIds, own }) => sendOrder(station, troopIds, choiceOf(own))),
      ).then((results) => {
        settle();
        // A pile the server refused stays chosen; one that left drops out by itself.
        const failed = results.find((result) => result.status === 'rejected');
        if (failed === undefined) clearSelection();
        else handleError(failed.reason, setOrderError);
        const sent = results.find((result) => result.status === 'fulfilled');
        if (sent !== undefined) afterSent(sent.value, action.label);
        else dropHand();
      });
    },
    [sendOrder, settle, clearSelection, afterSent, dropHand],
  );
  groupSend.current = sendGroup;

  /** **G : former une escouade** — les piles choisies rejoignent la plus grosse, par la branche
   *  « rejoindre » de chacune ; une seule qui ne peut pas, et la barre le dit. */
  const formSquad = useCallback(() => {
    const sizeOf = (station: MarchStation) =>
      troopsAt(view.me, stationKeyOf(station), marching).map((troop) => troop.id);
    const lead = squadLeadOf(
      chosen.map((station) => ({ station, troops: sizeOf(station).length })),
    );
    const [first, ...rest] = chosen.filter(
      (station) => lead === null || stationKeyOf(station) !== stationKeyOf(lead),
    );
    if (chosen.length < 2 || lead === null || first === undefined) {
      setBarRefusal(
        chosen.length < 2
          ? narrow
            ? fr.selection.atLeastTwoTouch
            : fr.selection.atLeastTwo
          : fr.selection.noSquadHere,
      );
      return;
    }
    const target: CompassTarget = {
      kind: 'force',
      id: stackLabelId(lead),
      country: lead.country === '' ? null : lead.country,
      name: fr.compass.fallbackForce,
      headcount: sizeOf(lead).length,
      ground: lead.ground,
      station: lead,
      regionId: null,
    };
    const group = readGroup(
      target,
      { kind: 'held', station: first, troopIds: sizeOf(first) },
      rest,
    );
    const join = group?.actions.find((action) => action.key === 'aim' && action.join !== undefined);
    const reads = join?.key === 'aim' ? groupReads.current.get(groupKeyOf(join)) : undefined;
    if (join === undefined || reads === undefined) {
      setBarRefusal(group?.refusal ?? fr.selection.noSquadHere);
      return;
    }
    sendGroup(reads, join);
  }, [chosen, view.me, marching, readGroup, sendGroup, narrow]);

  const disbandMutation = useMutation(api.movements.disband);
  /** La côte et le raster des pays, une fois arrivés : avant eux U reste offert, le serveur tranche. */
  const [disbandGround, setDisbandGround] = useState<DisbandGround | null>(null);
  /** La pile choisie, lue pour U : son point, ses pièces, sa plus grande taille (#295). */
  const squad = useMemo(() => {
    const [only] = chosen;
    const pile =
      only === undefined || chosen.length !== 1
        ? []
        : troopsAt(view.me, stationKeyOf(only), marching);
    const pieces = pile.filter((troop) => carrierIn(troop, pile) === null);
    return {
      point: only?.kind === 'point' && chosen.length === 1 ? only.lonLat : null,
      count: pieces.length,
      spanKm: disbandSpanKm(pieces, isNation(view.me.nation) ? view.me.nation : undefined),
    };
  }, [chosen, view.me, marching]);
  const [pointLon, pointLat] = squad.point ?? [NaN, NaN];
  /** La couronne ne se recalcule que pour un autre point, un autre nombre ou une autre taille :
   *  pas à chaque mise à jour de la vue. */
  const hasRoom = useMemo(
    () =>
      disbandGround === null ||
      Number.isNaN(pointLon) ||
      disbandSpotsAt([pointLon, pointLat], squad.count, squad.spanKm, disbandGround) !== null,
    [disbandGround, pointLon, pointLat, squad.count, squad.spanKm],
  );
  /** **Le refus de U, dit avant le geste** (#295) : la fonction même que la porte serveur lit. */
  const disbandRefusal = useMemo(
    () =>
      disbandRefusalOf({
        onPoint: squad.point !== null,
        pieces: squad.count,
        blitz,
        loaded:
          squad.point !== null &&
          view.me.lootPoints.some((spot) => spot.lon === pointLon && spot.lat === pointLat),
        room: () => hasRoom,
      }),
    [squad, blitz, view.me.lootPoints, pointLon, pointLat, hasRoom],
  );
  /** **U : dissoudre l'escouade choisie** — ses pièces se posent à part, autour de son point. */
  const disbandSquad = useCallback(() => {
    const [only] = chosen;
    if (disbandRefusal !== null || only?.kind !== 'point') {
      setBarRefusal(fr.errors[disbandRefusal ?? 'NOT_A_SQUAD']());
      return;
    }
    setBarRefusal(null);
    disbandMutation({ ...seat, point: { lon: only.lonLat[0], lat: only.lonLat[1] } }).then(
      clearSelection,
      (problem: unknown) => handleError(problem, setBarRefusal),
    );
  }, [chosen, disbandRefusal, disbandMutation, seat, clearSelection]);

  /** **Les ordres de la pile en main** (#585) : `offersOf` seul, sur ce que le plateau lit déjà. */
  const handOffers = useMemo(
    () =>
      hand.kind === 'held' && hand.course === undefined
        ? handOffersOf(view, hand, heldRose?.target ?? null, view.loadedAt, disbandGround)
        : [],
    [view, hand, heldRose, disbandGround],
  );
  /** **Exécuter une offre de la fiche** : la branche que la rose porterait, le même serveur. */
  const runOffer = useCallback(
    (offer: Offer) => {
      setOrderError(null);
      const failed = (problem: unknown) => handleError(problem, setOrderError);
      switch (offer.key) {
        case 'found': {
          const found = heldRose?.compass.actions.find((action) => action.key === 'found');
          // Jamais muet : sans branche de la rose, l'offre ou la rose dit pourquoi.
          if (found !== undefined) actOnCompass(found, boardPoint());
          else setOrderError(offer.refusal ?? heldRose?.compass.refusal ?? fr.compass.refused);
          return;
        }
        case 'disembark':
          void disembark({
            ...seat,
            troopIds: offer.troopIds.map((troopId) => troopId as Id<'troops'>),
          }).then(
            () =>
              hand.kind === 'held' &&
              compose(hand.troopIds.filter((troopId) => !offer.troopIds.includes(troopId))),
            failed,
          );
          return;
        case 'patrol':
          launchPatrol(offer.troopId, offer.liaison);
          return;
        case 'recall':
          void recallPatrol({ ...seat, troopId: offer.troopId as Id<'troops'> }).then(
            dropHand,
            failed,
          );
          return;
        case 'disband':
          void disbandMutation({
            ...seat,
            point: { lon: offer.point[0], lat: offer.point[1] },
          }).then(() => {
            clearSelection();
            dropHand();
          }, failed);
          return;
        default:
          return;
      }
    },
    [
      heldRose,
      actOnCompass,
      boardPoint,
      disembark,
      seat,
      hand,
      compose,
      launchPatrol,
      recallPatrol,
      dropHand,
      disbandMutation,
      clearSelection,
    ],
  );

  /** Échap lâche la sélection une fois la main vide ; G et U parlent à la sélection. */
  useEffect(() => {
    if (chosen.length === 0 && !picking) return;
    const onKey = (event: KeyboardEvent) => {
      if (isTyping() || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'Escape' && hand.kind === 'empty') clearSelection();
      else if (event.key === 'g' || event.key === 'G') {
        event.preventDefault();
        formSquad();
      } else if (event.key === 'u' || event.key === 'U') {
        event.preventDefault();
        disbandSquad();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [chosen.length, picking, hand.kind, clearSelection, formSquad, disbandSquad]);

  /** Échap lâche aussi le pays lu, sauf quand une fenêtre est devant : c'est elle qu'il ferme. */
  const surfaceOpen = windows.some((name) => name !== 'personalBoard');
  useEffect(() => {
    if (country == null || surfaceOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && hand.kind === 'empty' && !isTyping()) select(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [country, surfaceOpen, hand.kind, select]);

  /** Un clic net sur le plateau, main vide, défait la sélection — sauf au doigt qui choisit. */
  /** **Le site de projection sélectionné** (#163) : celui que la bande fait former, tant
   *  qu'elle est dépliée et que sa fiche n'est pas devant. */
  const selectedSite =
    blitz || narrow || !windows.includes('personalBoard') || windows.includes('site')
      ? null
      : (view.me.buildings.find(
          (building) => building.id === focused && hasSiteSheet(formingSiteOf(view, building)),
        ) ?? null);
  /** Un clic dans le vide désélectionne le site : la bande revient aux tuiles. */
  const deselectSite = useCallback(
    () =>
      void navigate({
        search: ({ building: _dropped, ...rest }) => rest,
      }),
    [navigate],
  );
  const readGround = useCallback(
    (name: string | null) => {
      if (!picking && hand.kind === 'empty') clearSelection();
      forgetFrame();
      void navigate({
        search: ({ country: _country, building, ...rest }) => ({
          ...rest,
          ...(building === undefined || building === selectedSite?.id ? {} : { building }),
          ...(name ? { country: name } : {}),
        }),
        replace: true,
      });
    },
    [picking, hand.kind, clearSelection, forgetFrame, navigate, selectedSite?.id],
  );
  /** **La carte nue** (#584) : un toucher sur le sol ferme la surface ouverte, seulement ; sans
   *  surface, il lit le sol. Une pile en main garde sa place (la visée est #586). */
  const bareTap = useRef<(name: string | null) => void>(readGround);
  const readBare = useCallback((name: string | null) => bareTap.current(name), []);
  const startPicking = useCallback(() => {
    dropHand();
    setPicking(true);
  }, [dropHand]);

  const selectionBar =
    dragged !== null || (chosen.length === 0 && !picking) ? null : (
      <SelectionBar
        piles={chosen.length}
        roles={chosen.flatMap((station) =>
          troopsAt(view.me, stationKeyOf(station), marching).map((troop) => troop.role),
        )}
        picking={picking}
        refusal={barRefusal}
        disbandRefusal={
          disbandRefusal === 'NO_ROOM_TO_DISBAND' || disbandRefusal === 'SQUAD_CARRIES_LOOT'
            ? fr.errors[disbandRefusal]()
            : null
        }
        onForm={formSquad}
        onDisband={disbandSquad}
        onClear={clearSelection}
        onDone={() => setPicking(false)}
      />
    );

  /** Ce que le lâcher vise : la pièce dessinée sous le pointeur, non la pile entière qui contient
   *  aussi la pièce tenue. */
  const aimOf = useCallback(
    (on: PieceFrom): PileClick | null => {
      const click = clickOfFrom(on);
      return click !== null && on.kind === 'piece' ? aimAt(click, on.hit.troopIds) : click;
    },
    [clickOfFrom],
  );

  /** **La pièce lâchée sur une de mes piles** (15/10) : sur un transport de son adresse elle
   *  embarque, sur elle-même elle se repose ; ailleurs c'est poser, et la rose s'ouvre. */
  const dropPiece = useCallback(
    (on: PieceFrom): 'pose' | 'board' | 'boardHome' | 'back' | 'refused' => {
      const click = aimOf(on);
      if (click === null || hand.kind !== 'held' || hand.course !== undefined) return 'pose';
      const drop = boardingDropOf(
        hand,
        click,
        unitsAt(click.station).pile,
        atAirfieldOf(view.me.buildings, click.station),
      );
      if (drop.kind === 'pose') return 'pose';
      /** Entre deux cibles (Guerre éclair), embarquer ou se reposer n'est pas une seconde cible. */
      if (chain !== null) {
        setOrderError(fr.blitzkrieg.notAnOrder);
        dropHand();
        return 'refused';
      }
      // What the preview refused is refused here, as the rose does: nothing goes to the server.
      if (drop.kind === 'putBack' || drop.refusal !== null) {
        dropHand();
        return drop.kind === 'putBack' ? 'back' : 'refused';
      }
      const boarded = boardsUnderTheEyes(drop.boarding.carrier.role, blitz) ? 'boardHome' : 'board';
      if (inFlight.current) return boarded;
      inFlight.current = true;
      boardHand(hand.troopIds, drop.boarding.carrier.id).then(
        () => {
          settle();
          dropHand();
        },
        (problem: unknown) => {
          settle();
          handleError(problem, setOrderError);
        },
      );
      return boarded;
    },
    [aimOf, hand, unitsAt, view.me.buildings, dropHand, boardHand, settle, blitz, chain],
  );

  /** **My transports that could take the hand** (POC, `avail`): their rings beat while it is
   *  held, and their tags open on their seats. */
  const availablePiles = useMemo((): ReadonlyArray<string> => {
    if (hand.kind !== 'held') return [];
    const held = view.me.troops.filter((troop) => hand.troopIds.includes(troop.id));
    const piles = new Map<string, { station: TroopStation; troops: TroopView[] }>();
    for (const troop of view.me.troops) {
      if (marching.has(troop.id) || hand.troopIds.includes(troop.id)) continue;
      const key = stationKeyOf(troop.stationedAt);
      const pile = piles.get(key);
      if (pile === undefined) piles.set(key, { station: troop.stationedAt, troops: [troop] });
      else pile.troops.push(troop);
    }
    return [...piles.values()].flatMap(({ station, troops }) =>
      carriersFor(held, troops).length === 0
        ? []
        : [station.kind === 'point' ? stackLabelId(station) : stationKeyOf(station)],
    );
  }, [hand, view.me.troops, marching]);
  /** **Le signe d'embarquement**, sous le pointeur, sur un transport de la même adresse — les
   *  places d'après, ou le motif. Ailleurs, la rose le dit (`undefined`). */
  const dropHintOf = useCallback(
    (on: PieceFrom): DropHint | null | undefined => {
      const click = aimOf(on);
      if (click === null || hand.kind !== 'held' || hand.course !== undefined) return undefined;
      const drop = boardingDropOf(
        hand,
        click,
        unitsAt(click.station).pile,
        atAirfieldOf(view.me.buildings, click.station),
      );
      if (drop.kind === 'pose') return undefined;
      if (chain !== null)
        return { icon: '✕', tone: 'refused', verb: fr.blitzkrieg.notAnOrder, detail: null };
      if (drop.kind === 'putBack')
        return { icon: '↺', tone: 'calm', verb: fr.drop.putBack, detail: fr.drop.putBackDetail };
      const { boarding, refusal } = drop;
      const { carrier } = boarding;
      const seated = {
        carrierId: carrier.id,
        need: boardingRefusalDetails(boarding).needed,
        fits: refusal === null,
      };
      return refusal === null
        ? {
            boarding: seated,
            icon: '⤓',
            tone: 'order',
            verb: fr.drop.verbs.board,
            detail: `${fr.compass.transports([carrier.role])} · ${boardPlacesOf(boarding)}`,
          }
        : {
            boarding: seated,
            icon: '✕',
            tone: 'refused',
            verb: fr.drop.boardRefused,
            detail: fr.errors[refusal](boardingRefusalDetails(boarding)),
          };
    },
    [aimOf, hand, unitsAt, view.me.buildings, chain],
  );
  /** **Une pile de Blitz se dessine en unités** (15/10) : une pièce chacune, et rien ne se
   *  déploie — la pièce est déjà l'unité. */
  /** **La flotte reprise en mer** (#449) se tient, le temps du geste, à sa position : c'est elle
   *  que la main soulève, et son ombre qui reste sur le fil. */
  /** **Ce que mes forces touchent** (#441, #641) : un seul appariement par vue, lu par les
   *  accrochages du cercle et par le cap de contact des piles. */
  // Les champs que lit `pairingOf`, pas la vue entière : elle se réinvalide sans cesse, et un cap
  // neuf redresserait toutes les piles (`displayStanding`). `me` change de bonne heure : seule
  // l'égalité du contenu garde la même carte de caps.
  const contactView = useMemo(
    () => ({
      me: view.me,
      arcs: view.arcs,
      mode: view.mode,
      theatre: view.theatre,
      camps: campsShown(view, toggles),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view.me, view.arcs, view.mode, view.theatre, view.camps, view.objectives, toggles.objectives],
  );
  const pairing = useMemo(() => pairingOf(contactView), [contactView]);
  const facingsKept = useRef<ReadonlyMap<string, number>>(new Map());
  const contactFacings = useMemo(() => {
    facingsKept.current = stableFacings(
      facingsKept.current,
      contactFacingsOf(contactView, pairing),
    );
    return facingsKept.current;
  }, [contactView, pairing]);
  const standing = useMemo(() => {
    const piles = standingPilesOf(view.me, markers, marching, blitz, contactFacings);
    /** Comme elle, la colonne d'une Guerre éclair entre ses deux cibles se tient à la première. */
    if (
      hand.kind !== 'held' ||
      (hand.course === undefined && chain === null) ||
      hand.station.kind !== 'point'
    )
      return piles;
    const troops = view.me.troops.filter((troop) => hand.troopIds.includes(troop.id));
    return [
      ...piles,
      {
        id: pileIdOf(hand.station),
        at: { lonLat: hand.station.lonLat },
        pieces: pilePieces(troops),
      },
    ];
  }, [markers, view.me, marching, blitz, hand, chain, contactFacings]);
  const heapInstant = useHeapInstant(markers);
  const maquettes = useMemo(() => {
    const keyOf = new Map(view.objectives.map((objective) => [objective.id, objective.key]));
    return withVitrine(
      maquettesOf(
        markers,
        (id) => keyOf.get(id),
        producingSites(view.me),
        workingSites(view.me),
        {
          captures: view.captures,
          sealed: sealedSites(
            { me: view.me, surveyedInstallations: view.surveyedInstallations },
            view.loadedAt,
          ),
        },
        view.outpostFoundation.minutes,
        heapInstant,
      ),
    );
  }, [
    heapInstant,
    markers,
    view.objectives,
    view.me,
    view.captures,
    view.surveyedInstallations,
    view.loadedAt,
    view.outpostFoundation.minutes,
  ]);
  const camps = useMemo(() => campsOf(markers), [markers]);
  const columns = useMemo(
    () => marchingPiecesOf(view.arcs, view.me.troops, blitz),
    [view.arcs, view.me.troops, blitz],
  );
  /** **Les accrochages** (#441), nommés d'après toutes les villes de l'atlas. */
  const contacts = useMemo(
    () => contactsOf(contactView, atlas.cities(), pairing),
    [contactView, atlas, pairing],
  );
  const pins = useMemo(
    () =>
      pinsOf(markers, arcs, ink, (station) =>
        stackOf(troopsAt(view.me, stationKeyOf(station), marching).map(({ role }) => role)),
      ),
    [markers, arcs, ink, view.me, marching],
  );

  /**
   * **La troupe touchée ou cochée grossit** (carte-lisible, 03/10), et c'est `highlightOf` qui
   * dit laquelle — la colonne armée, la troupe désignée, puis les cases de la garnison. La pile
   * prend alors le visage de ce qui est mis en avant : un char coché dans une garnison
   * d'infanterie se voit char. Le visage voyage à côté des étiquettes plutôt que dedans, pour
   * qu'une case cochée ne reconstruise pas toute la couche.
   */
  const highlight = useMemo(
    () =>
      highlightOf(
        column && { station: column.station, troopIds: column.troopIds },
        garrison && { station: garrison.station, troopIds: garrisonPicked },
      ),
    [column, garrison, garrisonPicked],
  );

  /**
   * **Le cercle de détection de la pièce en main** (ADR 0019 §5) : le seul détecteur qui soit
   * une troupe, et le seul chiffre qui dise ce que la poser rapporte. Il part avec la main.
   */
  const handReach = useMemo<Reach | null>(
    () => handReachOf(view.me, column, blitzTheatre),
    [column, view.me, blitzTheatre],
  );
  const movementReach = useMemo<Reach | null>(
    () =>
      movementReachOf(
        { arcs: view.arcs, me: { troops: view.me.troops } },
        hoveredMovement,
        surveyClock,
        blitzTheatre,
      ),
    [hoveredMovement, surveyClock, view.arcs, view.me.troops, blitzTheatre],
  );
  const selectedCampView =
    selectedCamp === null ? null : (view.camps.find((camp) => camp.id === selectedCamp.id) ?? null);
  const selectedObjectiveView =
    selectedObjective === null
      ? null
      : (view.objectives.find((objective) => objective.id === selectedObjective.id) ?? null);
  const selectedPointView =
    selectedPoint === null
      ? null
      : (view.strategicPoints.find((point) => point.id === selectedPoint.id) ?? null);
  /** **L'objet que la surface ouverte tient** (#591), un seul : la pile en main, puis le site, le
   *  camp, l'objectif, le point. Hors champ ou sous la feuille, la carte le rappelle au bord. */
  const heldId =
    (hand.kind === 'held' ? markerOfStation(view, hand.station) : null) ??
    (() => {
      const site = view.me.buildings.find((building) => building.id === focused);
      return site === undefined ? null : buildingLabelId(site);
    })() ??
    (selectedCampView === null ? null : campPinId(selectedCampView.id)) ??
    (selectedObjectiveView === null ? null : objectiveMarkerId(selectedObjectiveView.id)) ??
    (selectedPointView === null ? null : strategicMarkerId(selectedPointView.id));
  /** Avec ce que la feuille ouverte couvre, mesuré sur elle (`selectionSheet`) comme le recadrage. */
  const heldCovered = selectionSheet === null ? 0 : selectionSheet + boardBottomPx();
  const heldLabel = useMemo(
    () => (heldId === null ? null : { id: heldId, covered: heldCovered }),
    [heldId, heldCovered],
  );
  /** **Les ordres des fiches de cible** (#588) : une offre par pile, lue sur la même fonction que
   *  le serveur relit. Le sol d'un camp se lit sur son milieu : le serveur relit la grille. */
  const targetOffers = useCallback(
    (target: OfferTarget, point: LonLat) =>
      offersOf(target, view, {
        now: view.loadedAt,
        ground: null,
        afloat: false,
        atAirfield: false,
        piles: offerPilesOf(view, regionAt, point),
      }),
    [view, regionAt],
  );
  const campOffers = useMemo(
    () =>
      selectedCampView === null
        ? []
        : targetOffers(
            {
              kind: 'camp',
              id: selectedCampView.id,
              point: selectedCampView.point,
              country: null,
              name: fr.camps.marker,
              ...(groundFacts?.(selectedCampView.point) ?? {
                ground: selectedCampView.medium === 'sea' ? 'sea' : 'land',
              }),
            },
            selectedCampView.point,
          ),
    [selectedCampView, targetOffers, groundFacts],
  );
  const objectiveOffers = useMemo(
    () =>
      selectedObjectiveView === null
        ? []
        : targetOffers(
            {
              kind: 'objective',
              id: selectedObjectiveView.id,
              point: selectedObjectiveView.point,
              country: null,
              name: fr.objectives.names[selectedObjectiveView.key] ?? selectedObjectiveView.key,
              tier: '',
            },
            selectedObjectiveView.point,
          ),
    [selectedObjectiveView, targetOffers],
  );
  const pointOffers = useMemo(
    () =>
      selectedPointView === null
        ? []
        : targetOffers(
            {
              kind: 'strategic',
              id: selectedPointView.id,
              point: selectedPointView.point,
              country: null,
              name: fr.points.names[selectedPointView.key],
            },
            selectedPointView.point,
          ),
    [selectedPointView, targetOffers],
  );
  /** **Un toucher sur « Attaquer » envoie la pile** (#588, décision de Pierre du 19/11) : sans visée
   *  ni « Envoyer », par le même envoi que la rose (`sendOrder`). La fiche se ferme au départ. */
  const strikeFrom = useCallback(
    (offer: Offer) => {
      if (
        (offer.key !== 'strike' && offer.key !== 'march' && offer.key !== 'capture') ||
        inFlight.current
      )
        return;
      const { aim, pile } = offer;
      const capturing = offer.key === 'capture' && aim.kind === 'strategic';
      const label =
        offer.key === 'capture'
          ? fr.strikes.takeVerb
          : offer.key === 'march'
            ? fr.strikes.marchVerb
            : fr.drop.verbs.attack;
      const named =
        aim.kind === 'camp'
          ? fr.camps.marker
          : aim.kind === 'objective'
            ? (fr.objectives.names[
                view.objectives.find((objective) => objective.id === aim.objectiveId)?.key ?? ''
              ] ?? '—')
            : aim.kind === 'strategic'
              ? (() => {
                  const key = view.strategicPoints.find((point) => point.id === aim.pointId)?.key;
                  return key === undefined ? '—' : fr.points.names[key];
                })()
              : '—';
      inFlight.current = true;
      setOrderError(null);
      sendOrder(pile.station, pile.troopIds, {
        aim,
        type: 'attack',
        label,
        consequence: '',
        mission:
          capturing && aim.kind === 'strategic'
            ? { kind: 'capture', target: { kind: 'point', id: aim.pointId } }
            : { kind: 'march' },
      }).then(
        (filed) => {
          settle();
          afterSent({ ...filed, destination: named }, label);
          setSelectedCamp(null);
          setSelectedObjective(null);
          setSelectedPoint(null);
        },
        (problem: unknown) => {
          settle();
          handleError(problem, setOrderError);
        },
      );
    },
    [sendOrder, settle, afterSent, view.objectives, view.strategicPoints],
  );
  const selectedLootSighting =
    selectedLoot === null
      ? null
      : (view.lootSightings.find(
          (sighting) => sighting.id === selectedLoot.id && sighting.present,
        ) ?? null);
  const poster = useCallback(
    (label: MapLabel) => {
      return posterOf(label, view, Date.now()) === null ? null : (
        <LivePoster label={label} view={view} />
      );
    },
    [view],
  );
  const closeWindow = useCallback(
    (name: BoardWindow, replace = false) => {
      void navigate({ search: (previous) => withoutWindow(previous, name), replace });
    },
    [navigate],
  );

  const openWindow = useCallback(
    (name: BoardWindow) => {
      void navigate({ search: (previous) => withWindow(previous, name) });
    },
    [navigate],
  );

  /** **Le grand moment d'une fin** (#442) : la carte le joue, puis la feuille s'ouvre ; sans
   *  moment (Blitz, une fin sans lieu), la feuille s'ouvre tout de suite. */
  const [moment, setMoment] = useState<Moment | null>(null);
  const markEnded = useOpenedOnce(
    ending.key === null ? null : `wws-ending-${seat.seasonId}-${ending.key}`,
    () => {
      const played = momentOf(ending.key, {
        mode: view.mode,
        nation: view.me.nation,
        eliminatedAt: view.me.eliminatedAt,
        journal: view.journal,
        verdict: view.season.verdict,
        concludedAt: view.season.outcome.concludedAt,
        strategicPoints: view.strategicPoints,
      });
      if (played !== null) return setMoment(played);
      markEnded();
      openWindow('press');
    },
  );
  /** **Mon QG tombé en Mondiale** (ADR 0048, #739) : sa chute se joue une fois, sans feuille. */
  const fall =
    ending.key === null
      ? fallMomentOf({
          mode: view.mode,
          hqFellAt: view.me.hqFellAt,
          buildings: view.me.buildings,
          journal: view.journal,
        })
      : null;
  const markFallen = useOpenedOnce(
    fall === null ? null : `wws-fall-${seat.seasonId}-${view.me.hqFellAt}`,
    () => setMoment(fall),
  );

  /**
   * **Une pile composée, mise en main** — depuis le panneau d'une garnison ou depuis la modale
   * d'un site, qui porte la même composition depuis la décision 61a. C'est la même main que la
   * pile levée sur la carte : un bâtiment n'a pas de figurines à prendre, pas d'autre flux.
   */
  const prepareColumn = useCallback(
    (station: TroopStation, troopIds: ReadonlyArray<string>) => {
      /** `home` is the one address no column leaves from — the panel offers nothing there, so
       *  this branch only guards the type. */
      if (station.kind === 'home') return;
      /** La modale s'efface avec la pile qu'elle vient de mettre en main : la destination se pose
       *  sur la carte, et une fenêtre de 1180 pixels par-dessus cacherait la cible. */
      if (station.kind === 'building') closeWindow('site');
      liftHand({ kind: 'held', station, troopIds });
    },
    [liftHand, closeWindow],
  );

  const bringForward = useCallback(
    (name: BoardWindow) => {
      void navigate({ search: (previous) => withWindow(previous, name), replace: true });
    },
    [navigate],
  );

  /**
   * The command sheet, served on a player's very first Blitz board and by the settings line after
   * that. The flag is read once at mount: marking it seen inside the season must not make the
   * sheet vanish under a re-render, only stop the *next* arrival from serving it.
   */
  /** **Le canal général se tient au plateau, fenêtre ouverte ou non** : le badge du rail compte
   *  et le tic-tac sonne quand on regarde ailleurs (`telegraph.ts`). */
  const telegraph = useTelegraph(seat);

  /** **En Mondiale, les premiers pas tiennent l'entrée** (ADR 0027 §2) : la feuille ne s'ouvre
   *  plus d'elle-même, elle se relit depuis les Réglages. La Blitz garde la sienne. */
  const [briefing, setBriefing] = useState(() => blitz && !briefingSeen());
  const firstSteps = useFirstSteps(view, seat);
  const boardOpen = windows.includes('personalBoard');
  const researchOpen = windows.includes('research');
  /** The windows drawn as windows: the personal board is the band, its flag only unfolds it. */
  const surfaces = windows.filter(
    (name): name is Exclude<BoardWindow, 'personalBoard'> => name !== 'personalBoard',
  );
  const stepCue = firstSteps?.cue ?? null;
  const stepText = stepCue === null ? null : fr.firstSteps.cue[stepCue.say];
  /** Repliés ou passés, les premiers pas se reprennent depuis l'aide ; finis, il n'y a rien à reprendre. */
  const resumeSteps =
    firstSteps === null || firstSteps.lit === null || firstSteps.shown === 'open'
      ? null
      : () => firstSteps.show('open');
  const cuedLabel = stepCue?.kind === 'map' ? markerOfStation(view, stepCue.station) : null;
  // The bubble is drawn by the map, which the camera is still coming down on: it waits with the HUD.
  const entering = useEntering();
  /** Le même objet tant que la bulle ne change pas : la carte ne se redessine pas pour un égal. */
  const mapCue = useMemo(
    () => (cuedLabel === null || stepText === null ? null : { labelId: cuedLabel, text: stepText }),
    [cuedLabel, stepText],
  );

  /**
   * The morning edition: with **unread** critical news, the journal is already on the desk on
   * arrival. Once per arrival, and never over a deep link asking for another surface.
   *
   * Unread is the whole condition. It used to open on any critical dispatch ever filed, so the
   * same battle greeted a player on every visit until the season ended — a paper that reprints
   * yesterday's headline is not an edition.
   */
  /**
   * **Un joueur sans quartier général n'a rien sur la carte**, et la carte s'ouvre sur le monde
   * entier : il lui faudrait trouver son pays avant de pouvoir poser quoi que ce soit. La caméra
   * va donc à `me.openingPoint` — la capitale de 1940, seul point qu'on connaisse de lui tant
   * qu'il n'a rien bâti (décision 1b du 13/09) —, servi par le serveur parce que la table vit
   * avec l'index des régions, côté serveur. **Une Blitz cadre son QG**, que le serveur sert au
   * même champ et que la carte de départ pose au lancement, un quart du théâtre autour
   * (`openingFrameOf`) : la distance nulle laisse ce cadre décider.
   *
   * Une seule fois, et jamais après la pose : un recadrage qui reviendrait à chaque vue reprendrait
   * la caméra des mains du joueur.
   */
  const framedOnOpening = useRef(false);
  useEffect(() => {
    if (framedOnOpening.current) return;
    const places = openingFrameOf({
      theatre: blitzTheatre,
      hqLevel: view.me.hqLevel,
      openingPoint: view.me.openingPoint,
      pieces: view.me.buildings.map((building) => building.point),
    });
    if (places === null) return;
    framedOnOpening.current = true;
    setFocus({
      ids: [],
      places,
      distance: blitzTheatre === null ? NATION_VIEW_DISTANCE : 0,
      nonce: Date.now(),
    });
  }, [blitzTheatre, view.me.hqLevel, view.me.openingPoint, view.me.buildings]);

  /**
   * **Le rejeu d'absence** (#439) : ce qui est neuf depuis la dernière lecture, rejoué sur la
   * carte. La file se fige à l'ouverture ; elle part quand la carte se voit, le cadrage
   * d'ouverture posé. Une dépêche arrivée pendant ce temps a les tampons ordinaires.
   */
  const markToured = useMutation(api.journal.markToured);
  const [absenceQueue] = useState(
    () => (landAt: (at: LonLat) => boolean, motion: MapMotion) =>
      absenceTourOf(
        view.journal,
        { journalReadAt: view.journalReadAt, absenceTourAt: view.absenceTourAt },
        {
          mode: view.mode,
          concluded: view.season.outcome.concludedAt !== null,
          arrivedOnReport: report !== undefined,
          firstStepsShown: shownStepOf(view) !== null,
          defeated: view.me.defeated,
          motion,
        },
        landAt,
      ),
  );
  const absenceTour = useMemo(
    () => ({
      queue: absenceQueue,
      lift: narrow ? sheetLift('peek') : 0,
      onSeen: () => void markToured(seat).catch(() => undefined),
    }),
    [absenceQueue, narrow, markToured, seat],
  );

  const playedMoment = useMemo(
    () =>
      moment === null
        ? null
        : {
            moment,
            lift: narrow ? sheetLift('peek') : 0,
            onEnd: () => {
              setMoment(null);
              if (moment.kind === 'fall' && ending.key === null) return markFallen();
              markEnded();
              openWindow('press');
            },
          },
    [moment, narrow, openWindow, markEnded, markFallen, ending.key],
  );

  const editionServed = useRef(false);
  useEffect(() => {
    if (editionServed.current) return;
    editionServed.current = true;
    if (windows.length || report !== undefined) return;
    if (!view.journal.some((dispatch) => dispatch.unread && dispatch.severity === 'critical'))
      return;
    void navigate({
      search: (previous) => withWindow(previous, 'journal'),
      replace: true,
    });
  }, [windows, report, view.journal, navigate]);

  /**
   * **L'arrivée sur une dépêche de combat** (lot mobile-3, §6) : l'adresse d'une notification
   * d'attaque seule porte l'engagement. La carte se centre sur le lieu, et la dépêche s'ouvre —
   * en feuille à l'aperçu sous le seuil, en manchette du journal au-dessus. L'adresse la rend
   * ensuite : c'est une arrivée, et recharger la page ne doit pas la rejouer. Une dépêche que la
   * vue ne sert plus (au-delà des derniers comptes rendus) retombe sur le journal.
   */
  const reportServed = useRef<string | null>(null);
  useEffect(() => {
    if (report === undefined) {
      reportServed.current = null;
      return;
    }
    if (reportServed.current === report) return;
    reportServed.current = report;
    const combat = view.journal.find((dispatch) => dispatch.combat?.id === report)?.combat ?? null;
    if (combat !== null) {
      setFocus({
        ids: [],
        places: [[combat.point.lon, combat.point.lat]],
        lift: narrow ? sheetLift('peek') : 0,
        distance: DISPATCH_VIEW_DISTANCE,
        nonce: Date.now(),
      });
      if (narrow) setOpenedReport(report);
      else setJournalLead(report);
    }
    void navigate({
      search: (previous) => {
        const { report: _served, ...rest } = previous;
        return narrow && combat !== null ? rest : withWindow(rest, 'journal');
      },
      replace: true,
    });
  }, [report, view.journal, narrow, navigate]);

  const openedDispatch =
    openedReport === null
      ? null
      : (view.journal.find((dispatch) => dispatch.combat?.id === openedReport) ?? null);
  const openedCombat = openedDispatch?.combat ?? null;
  /** Ce qui se tient encore à soi au lieu d'un combat : la garnison qu'ouvre sa dépêche. */
  const garrisonAtCombat = useCallback(
    (combat: CombatReport) => stationAtCombat(view.me, combat, marching, contactKm(blitzTheatre)),
    [view.me, marching, blitzTheatre],
  );
  const combatStation = openedCombat === null ? null : garrisonAtCombat(openedCombat);
  const locate = useCallback((place: { readonly lon: number; readonly lat: number }) => {
    setFocus({
      ids: [],
      places: [[place.lon, place.lat]],
      distance: DISPATCH_VIEW_DISTANCE,
      nonce: Date.now(),
    });
  }, []);
  /** « Chercher un lieu » (#721) : la carte se rapproche du lieu, villes et régions confondues. */
  const loadPlaces = useCallback(
    async () => placesOf(atlas, (await loadRegionIndex()).point),
    [atlas],
  );
  const goToPlace = useCallback((place: Place) => {
    setFocus({
      ids: [],
      places: [place.lonLat],
      distance: PLACE_VIEW_DISTANCE[place.kind],
      nonce: Date.now(),
    });
  }, []);
  const showCombat = useCallback((combat: CombatReport) => locate(combat.point), [locate]);

  /**
   * **Rejouer une dépêche** : le serveur d'abord — un refus reste dans la dépêche, rien d'autre
   * ne bouge —, puis ce qui couvrirait la scène se ferme (le journal, lu comme à sa fermeture ;
   * la feuille d'arrivée ; la pièce en main) et la carte joue.
   */
  const convex = useConvex();
  const markJournalRead = useMutation(api.journal.markRead);

  /**
   * **Un combat nouveau se joue sur la carte** (#272) : le point se masque dès qu'on l'apprend,
   * puis la carte joue la vue que `replayOf` rend. Rien à la première vue, rien en Blitz : la
   * Mondiale seule. **Sa dépêche attend la fin de la scène** : elle disait l'issue avant
   * l'animation. Sans scène, la carte le dit aussitôt (`onCombatSettled`) et elle paraît.
   */
  const combatsKnown = useRef<ReadonlySet<string> | null>(null);
  const [mapCombats, setMapCombats] = useState<ReadonlyArray<MapCombat>>([]);
  const [heldDispatches, setHeldDispatches] = useState<ReadonlySet<string>>(NO_IDS);
  const releaseDispatch = useCallback(
    (id: string) =>
      setHeldDispatches((current) => {
        if (!current.has(id)) return current;
        const next = new Set(current);
        next.delete(id);
        return next;
      }),
    [],
  );
  /** Ce que le journal montre : une cargaison coulée attend la scène de son combat. */
  const shownJournal = useMemo(
    () => withoutHeld(view.journal, heldDispatches),
    [view.journal, heldDispatches],
  );
  const shownView = useMemo(() => ({ ...view, journal: shownJournal }), [view, shownJournal]);
  /** Avant la peinture : une dépêche qui attend une scène ne paraît pas une image trop tôt. */
  useLayoutEffect(() => {
    const reports = view.journal.flatMap((dispatch) => dispatch.combat ?? []);
    const fresh = scenesToPlay(blitz, combatsKnown.current, reports, Date.now());
    combatsKnown.current = new Set(reports.map((report) => report.id));
    if (fresh.length === 0) return;
    setHeldDispatches((current) => new Set([...current, ...fresh.map((report) => report.id)]));
    // Kept until the map says so — or past any scene, a map that never answered.
    for (const report of fresh) setTimeout(() => releaseDispatch(report.id), DISPATCH_HOLD_MAX_MS);
    setMapCombats((current) => [
      ...current,
      ...fresh.map((report) => {
        // My battery's place (#325), served to the shooter alone: its targets face it.
        const from =
          report.firedFrom === undefined
            ? null
            : ([report.firedFrom.lon, report.firedFrom.lat] as const);
        return {
          id: report.id,
          point: [report.point.lon, report.point.lat] as const,
          view: null,
          toward: from ?? homewardOf(report.point, view.arcs, report.side),
          from,
        };
      }),
    ]);
    for (const report of fresh)
      convex
        .query(api.replay.replayOf, { ...seat, combatId: report.id })
        .then((served) => {
          if ('refusal' in served) return releaseDispatch(report.id);
          setMapCombats((current) =>
            current.map((combat) =>
              combat.id === report.id ? { ...combat, view: served } : combat,
            ),
          );
        })
        .catch(() => releaseDispatch(report.id));
  }, [view.journal, view.arcs, convex, seat, blitz, releaseDispatch]);
  const launchReplay = useCallback(
    async (dispatch: JournalDispatch): Promise<string | null> => {
      if (dispatch.combat === null) return null;
      try {
        const served = await convex.query(api.replay.replayOf, {
          ...seat,
          combatId: dispatch.combat.id,
        });
        if ('refusal' in served) return fr.errors[served.refusal]();
        if (windows.includes('journal')) {
          void markJournalRead(seat).catch(() => undefined);
          setJournalLead(null);
          closeWindow('journal');
        }
        setOpenedReport(null);
        dropHand();
        setReplay({ view: served, said: dispatch.text, step: null, playing: true, stepping: null });
        return null;
      } catch (error) {
        return errorMessage(error) ?? unexpected(error);
      }
    },
    [convex, seat, windows, markJournalRead, closeWindow, dropHand],
  );
  const openReport = useCallback(
    (combatId: string) => {
      const dispatch = view.journal.find((each) => each.combat?.id === combatId);
      if (dispatch === undefined) return;
      // A refusal is said as the dispatch's own button says it (ADR 0015).
      void launchReplay(dispatch).then((said) => said !== null && notify(said));
    },
    [view.journal, launchReplay],
  );
  const replayStep = useCallback(
    (step: ReplayStep, ended: boolean) =>
      setReplay(
        (current) => current && { ...current, step, playing: ended ? false : current.playing },
      ),
    [],
  );
  const heldCourse = hand.kind === 'held' ? (hand.course ?? null) : null;
  const courseHand = useMemo(() => {
    const arc = view.arcs.find((one) => one.id === heldCourse);
    return arc?.state === 'mine' ? { arc, asset: view.me.asset } : null;
  }, [view.arcs, view.me.asset, heldCourse]);
  /** **Le verbe visé et sa route** : sous le doigt, la visée tient la place de l'arrêt du pointeur. */
  const aimResting = useMemo(
    (): RestAim | null =>
      aim === null || aimedVerb === null || !isOrder(aimedVerb)
        ? null
        : { ...choiceOf(aimedVerb), ...aim.target.at },
    [aim, aimedVerb],
  );
  const rested = aimResting ?? resting;
  const { preview, dropNotes, dropFuel, aimRoute, then } = useOrderPreview(seat, column, rested, {
    grouped,
    blitz,
    course: courseHand,
    chain,
  });
  previewNow.current =
    rested === null || preview === undefined ? undefined : { choice: rested, preview };
  if (previewNow.current !== undefined) lastSeen.current = previewNow.current;
  if (rested !== null && then !== undefined) lastThen.current = { choice: rested, then };
  const chainChip = useMemo(
    () =>
      !chainable
        ? null
        : chainChipOf({
            asset: view.me.asset,
            key: chainKey.held,
            chain,
            resting: rested,
            preview,
            then,
            column: column?.rule ?? null,
          }),
    [chainable, view.me.asset, chainKey.held, chain, rested, preview, then, column],
  );
  const chainRun = useMemo(
    () => chain?.preview.route.points.map((point) => [point.lon, point.lat] as LonLat) ?? null,
    [chain],
  );
  /** **Ce que la feuille et l'étiquette disent de la visée** (#586) : le verbe de la pastille, le
   *  lieu que l'aperçu nomme, puis ses notes ; un refus connu remplace « Envoyer ». */
  const handAim = useMemo(() => {
    if (aim === null || aimedVerb === null) return null;
    const { target } = aim;
    const place = isOrder(aimedVerb)
      ? aimPlaceOf(choiceOf(aimedVerb).aim, preview ?? undefined)
      : target.lonLat === null
        ? '—'
        : fr.aim.pointAt(target.lonLat[0], target.lonLat[1]);
    return handAimOf(
      target.verbs.map((verb) => chipOf(verb, target.forbidden).verb),
      aim.chosen,
      place === '—' ? '…' : place,
      dropNotes,
    );
  }, [aim, aimedVerb, preview, dropNotes]);
  const keptAim = useMemo((): Exclude<DropVerdict, 'none'> | null => {
    if (aim === null || aimedVerb === null || handAim === null) return null;
    return handAim.refusal !== null
      ? 'refused'
      : chipOf(aimedVerb, aim.target.forbidden).tone === 'fight'
        ? 'fight'
        : 'order';
  }, [aim, aimedVerb, handAim]);
  const shownLabels = useMemo(
    () => [
      ...(chain === null || hand.kind !== 'held' || hand.station.kind !== 'point'
        ? labels
        : [...labels, gateLabel('hand', hand.station.lonLat)]),
      ...(handAim === null || aim?.target.lonLat == null
        ? []
        : [aimLabel(aim.target.lonLat, handAim.line)]),
    ],
    [labels, chain, hand, handAim, aim],
  );
  const cargoOpen = cargoOpenUnder(aim !== null, availablePiles, carryingTokens);
  const {
    touch: aimTouched,
    choose: chooseVerb,
    cancel: cancelAim,
    send: sendHandAim,
  } = handAimState;
  const sendAim = useCallback(
    () => sendHandAim(handAim?.refusal ?? null, actOnCompass),
    [sendHandAim, handAim, actOnCompass],
  );

  /** Le mât visé par la confirmation, relu dans la vue : effacé, la carte se ferme d'elle-même
   *  plutôt que d'annoncer un niveau qui n'existe plus. */
  const razed = view.me.buildings.find((building) => building.id === demolition?.buildingId);
  // After the map's own effects: it has read the list on the view that lost the maquette.
  useEffect(() => {
    setRazing((ids) => razingStill(ids, view.me.buildings));
  }, [view.me.buildings]);
  useEffect(() => {
    setLeaving((points) => leavingStill(points, view.me.outposts));
  }, [view.me.outposts]);
  const dismantled = view.me.outposts.find((outpost) => outpost.id === dismantling?.outpostId);

  /** Les feuilles montées au téléphone : elles seules couvrent la carte (#189). */
  const [sheets, setSheets] = useState(0);
  const countSheet = useCallback((delta: 1 | -1) => setSheets((count) => count + delta), []);
  /** **Le plancher suit le cran courant de la feuille de sélection, mesuré** (décision 3a du
   *  05/10) : réduite, la feuille ne couvre que son en-tête et la rose se pose plus bas au lieu
   *  de se caler contre le bandeau. Sans feuille de sélection, la moitié réservée d'avant. */
  const fingerRose = useMemo(
    () => (narrow ? { floor: selectionSheet ?? sheetHeight('half') } : null),
    [narrow, selectionSheet],
  );

  /**
   * **Les recrutements commencés, datés par l'atelier** : la vue ne sert que la liste des casernes
   * occupées, et « En cours » ne vit que sous le seuil. Le bureau s'abonne aussi, pour que les
   * cartes d'un site sélectionné soient prêtes au premier clic (#581).
   */
  const workshop = useQuery(api.troops.workshop, seat);
  const recruitments = useMemo<ReadonlyArray<RecruitmentDue>>(
    () =>
      (workshop?.facilities ?? []).flatMap((facility) => {
        const started = facility.queue.filter((batch) => batch.started);
        if (started.length === 0) return [];
        const head = started.reduce((first, batch) =>
          batch.minutesLeft < first.minutesLeft ? batch : first,
        );
        return [
          {
            buildingId: facility.id,
            key: facility.key,
            regionId: facility.regionId,
            regionName: facility.regionName,
            endsAt: workshop!.loadedAt + head.minutesLeft * 60_000,
            span: head.minutes * 60_000,
          },
        ];
      }),
    [workshop],
  );
  const underway = useMemo(() => underwayOf(view, recruitments), [view, recruitments]);

  /** **Un bâtiment se cadre même calque éteint** : sans le calque, son mât n'existe pas et la
   *  carte n'aurait rien à rejoindre — on vise alors le point de sa région. */
  const focusBuilding = useCallback(
    (building: { key: string; point: LonLat | null }, distance?: number) => {
      const at = distance === undefined ? {} : { distance };
      if (!toggles.buildings && building.point !== null)
        setFocus({ ids: [], places: [building.point], ...at, nonce: Date.now() });
      else setFocus({ ids: [buildingLabelId(building)], ...at, nonce: Date.now() });
    },
    [toggles.buildings],
  );

  const locateUnderway = useCallback(
    (line: Pick<Underway, 'place'>) => {
      const { place } = line;
      if (place.kind === 'movement') setFocus({ ids: [place.arcId], nonce: Date.now() });
      else if (place.kind === 'outpost')
        setFocus({ ids: [outpostPinId(place.outpostId)], nonce: Date.now() });
      else focusBuilding(place);
    },
    [focusBuilding],
  );

  /** **Le chemin du retour** : le quartier général, ou la capitale de 1940 tant qu'il n'est pas
   *  posé — le même repli que le cadrage d'ouverture. Demandé, il rapproche : on rentre chez soi
   *  pour y lire ses pièces, pas pour revoir le monde autour. */
  const recenterOnHome = useCallback(() => {
    const hq = view.me.buildings.find((building) => building.key === 'hq');
    if (hq !== undefined) focusBuilding(hq, homeViewDistanceOf(window.innerHeight));
    else if (view.me.capitalPoint !== null)
      setFocus({
        ids: [],
        places: [view.me.capitalPoint],
        distance: homeViewDistanceOf(window.innerHeight),
        nonce: Date.now(),
      });
  }, [view.me.buildings, view.me.capitalPoint, focusBuilding]);

  useEffect(() => {
    if (sent === null) return;
    const timer = setTimeout(() => setSent(null), SENT_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [sent]);

  const showBriefing = useCallback(() => setBriefing(true), []);

  /** Mène au geste du pas allumé : la pièce sur la carte, ou le plateau personnel. */
  const leadFirstStep = () => {
    if (stepCue?.kind === 'map')
      locateStation(stepCue.station, homeViewDistanceOf(window.innerHeight));
    else openWindow('personalBoard');
  };

  const nextActions = (frame: 'card' | 'sheet') => (
    <NextActions
      view={view}
      frame={frame}
      placements={foundation}
      armed={armed}
      error={mobilizeError}
      onArm={(debt) => {
        setMobilizeError(null);
        const due = view.me.foundation.find((candidate) => debtKey(candidate) === debt);
        hold(due === undefined ? null : { key: due.key, debt: due, title: fr.buildings[due.key] });
      }}
      onGoToMap={(point) => setFocus({ ids: [], places: [point], nonce: Date.now() })}
      onOpenSurface={openWindow}
      onOpenSite={openBuilding}
      onOpenOutpost={openOutpost}
      firstSteps={
        firstSteps === null || shownStepOf(view) === null ? null : (
          <FirstStepsList steps={firstSteps} onLead={leadFirstStep} />
        )
      }
      firstStep={
        firstSteps === null || firstSteps.lit === null || shownStepOf(view) === null
          ? null
          : {
              ...stepChipOf(firstSteps.done, firstSteps.lit, firstSteps.outpostFirst),
              go: stepCue?.kind === 'map' ? fr.nextActions.toMap : fr.nextActions.toPersonalBoard,
              onPick: leadFirstStep,
            }
      }
    />
  );

  return (
    <Shell
      view={shownView}
      telegraphUnread={telegraph.unread}
      todo={narrow ? nextActions('sheet') : replay === null && nextActions('card')}
      onShowBriefing={showBriefing}
      onResumeSteps={resumeSteps}
      recruitments={recruitments}
      onLocate={(place) => locateUnderway({ place })}
    >
      <SelectionSheetReport.Provider value={sheetPorts}>
        <SheetCount.Provider value={countSheet}>
          <ReplayLaunch.Provider value={launchReplay}>
            <RazeContext.Provider
              value={razeOf({ blitz, defeated: view.me.defeated }, (buildingId, at) => {
                setGarrison(null);
                setOrderError(null);
                /* Comme « démanteler » : sous le seuil la carte s'ancre au bord droit de l'écran. */
                setDemolition({ buildingId, x: window.innerWidth, y: at.y });
              })}
            >
              <div ref={board} className="relative min-w-0 flex-1">
                <BareMapPort read={readGround} keep={hand.kind === 'held'} port={bareTap} />
                {blitzTheatre !== null && view.me.hqLevel === 0 && !view.me.defeated && (
                  <div
                    role="status"
                    className="eyebrow-dark pointer-events-none absolute inset-x-0 top-1/2 z-10 -translate-y-1/2 text-center"
                  >
                    {fr.lobby.preparingMap}
                  </div>
                )}
                {tokens.chip}
                {/* **La languette « puis »** (Guerre éclair) : au doigt, elle tient lieu de Maj. */}
                {chainable &&
                  chain === null &&
                  globalThis.matchMedia?.('(pointer: coarse)').matches === true && (
                    <ChainTab held={chainKey.held} onHold={chainKey.hold} />
                  )}
                <WorldMap
                  blitz={blitzTheatre === null ? null : { theatre: blitzTheatre }}
                  atlas={atlas}
                  ground={ground}
                  arcs={view.arcs}
                  troops={view.me.troops}
                  columns={columns}
                  journal={shownJournal}
                  raceLead={raceLead}
                  labels={shownLabels}
                  standing={standing}
                  camps={camps}
                  pins={pins}
                  contacts={contacts}
                  maquettes={maquettes}
                  held={held}
                  outposts={reachedOutposts}
                  outpostZones={outpostZones}
                  strategicMasts={strategicMasts}
                  patrolHand={patrolHand}
                  cut={cut}
                  selectedCountry={country ?? null}
                  playerNation={view.me.nation}
                  indicators={toggles}
                  accentedMovement={hoveredMovement}
                  quietRouteScale={blitz}
                  underRouteScale={
                    orderError !== null && !narrow && !windows.includes('journal') ? (
                      <div className="hud paper-grain float border border-l-[3px] border-[var(--critical)] px-3 py-2 text-fine text-[var(--ink)]">
                        {orderError}
                      </div>
                    ) : undefined
                  }
                  onSelect={aimingOnPhone ? keepSelection : readBare}
                  onOpenBuilding={openBuilding}
                  onOpenWork={narrow ? openWork : undefined}
                  onOpenStack={openStack}
                  holding={holding}
                  departures={departures}
                  onPieceClick={view.me.defeated ? undefined : pieceClick}
                  onPieceCarry={view.me.defeated ? undefined : carryPiece}
                  onPieceDrop={dropPiece}
                  dropHintOf={dropHintOf}
                  onRestAim={restAt}
                  onRoseDismiss={dropHand}
                  onAim={aimTouched}
                  keptAim={keptAim}
                  onHeldCompass={setHeldCompass}
                  onOpenLoot={openLoot}
                  onOpenCamp={openCamp}
                  onOpenObjective={openObjective}
                  onOpenStrategic={openStrategic}
                  selectedLabel={
                    highlight?.labelId ??
                    (selectedSite === null ? null : buildingLabelId(selectedSite))
                  }
                  openStation={
                    garrison !== null
                      ? stationKeyOf(garrison.station)
                      : selectedSite === null
                        ? null
                        : stationKeyOf({ kind: 'building', buildingId: selectedSite.id })
                  }
                  selectedLootLabel={selectedLoot === null ? null : `loot-${selectedLoot.id}`}
                  heldLabel={heldUnlessReplay(heldLabel, replay !== null)}
                  reach={handReach ?? movementReach}
                  onCountryHover={setHoveredCountry}
                  onRegionHover={setHoveredRegion}
                  onScale={scaleStore.set}
                  onRegionsLoaded={keepRegionAt}
                  onDisbandGround={blitz ? undefined : setDisbandGround}
                  onMaquetteLookup={keepMaquetteAt}
                  onGroundLookup={keepGroundFacts}
                  onPointLookup={keepPointAt}
                  onArcHover={setHoveredArc}
                  onLabelHover={setHoveredLabel}
                  poster={poster}
                  compassOf={compassOfTarget}
                  onCompassAction={actOnCompass}
                  onDropRefused={dropHand}
                  dropNotes={dropNotes}
                  dropFuel={dropFuel}
                  aimRoute={aimRoute}
                  course={hand.kind === 'held' ? (hand.course ?? null) : null}
                  chain={chainChip}
                  chainRun={chainRun}
                  availablePiles={cargoOpen.availablePiles}
                  onCarryEnd={carryEnded}
                  onDisembark={view.me.defeated ? undefined : disembarkFromTag}
                  carriersShown={cargoOpen.carriersShown}
                  onTour={view.me.defeated || blitz ? undefined : tourSheet.onTour}
                  sheetMarks={tourSheet.marks}
                  onSheetPick={tourSheet.pick}
                  onRecallPatrol={view.me.defeated ? undefined : recallPatrolNow}
                  tourLoops={tourSheet.loops}
                  cue={entering ? null : mapCue}
                  combats={mapCombats}
                  onCombatSettled={releaseDispatch}
                  razing={razing}
                  dismantling={leaving}
                  onOpenReport={openReport}
                  onReportLifted={releaseDispatch}
                  selectedPiles={selectedPiles}
                  onLasso={blitz ? undefined : lasso}
                  onSelectHold={blitz || view.me.defeated ? undefined : startPicking}
                  selectionBar={selectionBar}
                  onTakeDepot={view.me.defeated ? undefined : takeDepot}
                  placing={placingCard}
                  sweep={sweep}
                  onSweepEnd={endSweep}
                  onSweepStatus={setSweepStatus}
                  onPlacePoint={placeAt}
                  onPlacingDismiss={dismissPlacing}
                  onPlacingAim={setPlacingAim}
                  aiming={column !== null}
                  focus={focus}
                  searchArea={searchArea}
                  fingerRose={fingerRose}
                  /* The journal's sheet counts from its address: loaded lazily, it would mount
                     after the absence tour had started, and stop it unseen. */
                  covered={narrow && (sheets > 0 || windows.includes('journal'))}
                  absenceTour={absenceTour}
                  moment={playedMoment}
                  concluded={view.season.outcome.concludedAt !== null}
                  reveal={reveal}
                  onHandOnBoard={cancelFrame}
                  replay={replay}
                  onReplayStep={replayStep}
                  replayBelow={narrow ? REPLAY_BELOW_NARROW : 0}
                />
                {selectedLoot !== null && selectedLootSighting !== null && (
                  <LootCrateCard
                    key={selectedLoot.id}
                    sighting={selectedLootSighting}
                    at={selectedLoot}
                    onClose={closeLoot}
                  />
                )}
                {selectedBuilding !== null && !narrow && (
                  <BuildingCard
                    key={selectedBuilding.id}
                    view={view}
                    seat={seat}
                    buildingId={selectedBuilding.id}
                    at={selectedBuilding}
                    garrison={buildingGarrison}
                    onClose={closeBuilding}
                  />
                )}
                {selectedCamp !== null && selectedCampView !== null && (
                  <CampBadge
                    key={selectedCamp.id}
                    camp={selectedCampView}
                    at={selectedCamp}
                    offers={campOffers}
                    onOffer={strikeFrom}
                    onOpenGunnery={() => openWindow('gunnery')}
                    cycle={campCycle}
                    onClose={closeCamp}
                  />
                )}
                {selectedObjective !== null && selectedObjectiveView !== null && (
                  <ObjectiveBadge
                    key={selectedObjective.id}
                    objective={selectedObjectiveView}
                    at={selectedObjective}
                    offers={objectiveOffers}
                    onOffer={strikeFrom}
                    cycle={objectiveCycle}
                    onClose={closeObjective}
                  />
                )}
                {selectedPoint !== null && selectedPointView !== null && (
                  <StrategicPointBadge
                    key={selectedPoint.id}
                    point={selectedPointView}
                    mine={selectedPointView.mine}
                    seat={seat}
                    nations={view.opponents.map((opponent) => opponent.nation)}
                    at={selectedPoint}
                    offers={pointOffers}
                    onOffer={strikeFrom}
                    cycle={pointCycle}
                    onClose={closePoint}
                  />
                )}
                {demolition !== null && razed !== undefined && (
                  /* Relu dans la vue à chaque image plutôt que recopié au clic : le mât disparaît au
             moment où le serveur répond, et la carte s'en va avec lui. */
                  <DemolitionCard
                    key={razed.id}
                    seat={seat}
                    view={view}
                    building={razed}
                    at={demolition}
                    onRazing={() => setRazing((ids) => [...ids, buildingLabelId(razed)])}
                    onRefused={() =>
                      setRazing((ids) => ids.filter((id) => id !== buildingLabelId(razed)))
                    }
                    onClose={() => setDemolition(null)}
                  />
                )}
                {dismantling !== null && dismantled !== undefined && (
                  /* Relu dans la vue comme le mât rasé : le point disparaît au moment où le serveur
             répond, et la carte s'en va avec lui. */
                  <DismantleCard
                    key={dismantled.id}
                    seat={seat}
                    view={view}
                    outpost={dismantled}
                    at={dismantling}
                    onDismantling={({ area, buildings }) => {
                      setLeaving((points) => [...points, { id: dismantled.id, area }]);
                      setRazing((ids) => [...ids, ...buildings]);
                    }}
                    onRefused={(buildings) => {
                      setLeaving((points) => points.filter(({ id }) => id !== dismantled.id));
                      setRazing((ids) => ids.filter((id) => !buildings.includes(id)));
                    }}
                    onClose={() => setDismantling(null)}
                  />
                )}
                {garrison && (
                  <GarrisonPanel
                    /* The pre-check is part of the panel's identity, not only its address: a second
               card of the same garrison — the cargo after the infantry — opens the same
               station and must arrive with *its* troops ticked, not the previous card's. */
                    key={`${stationKeyOf(garrison.station)}-${garrison.x}-${garrison.y}-${garrison.preselect.join()}`}
                    view={view}
                    seat={seat}
                    station={garrison.station}
                    at={garrison}
                    preselect={garrison.preselect}
                    onClose={closeGarrison}
                    onPrepare={prepareColumn}
                    onPickedChange={setGarrisonPicked}
                    cycle={outpostCycle}
                    onDismantle={(outpostId, at) => {
                      setGarrison(null);
                      setOrderError(null);
                      /* Sous le seuil la carte tient la largeur de l'écran : elle s'ancre à son bord droit. */
                      setDismantling({ outpostId, x: window.innerWidth, y: at.y });
                    }}
                  />
                )}
                {narrow && workId !== null && (
                  <Suspense fallback={null}>
                    <WorkSheet
                      view={view}
                      seat={seat}
                      workId={workId}
                      onClose={() => setWorkId(null)}
                    />
                  </Suspense>
                )}
                {/* **La feuille de route d'un transport** (#551) : ouverte depuis son étiquette. */}
                {!blitz && <TourSheet sheet={tourSheet} />}
                {/* Sous le seuil la feuille de visée prend sa place dès qu'une destination est nommée :
            une surface à la fois, et c'est la visée qui parle alors. */}
                {hand.kind === 'held' && hand !== dragged && (
                  <HandSheet
                    key={`${stationKeyOf(hand.station)}-${lifts}`}
                    view={view}
                    station={hand.station}
                    place={
                      hand.station.kind === 'point'
                        ? pilePlace(hand.station, stationNames(view), regionAt)
                        : stationNames(view).place(hand.station)
                    }
                    /** Entre deux cibles, ses troupes sont encore où elles partent (Guerre éclair). */
                    held={troopsAt(view.me, stationKeyOf(chain?.station ?? hand.station), marching)}
                    troopIds={hand.troopIds}
                    onApproach={() => {
                      const marker = markerOfStation({ me: view.me }, hand.station);
                      if (marker !== null)
                        setFocus({
                          ids: [marker],
                          lift: sheetLift('half'),
                          distance: PIN_APPROACH_DISTANCE,
                          nonce: Date.now(),
                        });
                    }}
                    offers={handOffers}
                    aim={handAim}
                    onChooseVerb={chooseVerb}
                    onSend={sendAim}
                    onCancelAim={cancelAim}
                    onCompose={compose}
                    onOffer={runOffer}
                    onTour={
                      view.me.defeated || blitz ? undefined : (id) => tourSheet.onTour(id, 'open')
                    }
                    onOpenGunnery={() => openWindow('gunnery')}
                    onDrop={dropHand}
                    cycle={handCycle}
                  />
                )}
                <CombatToasts
                  journal={view.journal}
                  quiet={replay !== null || view.me.defeated}
                  held={heldDispatches}
                  onShow={showCombat}
                />
                {openedDispatch !== null && openedCombat !== null && (
                  <DispatchSheet
                    dispatch={openedDispatch}
                    combat={openedCombat}
                    onOpenGarrison={
                      combatStation === null
                        ? null
                        : () => {
                            setOpenedReport(null);
                            openGarrison(combatStation, [], boardPoint());
                          }
                    }
                    onOpenJournal={() => {
                      setOpenedReport(null);
                      openWindow('journal');
                    }}
                    onClose={() => setOpenedReport(null)}
                  />
                )}
                {/* Le refus d'un ordre reste affiché jusqu'au geste suivant, la main toujours levée.
            **Plus rien n'y dit la visée** — le cartouche la porte (décision du 30/08). Au bureau il
            s'empile sous l'échelle du trajet, au coin droit (`underRouteScale`) ; ici, seulement au
            téléphone et quand le journal tient la marge droite (piste 1c) : centré en haut. */}
                {orderError !== null && (narrow || windows.includes('journal')) && (
                  <div
                    className={`hud paper-grain absolute z-[var(--z-band)] border border-l-[3px] border-[var(--critical)] px-3 py-2 text-fine text-[var(--ink)] float left-1/2 -translate-x-1/2 ${
                      narrow
                        ? 'top-[calc((var(--board-top)_-_var(--safe-top))/var(--hud-scale)_+_40px)]'
                        : 'top-[calc(var(--board-top)/var(--hud-scale)_+_12px)]'
                    }`}
                  >
                    {orderError}
                  </div>
                )}
                {/* **« En cours » se range pendant la visée** (refonte mobile, 1b) : la carte est alors à
            la cible, et la colonne passerait sous le doigt qui la nomme. */}
                {narrow && column === null && (
                  <div className="absolute top-[calc(var(--board-top)_-_var(--safe-top)_+_22px)] left-2 z-10">
                    <UnderwayColumn
                      lines={underway}
                      nation={view.me.nation}
                      fresh={sent === null ? null : `movement-${sent.movementId}`}
                      onLocate={locateUnderway}
                      onRecall={recallPatrolNow}
                    />
                  </div>
                )}
                {narrow && sent !== null && (
                  <div
                    className="absolute inset-x-[10px] bottom-[96px] z-[var(--z-indicator)]"
                    style={{ marginBottom: MAT_LIFT }}
                  >
                    <SentNotice
                      order={sent.order}
                      destination={sent.destination}
                      arrivesAt={sent.arrivesAt}
                      slots={blitz ? null : view.me.slots}
                      onFollow={() => setFocus({ ids: [sent.movementId], nonce: Date.now() })}
                    />
                  </div>
                )}
                {!narrow && (
                  <PlaceStrip
                    loadPlaces={loadPlaces}
                    onGo={goToPlace}
                    reading={
                      quietHover
                        ? null
                        : cursorReading({
                            region: hoveredRegion,
                            country: hoveredCountry,
                            holding:
                              hoveredRegion === null
                                ? null
                                : (knownRegionById.get(hoveredRegion.id) ?? null),
                            deposits:
                              hoveredRegion === null ? [] : depositsInRegion(hoveredRegion.id),
                          })
                    }
                    groundOpen={groundOpen}
                    scale={blitz ? null : scaleStore}
                  />
                )}
                {/* **Bas-droite, une rangée** (table plein écran, 13/10) : la fiche du survol posée à
            gauche de la pile des boutons, bas alignés, au même écart et à la même marge que la
            colonne des surfaces en face (`--table-gap`, `--table-margin`). Sous le seuil, les
            boutons passent en bas à gauche, au-dessus de la barre basse. */}
                <div className="pointer-events-none absolute right-(--table-margin) bottom-(--table-margin) z-[var(--z-indicator)] has-[[role=menu]]:z-[calc(var(--z-notice)+1)] flex items-end gap-(--table-gap) [&>*]:pointer-events-auto">
                  {/* En visée sous le seuil, toucher le sol nomme une destination : la feuille du sol
              prendrait la place de la visée et la désarmerait. */}
                  {!aimingOnPhone && (
                    <div style={{ marginBottom: MAT_LIFT }}>
                      <GroundPanel
                        selected={country ?? null}
                        hoveredCountry={quietHover ? null : hoveredCountry}
                        hoveredRegion={quietHover ? null : hoveredRegion}
                        holding={
                          hoveredRegion === null
                            ? null
                            : (knownRegionById.get(hoveredRegion.id) ?? null)
                        }
                        suspendedUntil={
                          hoveredRegion === null
                            ? null
                            : (suspendedUntilByRegion.get(hoveredRegion.id) ?? null)
                        }
                        view={view}
                        onDeselect={() => select(null)}
                        onOpen={setGroundOpen}
                      />
                    </div>
                  )}
                  {!narrow && (
                    <div className="pointer-events-none flex flex-col items-end gap-(--table-gap) [&>*]:pointer-events-auto">
                      {corner === 'controls' && (
                        <ControlsCard
                          onClose={() => setCorner(null)}
                          onResumeSteps={
                            resumeSteps === null
                              ? null
                              : () => {
                                  setCorner(null);
                                  resumeSteps();
                                }
                          }
                        />
                      )}
                      {corner === 'layers' && (
                        <CornerCard
                          wide
                          title={fr.foot.layersTitle}
                          onClose={() => setCorner(null)}
                        >
                          <LayersGrid />
                        </CornerCard>
                      )}
                      {replay === null && (
                        <MapButtons
                          narrow={false}
                          layers={view.mode !== 'blitz'}
                          onRecenter={recenterOnHome}
                          onCorner={setCorner}
                          sweep={sweepButton}
                        />
                      )}
                    </div>
                  )}
                </div>
                {/* Sous le seuil, les gestes vivent dans l'aide-mémoire du dossier de la nation : le
            coin ne porte que ce qu'on y touche souvent (refonte mobile, 1a), et cède la place au
            cartouche « transmis » le temps qu'il se lit. */}
                {narrow && sent === null && replay === null && (
                  <div
                    data-poster-floor
                    className="absolute bottom-(--table-margin) right-(--table-margin) z-[var(--z-indicator)]"
                    style={{ marginBottom: PHONE_LIFT }}
                  >
                    <MapButtons
                      narrow
                      layers={view.mode !== 'blitz'}
                      onRecenter={recenterOnHome}
                      onCorner={setCorner}
                      sweep={sweepButton}
                    />
                  </div>
                )}
                {narrow && corner === 'layers' && <LayersSheet onClose={() => setCorner(null)} />}
                {/* **Pendant le rejeu, la carte ne se commande pas** : un voile prend tous les gestes —
            ni lever, ni rose, ni caméra, que le rejeu conduit et ramène. */}
                {replay !== null && (
                  <div className="absolute inset-0 z-[var(--z-band)]">
                    <ReplayDeck
                      view={replay.view}
                      said={replay.said}
                      step={replay.step}
                      playing={replay.playing}
                      onToggle={() =>
                        setReplay((current) => current && { ...current, playing: !current.playing })
                      }
                      onStep={(direction) =>
                        setReplay(
                          (current) =>
                            current && { ...current, stepping: { direction, nonce: Date.now() } },
                        )
                      }
                      onLeave={() => setReplay(null)}
                    />
                  </div>
                )}
              </div>
              {/* **Le sous-main** (#122) : en Mondiale, la bande du plateau personnel est toujours sur
          la table, repliée tant que sa languette ne la déplie pas ; le rejeu la retire, et la barre des
          réserves et de la clé la remplace, comme le temps que le plateau se charge. */}
              {!blitz && replay !== null && <FootBar view={view} />}
              {!blitz && replay === null && (
                <Suspense
                  fallback={
                    <>
                      <HoldEntrance />
                      <FootBar view={view} />
                    </>
                  }
                >
                  <PersonalBoard
                    view={view}
                    seat={seat}
                    open={boardOpen}
                    research={researchOpen}
                    onResearch={(open) => (open ? openWindow('research') : closeWindow('research'))}
                    front={surfaces.length === 0 || windows.at(-1) === 'personalBoard'}
                    onOpen={(open, replace) =>
                      open ? openWindow('personalBoard') : closeWindow('personalBoard', replace)
                    }
                    focused={boardOpen || selectedBuilding !== null ? (focused ?? null) : null}
                    site={selectedSite}
                    onDeselectSite={deselectSite}
                    onOpenSiteSheet={() => openWindow('site')}
                    onUnfold={reframe}
                    onHoldTile={holdTile}
                    placing={placing?.key ?? null}
                    onPlaceTile={placeTile}
                    maquetteAt={maquetteAt}
                    onTakeTokens={(resource, event) => tokens.start('board', resource, event)}
                    cue={
                      stepCue?.kind === 'rack' && stepText !== null
                        ? { rack: stepCue.rack, text: stepText, tile: stepCue.tile }
                        : null
                    }
                  />
                </Suspense>
              )}
              {/* **Une frontière par fenêtre** (#161) : la fenêtre qu'on ouvre pour la première fois
              se charge sans cacher celle qu'elle remplace, qui peut alors se replier. */}
              <BoardWindows
                surfaces={surfaces}
                view={shownView}
                seat={seat}
                telegraph={telegraph}
                theatre={blitzTheatre}
                ending={ending.facts}
                blitz={blitz}
                focused={focused}
                siteCycle={siteCycle}
                journalLead={journalLead}
                rumors={lootRumors}
                selectedRumorId={selectedRumorId}
                onSelectRumor={selectRumor}
                garrisonAt={garrisonAtCombat}
                onShowCombat={showCombat}
                onLocate={locate}
                onOpenGarrison={(station) => openGarrison(station, [], boardPoint())}
                onOpenWindow={openWindow}
                onPrepare={prepareColumn}
                onLocateStation={locateStation}
                onShowBriefing={showBriefing}
                onBringForward={bringForward}
                onClose={(name) => {
                  /** La manchette d'une notification ne survit pas au journal qui la portait. */
                  if (name === 'journal') setJournalLead(null);
                  closeWindow(name);
                }}
              />
              {briefing && (
                <BriefingSheet
                  theatre={blitzTheatre}
                  blitz={blitz}
                  onDismiss={() => {
                    markBriefingSeen();
                    setBriefing(false);
                  }}
                />
              )}
            </RazeContext.Provider>
          </ReplayLaunch.Provider>
        </SheetCount.Provider>
      </SelectionSheetReport.Provider>
    </Shell>
  );
}

const NO_IDS: ReadonlySet<string> = new Set();
/** **A combat's dispatch waits for its scene at most this long** (#272): a map that never tells
 *  does not keep it. @a-mesurer : un combat de dix secondes, l'attente de sa vue, une marge. */
const DISPATCH_HOLD_MAX_MS = REPLAY_MS + SINK_HOLD_MS + WAIT_MS + REPORT_HOLD_MS;

/** **À l'ouverture d'une Mondiale, la carte se cadre sur la nation** : assez près pour qu'elle
 *  tienne l'écran, sans fond de table. @a-mesurer */
const NATION_VIEW_DISTANCE = 60;

/** Au téléphone, le bandeau du rejeu et son compte rendu couvrent le bas de la carte : la scène
 *  se cadre dans ce qui reste au-dessus. */
const REPLAY_BELOW_NARROW = 0.45;

/** Clear of the closed hand the cursor draws, thirty-two pixels wide. */

/** Le temps de lire « transmis » et de voir la ligne neuve sortir de « En cours ». */
const SENT_NOTICE_MS = 6000;

/** En visée sous le seuil, toucher nomme une destination : la sélection du pays n'en est pas
 *  une, et la feuille du sol reviendrait sous le pouce une fois l'ordre parti. */
const keepSelection = (): void => {};

function Loading() {
  return (
    <div className="flex h-full items-center justify-center bg-[var(--desk)]">
      <span className="eyebrow-dark">{fr.board.loading}</span>
    </div>
  );
}
