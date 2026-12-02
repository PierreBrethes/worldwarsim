import {
  ACESFilmicToneMapping,
  Color,
  Fog,
  Frustum,
  Matrix4,
  MOUSE,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Plane,
  Ray,
  Raycaster,
  Scene,
  TOUCH,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Box3,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { isTyping } from '@/map/typing';
import {
  CLASSIC_MAPPING,
  buttonAt,
  cleanPressAt,
  releaseOf,
  type CleanPress,
  dragRoleAt,
  type MouseButton,
  type MouseMapping,
  type MouseRole,
} from '@/domain/mouse-mapping';
import type { Atlas, Detail } from '@/domain/atlas';
import { destinationPoint, type LonLat } from '@/domain/geo';
import type { RegionType } from '@/domain/ids';
import type { HoveredRegion, RegionIdentity } from '@/domain/world';
import {
  carriesBuilding,
  coastFacing,
  decodeCoast,
  groundOf,
  isLandingShore,
  reachedAshore,
  regionOf,
  nearestCoast,
  onRegionCoast,
  COAST_REACH_KM,
  type Coast,
} from '@/domain/coast';
import {
  groundAt,
  isOpenWaterCell,
  isWalkableCell,
  KM_PER_UNIT,
  type Ground,
  type Medium,
  type RouteGrid,
} from '@/domain/routing';
import { decodeRegionRaster, type RegionRaster } from '@/domain/region-raster';
import type { DisbandGround } from '@/domain/movement-orders';
import { PLACING_SNAP_KM } from '@/domain/construction';
import type { ArcView, TroopView } from '@/domain/player-view';
import type { PilePieces } from '@/domain/pile-pieces';
import { flowPaceOf, FLOW_TOUCH_MS, FrameDemand, HEARTBEAT_MS } from './frame-demand';
import { GROUP_SPACING } from '@/domain/pile-layout';
import {
  ANONYMOUS_SPAN,
  LAID_OUT_FOR,
  beamShareOf,
  posedScene,
  REFERENCE_PX_PER_UNIT,
  setNearFloor,
  TANK_SHARE,
  troopPinSpan,
  type PinnedBy,
  floorSpanOf,
  troopScale,
  troopWeight,
} from './figurines/figurine';
import { articulatedOf, type Cue, type Sequence, SequenceLayer } from './sequences';
import { type PlaneFile, planeFileOf } from './figurines/plane-rig';
import { FlagWindLayer } from './flag-wind';
import { type BeamPoint, LookoutBeams, MAX_BEAMS } from './lookout-beams';
import { type MastPoint, StrategicMasts } from './strategic-masts';
import { GEAR_MS, gearCues } from './outpost-gear';
import { BattleTraces } from './battle-traces';
import type { BattleTrace } from '@/domain/battle-traces';
import { MAX_LIVING, SiteLoopLayer } from './site-loops';
import { departureOf, touchOf } from './mooring';
import { Moorings } from './moorings';
import { Gangplanks } from './gangplanks';
import { Barges } from './barges';
import { Hoists } from './hoists';
import { HullBoardings, type Started } from './hull-boardings';
import {
  boardingVerdict,
  cutShort,
  gangwayDoor,
  gangwayOf,
  plankFoot,
  quayWay,
} from './timelines/gangway';
import { carrierBoarding, type Deck, deckOf } from './timelines/deck';
import { boomsOfScene } from './timelines/booms';
import { type Boom, HOISTED_ROLES } from './timelines/derrick';
import { hoistedBoarding } from './timelines/hoisted';
import { CombatLayer } from './combats';
import { razedOf, RazeLayer } from './razes';
import { veiledPiles } from './veils';
import { HeldBursts } from './held-bursts';
import { afloat, sceneSpan, stampStays } from '@/domain/combat-on-map';
import { barracksDoors, type DoorsPassing, joinedDoors, wayIn, wayOut } from './timelines/barracks';
import { ease } from './timelines/curves';
import { lengthOf, paceMs, together, walkOut, WALK_MIN_PX } from './timelines/walk';
import { deployAt, deployMs } from './timelines/deploy';
import { crownWayOf } from './timelines/disband';
import { ringsLeft } from './unplayed';
import { BOARDING_PX, boardingOf } from './timelines/boarding';
import { bargeGroundOf, bargeOf, merged } from './timelines/barge';
import { beachBoatsOf } from './timelines/beach-boats';
import { assaultOf, boatsOfScene, LANDING_PX, landingVerdict } from './timelines/beach-landing';
import { TAIL_GAP } from './timelines/airfield';
import { type Plank, planeBoardingOf } from './timelines/plane-boarding';
import { PlankMesh } from './plank';
import { LOADING_PX, MAX_CRATES } from './timelines/loading';
import {
  aroundTheFront,
  crateSearch,
  crateTaking,
  perronOf,
  plunderOf,
  sabotageOf,
  takingStepOf,
  type Trip,
} from './timelines/taking';
import {
  approachOf,
  AIRFIELD_LANES,
  filOf,
  flownLength,
  formation,
  landing,
  laneOf,
  parkingZ,
  takeoff,
} from './timelines/airfield';
import { berthOf, docking, HULL_BEAM_SHARE, launch, OFFSHORE, undocking } from './timelines/port';
import { troopMetres } from '@/domain/piece-size';
import type { UnitRole } from '@/domain/ids';
import { movementRoles } from '@/emblems/units/manifest';
import { Runways } from './runway';
import {
  arriving,
  delayed,
  departs,
  doorsOf,
  formationLead,
  haulSequence,
  inFormationOrder,
  landingOrder,
  launchLead,
  dockLeads,
  craneSequence,
  alongside,
  playable,
  THREAD_GAP_M,
  type Doors,
  type Departing,
  restAt,
  arrivalRings,
  undockLead,
  homing,
  isAirRole,
  isSeaRole,
  moors,
  slipSequence,
  spotOf,
  trackSequence,
} from './site-ways';
import {
  type Attempt,
  type Docked,
  dockedOf,
  joinedOf,
  mayDock,
  quayTaken,
  stillWaiting,
  tourStepOf,
  toursLetGo,
  undock,
} from './docks';
import { Ambience } from './ambience';
import { CURRENT_RIBBONS, RibbonLayer, WIND_RIBBONS } from './ribbons';
import type { ContourWeight } from '@/domain/contours';
import {
  boardInstant,
  DEFAULT_DAY_CYCLE,
  fullDayOver,
  nightOfAltitude,
  subsolarPoint,
  sunLightAt,
  type DayCycle,
} from '@/domain/daylight';
import { parseFx, type MapMotion } from '@/domain/map-motion';
import { drawnSizeAt, pieceScale } from './piece-scale';
import { DRAWN_SHARE, MAN_METRES, troopSpan } from '@/domain/piece-size';
import { ArcLayer, ARC_HOVER_THRESHOLD } from './arcs';
import { cameraYaw } from './billboard';
import {
  boardHoldOf,
  CAMERA_FOV,
  EYE_BACKOFF,
  EYE_FOV,
  nearPlaneAt,
  steepestTiltAt,
} from './camera-tilt';
import { CLOSEST_DISTANCE } from './closest-distance';
import { StillPointer } from './still-pointer';
import { descentDistance } from '@/domain/entrance';
import { castShadows, Lamp, LAMP_EXPOSURE, SHADOW_MAP } from './lamp';
import { FrameMeter, type FrameReading } from './frame-meter';
import { NightSky } from './night';
import { brightest, Halos, warmPieces } from './halo';
import { InkLayer } from './ink';
import { Airdrops, airdropPlan, playDrop, takerOffset } from './airdrops';
import { ParachuteLayer } from './parachute';
import { inkedLoops, TourInk, type TourLoop } from './tour-ink';
import type { InkBurst, StampWords } from '@/domain/ink-bursts';
import { circleAround, ReachRing } from './reach';
import {
  OutpostZones,
  type HeldReach,
  type ZoneFocus,
  type ZoneLabel,
  type ZonePoint,
} from './outpost-zones';
import { AimRibbon, aimRibbonOf } from './aim';
import { playTableSound, warmTableSoundOnFirstPress } from '../table-sound';
import type { RingState } from './ink-ring';
import type { Reach } from '@/domain/labels';
import { LabelLayer, type EdgeInsets, type LabelProjection, type NamedAnchor } from './labels';
import { PALETTE } from './palette';
import {
  buildCountries,
  coastWidthPx,
  COUNTRY_BORDER_MAX,
  COUNTRY_BORDER_REST,
  COUNTRY_DASH_PX,
  COUNTRY_GAP_PX,
  levelAt,
  levelOf,
  showLevel,
  type CountryMesh,
  type CountrySheet,
  type SheetLevel,
} from './countries';
import { buildBoard } from './board';
import { TerrainDrawings } from './terrain-drawings';
import { BASIN_MIN_RADIUS_PX, DepositBasins, SWEEP_GLOW_MS } from './deposit-basins';
import { BASIN_KM } from '@/domain/deposit-basins';
import { SweepWave } from './deposit-sweep';
import type { NearSheet } from './near-sheet';
import { RiverLayer, riverData } from './rivers';
import type { City } from '@/domain/atlas';
import { namedCities, namedSeas, namesShown } from '@/domain/place-names';
import { fromGeometryData } from './atlas-geometry';
import {
  RegionLayer,
  REGIONS_FULL_DISTANCE,
  REGIONS_GONE_DISTANCE,
  TRAME_SCALE,
  type HeldClaim,
} from './regions';
import { depositAim, PlacingGhost, threadPath, type ScreenPoint } from './placing';
import type { DepositCall } from '@/domain/construction';
import type { DepositKey } from '@/domain/ids';
import { COUNTRY_THICKNESS, PROJECTION, SEA_LEVEL, WorldFrame, framingDistanceOf } from './frame';
import { SearchAreaLayer, type SearchArea } from './search-area';
import { SeaLayer, type Foundation } from './sea';
import { MaquetteLayer, SOCLE_TOP, type SeaFront, type StandingMaquette } from './maquettes';
import { BARE_MS, flagCues, HOIST_MS, LOWER_MS } from './site-marks';
import {
  besideSites,
  StandingLayer,
  type DropVerdict,
  type PieceHold,
  type PiecePick,
  type Promotion,
  type StandingPile,
} from './standing';
import { PointerRest } from './pointer-rest';
import { nearer, screenRect, type PieceHit } from './piece-pick';
import type { Rect } from '@/domain/poster-placement';
import { CampLayer, type SurveyedCamp } from './annotations';
import { isPinOf, PIN_APPROACH_DISTANCE, PinLayer, type PinHit } from './pins';
import { ContactRings, type ContactSpot } from './contact-rings';
import type { Contact } from '@/domain/contacts';
import type { Pin, PinShape } from '@/domain/pins';
import { nationInk } from '@/domain/nations';
import { TheatreFrame } from './theatre';
import { CarryVeil } from './veil';
import type { Theatre } from '@/domain/theatres';
import { batteryAt, REPLAY_STAGE, ReplayScene, replayReach, type ReplayFire } from './replay';
import {
  REPLAY_MS,
  REPLAY_STEPS,
  replayAt,
  stepBounds,
  steppedFrom,
  type ReplayStep,
} from '@/domain/replay';
import type { ReplayView } from '@/domain/player-view';

export type { SearchArea } from './search-area';
export type { DropVerdict, PieceHold, PiecePick, StandingPile } from './standing';
export { labelOfPile } from './standing';
export type { StandingMaquette } from './maquettes';
export type { SurveyedCamp } from './annotations';

/**
 * What the player has raised, and the ink to draw it in. **Only ever his own**: `PlayerView`
 * carries no opposing building, so the map has nothing to filter — the fog holds on the shape
 * of the served data, not on a display test (ADR 0005).
 */
export type { HeldClaim } from './regions';
export type { ZoneFocus, ZonePoint } from './outpost-zones';

/** A shore is read around a pile's point this far out, in board units at full piece size —
 *  about a pile's reach: a formation's 0.6 for a tank, at a tank's span (ADR 0035). */
const SHORE_REACH = 0.6 * TANK_SHARE;
const SHORE_PROBES = 8;
/** **A site plays its taking from this size on screen** (px, window of 900): its socle under
 *  64 px takes its end pose (storyboard, ADR 0038 §7). */
const TAKING_PX = 64;
/** **The crate lies so many metres behind its column** (#279, « la pile s'arrête à un pas »), and
 *  the men stop so far before a door. `@a-mesurer` */
const CRATE_STEPS_METRES = 2.5;
const DOOR_STEP_METRES = 2;
const endKey = (at: Vector3): string => `${at.x.toFixed(5)},${at.z.toFixed(5)}`;

/** **A port reads the coast it faces within this many km of its point**, and its normal from the
 *  water within a few times this many of it: the water in front, not a bay's chord (#436).
 *  `@a-mesurer` */
const PORT_COAST_KM = 30;
const PORT_NEAR_KM = 5;

/** How much of its own colour a country gives off under the pointer, and once selected. */
const HOVERED_LIFT = 0.35;
const SELECTED_LIFT = 0.75;

/** @a-mesurer Délai avant de redemander `/coast.json` après un échec. */
const COAST_RETRY_MS = 3000;
/** **How near its fired-from point my gun stands** (#325), in degrees of longitude: its pile at
 *  that point, or a garrison at the foot of its building there. @a-mesurer */
const BATTERY_SEARCH_DEGREES = 0.05;
/** Half the width of a compass's km label, in CSS pixels: closer to the edge it would be cut. */
const LABEL_ROOM_PX = 40;
/** Under a finger, the point a held building aims at stands this far above it (#239). @a-mesurer */
const PLACING_FINGER_LIFT_PX = 64;
/** Closer than this the pointer is on its pin, and no thread is drawn between them. */
const TAUT_MIN_PX = 6;

/**
 * What picking reports from the acting click — whichever button the player put `act` on
 * (`MouseMapping`). `country` is null on the open sea; `region` is null there too, and
 * everywhere the region layer has faded out — far from the ground, the game aims at a country,
 * up close at a region.
 */
/**
 * **What the held building leaps onto** (ADR 0029): nothing (it stands under the pointer), the
 * open-sea coast of the region under the pointer (#221), or the nearest of a list of points — the
 * free deposits.
 */
export type PlacingMagnet =
  | { readonly kind: 'free' }
  | { readonly kind: 'coast' }
  /** The deposits a held exploitation calls (#239): all wake, those the pose takes attract. */
  | { readonly kind: 'deposits'; readonly calls: ReadonlyArray<DepositCall> };

/** What the board holds: its plate, its magnet, and the reach of the outposts it may go under. */
export type HeldPlacing = {
  readonly sprite: string | null;
  readonly magnet: PlacingMagnet;
  /** The outposts' reach the pose reads (`reachesOf`), graduated while held (#239, #375). */
  readonly reaches: ReadonlyArray<HeldReach>;
};

/**
 * **The thread of a placement, on screen** (#239), in CSS pixels of the map: the long one from
 * the ghost to the nearest deposit the pose takes (cut at the screen's edge when the deposit is
 * off it), and the taut one from the pointer to the pin the magnet holds — or the finger's.
 */
export type PlacingThread = {
  readonly long: {
    readonly from: ScreenPoint;
    readonly to: ScreenPoint;
    readonly bend: ScreenPoint;
    readonly off: boolean;
    readonly angle: number;
    readonly deposit: DepositKey;
    readonly place: string | null;
    readonly km: number;
  } | null;
  readonly taut: { readonly from: ScreenPoint; readonly to: ScreenPoint } | null;
  readonly refused: boolean;
};

/** A km label of a compass, in CSS pixels of the map. */
export type ZoneLabelOnScreen = {
  readonly at: ScreenPoint;
  readonly km: number;
  readonly kind: ZoneLabel['kind'];
};

/** The point the ghost holds, with what the board knows of it: whose region, its coast, land. */
export type PlacingSpot = {
  readonly lonLat: LonLat;
  readonly region: RegionIdentity | null;
  /** `null` until `/coast.json` has landed: no verdict on a coast the board has not read. */
  readonly coastal: boolean | null;
  readonly onLand: boolean;
};

/** **Où la caméra se tient** (#439) : le point visé, sa distance et le côté d'où elle regarde,
 *  en unités du plateau — de quoi la rendre telle quelle. */
export type CameraPose = {
  readonly target: readonly [number, number, number];
  readonly distance: number;
  readonly orientation: readonly [number, number, number];
};

/** A deposit the sweep names (#249), and when its front reaches it, in ms from its start. */
export type SweepTarget = { readonly id: string; readonly lonLat: LonLat; readonly hitMs: number };

/**
 * **Where the sweep's names stand on screen** (#249), in CSS pixels of the map: by the basin, or
 * at the edge of the map towards it (`off`, `angle` the way it lies). Only those the front has
 * reached.
 */
export type SweepTag = {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly off: boolean;
  readonly angle: number;
  /** The basin's radius on screen, as the map draws it: the card stands clear below it. */
  readonly radius: number;
};

export type MapActClick = {
  country: string | null;
  region: RegionIdentity | null;
  /** The place itself, land or water — `null` only when the ray leaves the board entirely. */
  point: LonLat | null;
  clientX: number;
  clientY: number;
};

/** A clean press that took one of my pieces, or a troop of the deployed one
 *  (`MapEngine.onPieceClick`). */
export type PieceClick = PiecePick & {
  clientX: number;
  clientY: number;
  /** Released where a long press took one troop of a squad: that troop, not the squad. */
  single?: boolean;
};

/** A clean press on a drawn piece (`MapEngine.onPiecePress`), already read through the mapping. */
export type PiecePress = {
  readonly labelId: string;
  readonly press: CleanPress;
  readonly pointerType: string;
  readonly clientX: number;
  readonly clientY: number;
};

/** Where a held piece's pointer stopped: what `onAct` gets, and the DOM label it stopped on —
 *  the canvas does not see under a label, so the point may be missing there. */
export type PointerStop = MapActClick & { labelId: string | null };

/**
 * **What a drag carries a piece from, or lets it go on** (glisser-déposer, 15/10): one of my
 * pieces the canvas draws, or a label — the canvas does not see under a label.
 */
export type CarryTarget =
  | { readonly kind: 'canvas'; readonly pick: PiecePick }
  | { readonly kind: 'label'; readonly labelId: string };

/** A finger holds this long on a piece before carrying it: a quicker finger pans the board. */
const LONG_PRESS_MS = 300;
/** **Held still this long on a squad, the press takes one troop** (POC « Manipuler les pions »,
 *  16/10): a quick drag takes the whole squad. Exported for the ring that fills meanwhile. */
export const DETACH_MS = 450;
/** The click a browser sends after a release arrives within this, the same turn of its loop. */
const CARRY_CLICK_MS = 250;

/**
 * The trowel, hot spot on its point — top *right* of the drawing, hence `29 3`: at `0 0` the
 * click would land twenty-nine pixels away from the tool. The fallback keyword is not
 * decoration either — without it the whole declaration is invalid and silently dropped.
 */
const TROWEL_CURSOR = 'url(/cursors/curseur-construire.png) 29 3, crosshair';

/** The aim wears a plain crosshair: there is no drawn cursor for it, and inventing one here
 *  would put a drawing decision in the engine. */
const AIM_CURSOR = 'crosshair';

/** One of my pieces under the pointer, nothing in hand, then in hand: the system's own hand —
 *  the copy on the board already says what is carried (ADR 0026 §6). */
const PIECE_CURSOR = 'grab';
const HOLDING_CURSOR = 'grabbing';

/** The one refusal the board shows with a cursor: holding a building over ground that has no
 *  shore to take it. The system's own, because refusal is a browser word before it is ours. */
const REFUSED_CURSOR = 'not-allowed';

/**
 * How long the orbit gets to settle before recomputing the overlap degradation of labels.
 * That computation measures the DOM; doing it while the camera turns would cost a layout
 * per frame.
 */
const CAMERA_REST_MS = 180;

/**
 * The journey toward an entity designated at the screen edge. Long enough to follow the
 * motion with the eyes — that is what teaches where the entity was — short enough not to
 * wait. Zoom does not move: only a cluster overflowing the field widens the view.
 */
const JOURNEY_MS = 500;
/** @a-mesurer : la marge autour des lieux que la caméra cadre, le `fit(…, 1.12)` de la maquette. */
const TOUR_FRAME_MARGIN = 1.12;
const SEARCH_AREA_MARGIN = 1.3;
/** Une zone de recherche se lit sur la carte (un disque, un anneau), non en figurines : elle ne
 *  suit pas la part dessinée des pièces, et ses 18 restent au-delà de l'approche des pièces.
 *  @a-mesurer */
const SEARCH_AREA_MIN_DISTANCE = 18;
const DEFAULT_MAX_DISTANCE = 300;
/** **Une tranche de compilation par tâche** (`warmPrograms`) : la carte au repos n'en sent
 *  rien, et les trois cents couches passent en quelques tâches. @a-mesurer */
const WARM_SLICE_MS = 4;
/** The share of its overshoot a target past the board's edge takes back each frame (#187).
 *  @a-mesurer */
const BOARD_HOLD_RATE = 0.12;
/** Development and the bench only: `?heure=2026-01-15T23:00Z` holds the sun at that instant, to judge it now. */
export function forcedInstant(search: string): number | null {
  const raw =
    import.meta.env.DEV || import.meta.env.VITE_BANC === '1'
      ? new URLSearchParams(search).get('heure')
      : null;
  // An unreadable hour is no hour: `NaN` would slip past the `??` and put the whole map out.
  const instant = raw === null ? Number.NaN : Date.parse(raw);
  return Number.isNaN(instant) ? null : instant;
}

/**
 * Below this accumulated motion, the gesture is a clean click and designates the aimed
 * entity; beyond, it was a camera orientation and nothing gets selected. Without this
 * split, every half-turn started on a country would end up selecting it on release.
 */
const CLEAN_CLICK_PX = 6;

/** `act` is a clean click, so the orbital controls are told to leave that button alone. */
const CONTROL_BY_ROLE: Readonly<Record<MouseRole, MOUSE | null>> = {
  orient: MOUSE.ROTATE,
  pan: MOUSE.PAN,
  act: null,
};

/** `null` for the side buttons, which the browser keeps for back and forward. */
type MouseButtonOrNull = ReturnType<typeof buttonAt>;

/**
 * What we keep of a press until its release. `panning` is frozen at press time: the mapping
 * never flips mid-drag, otherwise the gesture changes nature under the player's fingers.
 */
type Gesture = {
  readonly pointerId: number;
  /** `PointerEvent.pointerType` and `button`, kept raw: the domain says what they mean. */
  readonly pointerType: string;
  readonly index: number;
  readonly button: MouseButtonOrNull;
  readonly panning: boolean;
  traveledPx: number;
  x: number;
  y: number;
  pastThreshold: boolean;
  /** The piece a drag would carry, pressed on: the press does not orient the board. */
  carry: CarryTarget | null;
  carrying: boolean;
  /** Pressed on a label, which answers its own clean click. */
  readonly fromLabel: boolean;
  /** A finger's long press, waiting. */
  hold: ReturnType<typeof setTimeout> | null;
  /** A mouse held still on a squad: past `DETACH_MS` the drag takes the one troop pressed. */
  detach?: ReturnType<typeof setTimeout> | null;
  single?: boolean;
  /** **The lasso** (#130): Maj + drag on the bare board, the stroke as the hand drew it. */
  lasso?: Array<[number, number]>;
};

/**
 * Imperative engine: the scene is built once then driven by calls. No React dependency —
 * that is what keeps three.js on one side and the interface on the other, with a single
 * boundary.
 */
type Landing = { readonly point: Vector3; readonly country: CountryMesh };

type SortieCue = Extract<Cue, { kind: 'sortie' | 'entree' }>;
type SiteWayCue = Extract<Cue, { kind: 'formation' | 'retour' | 'depart' }>;

/** **The men of a squad come out in file** (`T.men.gap` of the storyboard), each to his place. */
const MEN_GAP_MS = 400;
/** The door waits a little once the last is through (`T.closeAfter` du storyboard). */
const CLOSE_AFTER_MS = 150;
/** A pile that does not stand within this time has its recruits in place, unwalked. */
const SORTIE_WAIT_MS = 2000;
/** **Its keel under its middle on the slip**, a share of its length (#270). `@a-mesurer` */
const KEEL_SHARE = 0.02;
/** **En réduites, la file tient 0,6 s**, puis la pile se pose (storyboard de la marche, #362). */
const FILE_HOLD_MS = 600;

/**
 * **The pace of each recruit** (`T.men`, `T.vehicle` of the storyboard): what it waits behind its
 * door (`lead`), its speed in metres of the model a second (`mps`) — the storyboard's, whose way
 * from the door to a rank 57 m off is some 52 m for a man in 3 s, 65 m for a tank in 3.2 s —, the
 * storyboard's own hour (`roll`), how far behind the one before it through the same door (`gap`,
 * `@a-mesurer`). A walk lasts its path over its pace, bounded round `roll` (`paceMs`).
 */
type Pace = {
  lead: number;
  mps: number;
  roll: number;
  gap: number;
  curve: (k: number) => number;
};
const PACES: Readonly<Record<'infantry' | 'armor' | 'landTransport' | 'artillery', Pace>> = {
  infantry: { lead: 300, mps: 17, roll: 3000, gap: 1000, curve: ease.march },
  armor: { lead: 550, mps: 20, roll: 3200, gap: 1500, curve: ease.drive },
  landTransport: { lead: 450, mps: 23, roll: 2800, gap: 1500, curve: ease.drive },
  artillery: { lead: 600, mps: 19, roll: 3400, gap: 1500, curve: ease.push },
};

/** **A tour's ring of ink at its quay**, in reduced motion (#278): its radius in metres of the
 *  site, the storyboard's 4.2 m. `@a-mesurer` */
const QUAY_RING_METRES = 4.2;

type Site = NonNullable<ReturnType<MaquetteLayer['siteOf']>>;

/** One metre of a site's model, in units of the board. */
function metreOf(site: Site): number {
  return site.toBoard(new Vector3()).distanceTo(site.toBoard(new Vector3(1, 0, 0)));
}

/**
 * **A truck's plan at a site's quay** (#271, #278), what `loadingAt` reads: its rank and the way
 * it faces there in the site's model, its length on the board, and `origin` the board point its
 * moves are measured from (its place in the pile, or its pawn's foot on a tour).
 */
function planOf(
  site: Site,
  siteId: string,
  at: {
    stop: Vector3;
    front: Vector3;
    rank: Vector3;
    rankFront: Vector3;
    long: number;
    crates: number;
    origin: Vector3;
    tour?: Docked['plan']['tour'];
  },
): Docked['plan'] {
  const inside = site.marker('fx_entree');
  const door = site.marker('fx_sortie');
  return {
    rank: at.rank.toArray(),
    rankFront: at.rankFront.toArray(),
    length: at.long / metreOf(site),
    box: { min: site.building.min.toArray(), max: site.building.max.toArray() },
    socle: { min: site.box.min.toArray(), max: site.box.max.toArray() },
    quay: { stop: at.stop.toArray(), front: at.front.setY(0).normalize().toArray() },
    perron:
      siteId.startsWith('building-warehouse') && inside !== null && door !== null
        ? {
            crates: site.crates.map(({ name, at }) => ({ name, at: at.toArray() })),
            inside: inside.toArray(),
            door: door.toArray(),
            top: door.y,
          }
        : null,
    crates: Array<number>(Math.min(at.crates, MAX_CRATES)).fill(0),
    toBoard: (point) =>
      site
        .toBoard(new Vector3(...point))
        .sub(at.origin)
        .toArray(),
    ...(at.tour && { tour: at.tour }),
  };
}

export class MapEngine {
  private readonly scene = new Scene();
  private readonly camera: PerspectiveCamera;
  /**
   * **What renders, as opposed to what is driven.** The controls, the distance and every
   * threshold read `camera`; the eye stands on its axis, backed off to frame the same looked-at
   * plane through the prototype's telephoto (`EYE_FOV`), and the perspective flattens around it.
   */
  private readonly eye = new PerspectiveCamera(EYE_FOV, 1, 0.5, 3000);
  private readonly renderer: WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly frame: WorldFrame;
  private readonly lamp: Lamp;
  private readonly night: NightSky;
  private readonly rivers: RiverLayer;
  /** Whether the cities' names are written (`setCityNames`, #716). */
  private cityNames = true;
  /** Whether my tours' loops are inked (`setTourInk`, #723), and the last ones `showTours` got. */
  private tourInkShown = true;
  private tourLoops: ReadonlyArray<TourLoop> = [];
  /** The troops the player has in hand, whose loop stays inked layer off (#725). */
  private tourSelected: ReadonlyArray<string> = [];
  private tourRuns: ReadonlyArray<ReadonlyArray<LonLat>> = [];
  /** The atlas's cities where the board holds them, for their names (`nameSpots`). */
  private readonly cities: ReadonlyArray<City & { readonly at: Vector3 }>;
  /** The atlas's seas, each point where the board holds it (`nameSpots`). */
  private readonly seas: ReadonlyArray<{
    readonly name: string;
    readonly rank: number;
    readonly spots: ReadonlyArray<{ readonly at: Vector3; readonly radius: number }>;
  }>;
  private readonly halos: Halos;
  /** The night the pieces were last warmed by. */
  private warmed = 0;
  /** A figurine or a maquette landed since the programs were last compiled ahead (`warmPrograms`). */
  private programsStale = true;
  /** The warm under way (`warmPrograms`): a later one stops it. */
  private warms = 0;
  /** The screen's edge cast on the board (`fullDayInView`). */
  private readonly sight = new Ray();
  private readonly onGround = new Vector3();
  private readonly theatreFrame: TheatreFrame;
  private readonly veil: CarryVeil;
  private readonly forcedInstant = forcedInstant(location.search);
  private dayCycle: DayCycle = DEFAULT_DAY_CYCLE;
  private readonly sea: SeaLayer | null;
  private readonly arcs: ArcLayer;
  private readonly standing: StandingLayer;
  private readonly maquettes: MaquetteLayer;
  /** My sites at work, alive at rest (#273): an ambience that borrows their copies. */
  private readonly loops: SiteLoopLayer;
  private readonly beams: LookoutBeams;
  private readonly masts: StrategicMasts;
  /** **Les cratères de mes combats** (#642), posés à chaque vue. */
  private readonly traces: BattleTraces;
  /** **The hawsers of the hulls at a port** (#500). */
  private readonly moorings: Moorings;
  /** The pieces' articulated copies, for the length of a sequence (ADR 0036). */
  private readonly sequences = new SequenceLayer((box, px) => this.seenBig(box, px));
  /** The combats played at their point (#272), on a budget of their own. */
  private readonly combats = new CombatLayer();
  /** The maquettes I razed, falling where they stood (#326). */
  private readonly razes = new RazeLayer();
  /** The razed maquettes still falling, whose place is held (`MaquetteLayer.hold`). */
  private readonly falling = new Set<string>();
  /** **The maquettes as served**, and those a capture took from me, held as they stood while
   *  their flag comes down (#279), by their building. */
  private servedMaquettes: ReadonlyArray<StandingMaquette> = [];
  private readonly lowering = new Map<string, StandingMaquette>();
  /** The hour each held site is let go: a second taking of the same site moves it. */
  private readonly lettingGo = new Map<string, ReturnType<typeof setTimeout>>();
  /** Gone (`dispose`): a timer that falls after reads nothing of it. */
  private disposed = false;
  /** The piles as last served: a garrison handed back to the ground is drawn at the foot of the
   *  building at its point, standing or falling (`besideSites`). */
  private piles: ReadonlyArray<StandingPile> = [];
  /** « Terrain tenu » of a combat the map may play: the report stamp says it when it does. */
  private readonly groundWords = new HeldBursts((burst) => this.inkBurst(burst));
  /** **The straight line of my battery's shot** (#325), held while the map may play its scene:
   *  the scene draws it as an arc, a combat settled without one draws it straight. */
  private readonly shots = new HeldBursts((burst) => this.traceShot(burst));
  /** Barracks whose recruits wait for their pile to stand before they walk out (#268). */
  private sorties: Array<{ readonly cue: SortieCue; readonly since: number }> = [];
  /** What waits on its site, its pile or its pawn to come out, land, dock or leave (#269, #270). */
  private siteWays: Array<{ readonly cue: SiteWayCue; readonly since: number }> = [];
  /** The hulls that moved up to the mole when the one there put to sea, waiting to be hauled. */
  private hauls: Array<{ readonly promotion: Promotion; readonly since: number }> = [];
  /** The departures played, the runways held and the lights on: what the hulls putting to sea
   *  together and the planes of a queue wait for (#487, #478). */
  private airfields = new Runways();
  /** **Une Blitz** : ni piste ni môle n'y jouent, rien n'y est amarré (Mondiale seule). */
  private blitz = false;
  /** Columns waiting for their pile to stand before they deploy (#362). */
  private deployments: Array<{
    readonly cue: Extract<Cue, { kind: 'deploiement' }>;
    readonly since: number;
  }> = [];
  /** **Trucks loaded, waiting** for their pile to stand, or their site's quay to be free (#271). */
  private loadings: Array<{
    readonly cue: Extract<Cue, { kind: 'chargement' }>;
    readonly since: number;
  }> = [];
  /** **Trucks on a tour come to load** (#278), waiting for their pawn, or their quay. */
  private touring: Array<{
    readonly cue: Extract<Cue, { kind: 'tournee' }>;
    readonly since: number;
  }> = [];
  /** **My columns leaving what they took** (#279), waiting for their squad to stand. */
  private takings: Array<{
    readonly cue: Extract<Cue, { kind: 'prise' }>;
    readonly since: number;
  }> = [];
  /** The tours whose pawn this layer holds at its socle's foot (`ArcLayer.hold`). */
  private readonly heldTours = new Set<string>();
  /** What each truck at a quay plays, from when: a second load joins it (`loadOf`). */
  private readonly docked = new Map<string, Docked>();
  /** Piles owed their ring of ink once their file has held, at reduced motion (#362). */
  private inkDue: Array<{ readonly at: number; readonly run: () => void }> = [];
  /** **Men boarding a truck** (#277), waiting for the truck to stand, then for their own figures
   *  (`boards`, once drawn). */
  private boardings: Array<{
    readonly cue: Extract<Cue, { kind: 'montee' }>;
    readonly since: number;
    boards?: ReadonlyArray<string>;
  }> = [];
  /** **Men boarding a hull at its quay** (#479, #504): one boarding per hull, waiting for the hull
   *  and its men to stand, then played up its gangway, the tag fed as each is through the door. */
  private readonly hullBoardings: HullBoardings;
  /** The planks of the gangways the men go up. */
  private readonly gangplanks = new Gangplanks();
  /** The cables and hooks of the masts that lift a cargo's vehicles (#505). */
  private readonly hoists = new Hoists();
  private readonly barges = new Barges();
  /** The masts of each cargo file, once it has landed. */
  private readonly booms = new Map<string, ReadonlyArray<Boom>>();
  private readonly boomsAsked = new Set<string>();
  /** The canots of each cargo file and its stern, once it has landed (#509). */
  private readonly boats = new Map<string, ReturnType<typeof boatsOfScene>>();
  private readonly boatsAsked = new Set<string>();
  /** The flight deck of each carrier file, once it has landed (`null`: it has none to read). */
  private readonly decks = new Map<string, Deck | null>();
  private readonly decksAsked = new Set<string>();
  /** The men drawn for a hull's boarding (`${pileId}/+${troopId}`), until it ends. */
  private readonly hullDrawn = new WeakMap<object, ReadonlyArray<string>>();
  /** **The planks of the planes taking men aboard** (#502), drawn while their sequence plays. */
  private planks: Array<{
    readonly mesh: PlankMesh;
    readonly plank: (t: number) => Plank | null;
    readonly since: number;
    readonly ms: number;
    readonly lift: number;
  }> = [];
  /** Told which riders a hull's tag may now show (`watchBoarded`). */
  private onBoarded: ((carrierId: string, riders: ReadonlyArray<string>) => void) | undefined;
  /** **Men coming down from a truck** (#277), waiting for their pile to stand. */
  private landings: Array<{
    readonly cue: Extract<Cue, { kind: 'descente' }>;
    readonly since: number;
  }> = [];
  /** **Men coming down from a cargo before a beach** (#509), waiting for their pile to stand. */
  private debarkations: Array<{
    readonly cue: Extract<Cue, { kind: 'debarquement' }>;
    readonly since: number;
  }> = [];
  /** **Cargos coming off at a quay** (#512): what lies out while their sequences play, the plank
   *  and the cables, until none plays (`clearUnloaded`). */
  private unloading: Array<{
    readonly hull: string;
    readonly ids: ReadonlyArray<string>;
    readonly since: number;
    readonly through: ReadonlyArray<number>;
  }> = [];
  /** **Squads disbanded**, waiting for their crown to stand (#277, U). */
  private dispersions: Array<{
    readonly cue: Extract<Cue, { kind: 'dispersion' }>;
    readonly since: number;
  }> = [];
  /** What each barracks' doors play, from when: a later sortie joins it (`passDoors`). */
  private readonly doors = new Map<string, { since: number; passing: DoorsPassing }>();
  /** The recruits on their way, whose pin follows the path when they are pinned (#268). */
  private walks: Array<{
    /** The walker, `${pileId}/${group}`. */
    readonly id: string;
    readonly pileId: string;
    readonly alone: boolean;
    readonly walk: Sequence<never>;
    readonly since: number;
  }> = [];
  private readonly eyeFrustum = new Frustum();
  private readonly eyeMatrix = new Matrix4();
  private readonly camps: CampLayer;
  private readonly pins: PinLayer;
  private readonly contactRings: ContactRings;
  /** What the contacts' cartouches hold on the screen: no name of the decor goes there. */
  private namesReserved: ReadonlyArray<Rect> = [];
  private pinShapes = new Map<string, PinShape>();
  /** Where the piece in hand is over the board: its pin follows it far away (#234). */
  private heldGround: Vector3 | null = null;
  private readonly ink: InkLayer;
  private readonly parachutes: ParachuteLayer;
  /** A largage played at true size, a plane over its target (#508). */
  private readonly airdrops: Airdrops;
  private readonly reach: ReachRing;
  /** My outposts' reaches and liaisons (#375). */
  private readonly zones: OutpostZones;
  private zoneLabelsSaid = '[]';
  /** The km of the rings under the hand moved on screen: the board writes them (`WorldMap`). */
  onZoneLabels?: ((labels: ReadonlyArray<ZoneLabelOnScreen>) => void) | undefined;
  /** The road the piece in hand would take (POC « Manipuler les pions »). */
  private readonly aimRibbon = new AimRibbon();
  private readonly tourInk: TourInk;
  private aimRoute: Vector3[] | null = null;
  /** **La visée du téléphone** (#586) : sous un doigt la main ne porte rien, et la route se garde
   *  d'elle-même, à l'encre de son verdict, tant que le plateau la dit. */
  private aimKept: Exclude<DropVerdict, 'none'> | null = null;
  private verdict: DropVerdict = 'none';
  /** What the carried piece is over, and the ring the drop gives it (POC, `ringStyle`). */
  private carryOver: CarryTarget | { readonly kind: 'ground' } | null = null;
  private dropRing: RingState | null = null;
  /** The pile under a free pointer, ringed in ink. */
  private hoveredPile: string | null = null;
  /** My transports that could take the piece in hand, ringed while it is held. */
  private available: ReadonlyArray<string> = [];
  /** The piles taken together (#130), ringed as the one in hand is. */
  private selected: ReadonlyArray<string> = [];
  /** The lasso's pencil stroke, over the board while it is drawn. */
  private lassoPath: SVGPathElement | null = null;
  private aimedPile: string | null = null;
  private lastFrame = performance.now();
  private readonly meter = new FrameMeter(performance.now());
  private readonly searchArea: SearchAreaLayer;
  private readonly labels: LabelLayer;
  private readonly regions: RegionLayer;
  private readonly drawings: TerrainDrawings;
  private readonly basins: DepositBasins;
  private readonly sweepWave: SweepWave;
  /** The sweep under way (#249), `null` when none: what it names, from when, and in what motion. */
  private sweeping: {
    readonly targets: ReadonlyArray<SweepTarget>;
    readonly startedAt: number;
    readonly still: boolean;
  } | null = null;
  private sweepSaid = 'null';
  /** The sweep's names moved on screen: the board draws them (`WorldMap`). */
  onSweep?: ((tags: ReadonlyArray<SweepTag> | null) => void) | undefined;
  private readonly countries: CountryMesh[];
  /** Land, ink, coast and wash, drawn at the far level of the atlas until the near one lands
   *  and the eye comes close enough to tell them apart (`levelAt`, ADR 0034); the region lines
   *  follow. */
  private readonly sheet: CountrySheet;
  private readonly farLevel: SheetLevel;
  private nearLevel: SheetLevel | null = null;
  private detail: Detail = 'far';
  /** The sea plane, kept apart from the decor: it takes the pieces' shadows. */
  private readonly surface: Mesh;
  /** The sheet as a ray meets it, sea and land alike: the land lies 0.004 u above the sea, a
   *  hair at any tilt, and one plane answers where 250 country sheets cost milliseconds. */
  private readonly sheetPlane = new Plane(new Vector3(0, 1, 0), -SEA_LEVEL);
  private readonly countryOf = new Map<string, CountryMesh>();
  private readonly ray = new Raycaster();
  private readonly pointer = new Vector2(-2, -2);
  private readonly aim = new Vector2();
  private readonly pointerScreen = { x: 0, y: 0 };
  private hovered: CountryMesh | null = null;
  private selection: string | null = null;
  private animation = 0;
  private gesture: Gesture | null = null;
  /** The orbit a carry switched off, given back on release. */
  private orbitHeld = false;
  /** When the last carry ended: the label's click that follows it at once is not a click. */
  private carriedAt = -Infinity;
  private mapping: MouseMapping = CLASSIC_MAPPING;
  private spaceHeld = false;
  private aiming = false;
  /** The building held over the board, `null` when nothing is held. */
  private placing: HeldPlacing | null = null;
  /** Under a finger the aim stands above it (#239): where the finger itself is, for the thread. */
  private placingFinger: ScreenPoint | null = null;
  private threadSaid = 'null';
  /** The thread changed on screen: the board draws it (`WorldMap`). */
  onPlacingThread?: ((thread: PlacingThread | null) => void) | undefined;
  private readonly ghost: PlacingGhost;
  private placingRefused = false;
  /**
   * The routing grid, `grid.json` loaded with the atlas (`loadGame`): the raster the server
   * routes and refuses on (`convex/routes.ts`). Here from the constructor on, so the land never
   * reads as sea while it downloads.
   */
  private readonly routeGrid: RouteGrid;
  private screenWidth = 1;
  private screenHeight = 1;
  private restTimer: ReturnType<typeof setTimeout> | null = null;
  private journey: Journey | null = null;
  /** Where `openOn` held the camera back from: what `descend` brings it down to (#750). */
  private opening: { readonly arrival: Vector3; readonly distance: number } | null = null;
  private readonly drawnListeners = new Set<() => void>();
  private readonly stillPointer = new StillPointer();
  private replay: Replay | null = null;
  /** The pawns a replay hid: unlike piles and blocks, nothing shows them again each frame. */
  private readonly replayHidden = new Set<Object3D>();
  private playerNation: string | null = null;
  private readonly restListeners = new Set<() => void>();
  /** Heard before the others: what they read was laid out there (the contacts' cartouches). */
  private readonly firstRestListeners = new Set<() => void>();
  /**
   * Picking costs three passes — countries, arcs, then point-in-polygon over the regions —
   * and its result only changes when the pointer or the camera moves. Arcs advance every
   * frame, but along geometry that was baked once: a still pointer over a still camera hits
   * the same thread. So the sweep is done on demand rather than sixty times a second.
   */
  private hoverDirty = true;
  /** Un écran qu'on touche : la carte y dessine moins de pixels et fait couler ses fils moins vite. */
  private readonly touch = matchMedia('(pointer: coarse)').matches;
  /** Ce qui décide si l'image de ce tour de boucle est due — voir `frame-demand.ts`. */
  private readonly demand = new FrameDemand(performance.now(), this.touch ? FLOW_TOUCH_MS : 0);
  private readonly ambience = new Ambience(parseFx(location.search));

  /**
   * The country under the pointer, by `adm0_a3`. It is a second announcement rather than a
   * field of `onRegionHover`, because the two do not switch on at the same distance: the
   * region layer only exists close in, the country is there at every zoom, and the board's
   * card has to keep answering when there is no region to name yet.
   */
  onCountryHover: (adm0: string | null) => void = () => {};
  onRegionHover: (region: HoveredRegion | null) => void = () => {};
  /**
   * **Ce que la caméra dit de l'échelle** (#721) : les kilomètres que couvre un pixel d'écran au
   * point visé, à chaque image entière. Le lecteur compare : la carte ne demande rien de plus, et
   * aucune image de plus n'est due pour qu'il lise.
   */
  onScale: (kmPerPixel: number) => void = () => {};
  onArcHover: (id: string | null) => void = () => {};
  onSelect: (name: string | null) => void = () => {};
  /**
   * A clean left click while a building is held: the point the ghost holds. It replaces the
   * selection rather than doubling it: a click that both places an arsenal and re-frames the
   * country would answer two questions where the player asked one.
   */
  onPlacePoint: (spot: PlacingSpot) => void = () => {};
  /** The acting button, pressed while a building is held, puts it back (#162). */
  onPlacingDismiss: () => void = () => {};
  /** The ghost moved onto another point — what the board reads its refusal off, before the click. */
  onPlacingAim: (spot: PlacingSpot | null) => void = () => {};
  onAct: (click: MapActClick) => void = () => {};
  /**
   * The first orientation drag. It is the instant the player discovers that dragging the
   * mouse does not pan the map: it is there, and nowhere else, that we can tell them.
   */
  onOrientationStarted: () => void = () => {};
  /** Called every frame: the interface writes transforms there, never a React render. */
  onLabels: (projections: ReadonlyArray<LabelProjection>) => void = () => {};
  /**
   * The same projections, for the edge indicator layer. Two calls rather than a
   * subscription: they are two distinct DOM layers, each reading only its fields.
   */
  onEdges: (projections: ReadonlyArray<LabelProjection>) => void = () => {};
  /** **Where the contacts' circles stand** (#441), every whole frame, for their numbers and
   *  cartouches; `null` where none is drawn (a replay). */
  onContacts: (spots: ReadonlyArray<ContactSpot> | null) => void = () => {};
  private hoveredCountry: string | null = null;
  private hoveredRegion: string | null = null;
  /**
   * **A finger has no hover** (C4 of the mobile survey): it lands, lifts, and no `pointerleave`
   * ever takes back what it lit. While it is the last pointer on the board, the hover is still
   * aimed — the placement ghost and a tap's reading need it — but nothing of it is announced or
   * lit.
   */
  private fingerOnBoard = false;
  /** A finger has no hover: the region is read once, at the tap that selects, and kept until the
   *  next tap or the selection leaves. */
  private regionTapped = false;
  private hoveredArc: string | null = null;
  /** The piece in hand, `null` when nothing is held (ADR 0026 §6). */
  private held: PieceHold | null = null;
  /** The cursor the piece under the mouse asks for: a hand on what lifts, a finger on what opens. */
  private hoveredPiece: string | null = null;
  /** The label of the piece under the mouse (`onPieceHover`). */
  private hoveredLabel: string | null = null;
  private readonly rest = new PointerRest();
  private readonly lastPointer = { clientX: 0, clientY: 0 };
  /** The label under a held piece's pointer, `null` over the bare board. */
  private restLabel: string | null = null;

  /**
   * **A clean press took one of my pieces** — a group by its figurines, the whole pile by a
   * counter. Tested before the countries on the press that reads, the left one or a finger,
   * piece in hand or not: a click on the lifted piece is how it is put back. Nothing else is
   * done with that press. Unset, the press reads the board as it always did.
   */
  onPieceClick?: ((hit: PieceClick) => void) | undefined;
  /**
   * **The piece under the mouse, by its label's id** — a figurine, a maquette, a block, a pawn
   * covers far more of the screen than its label does, and is what the player points at. `null`
   * off every piece. A finger has no hover, a press in course or a building held none either.
   */
  onPieceHover?: ((labelId: string | null) => void) | undefined;
  /** **A combat has shown itself on the map** (#272): its scene ended, or it did not play. Its
   *  dispatch waits for this. */
  onCombatSettled?: ((id: string) => void) | undefined;
  /** **The maquettes the player has just confirmed to raze**, by id (#326): the one the next view
   *  loses falls where it stood. Another device, an opponent's survey, never has it. */
  razing: ReadonlySet<string> = new Set();
  /** **The pins of the outposts the player just dismantled** (#340): the next view that loses one
   *  lets it tip. */
  dismantling: ReadonlySet<string> = new Set();
  /** **A combat's account begins on the map** (#327): its outcome is stamped over it. */
  onCombatReport?: ((view: ReplayView) => void) | undefined;
  /** **A hull going down changes its seats tag** (#514): whole, struck through, or taken down (`null`). */
  onCombatSeats?: ((view: ReplayView, tag: 'whole' | 'struck' | null) => void) | undefined;
  /** **The first hand on the board, or the camera leaving** (#327): the stamps lift — all but
   *  those `stays` says a journey ends by. */
  onReportsLift?: ((stays?: (point: LonLat) => boolean) => void) | undefined;
  /** **Une main sur la carte** — un appui, la molette, une touche (#439) : le rejeu d'absence
   *  s'arrête. Le geste n'est pas avalé, il fait ce qu'il fait. */
  onHandOnBoard?: (() => boolean) | undefined;
  /** **A press that begins on a report stamp** (#327) is not a press on the board: a tap on it
   *  selects nothing. */
  pressedOnStamp?: (() => boolean) | undefined;
  /** **A whole frame is drawn** (#327): the report stamps follow the map to where it now is. */
  onReportsFrame?: (() => void) | undefined;
  /** **A cluster opened** (#234) — hovered, or touched — where its sheet hangs; `null` closes it. */
  onClusterOpen?:
    | ((
        cluster: {
          readonly ids: ReadonlyArray<string>;
          readonly clientX: number;
          readonly clientY: number;
        } | null,
      ) => void)
    | undefined;
  /** The cluster whose sheet is open, by its pieces: hovering it again opens nothing new. */
  private openedCluster: string | null = null;
  /** A clean press on a piece the canvas drew: its label answers it as if it had been pressed
   *  itself, and says whether it did — `false` lets the board read the press. */
  onPiecePress?: ((press: PiecePress) => boolean) | undefined;
  /** **A drag takes a piece** (15/10): the host lifts it and says whether it is now in hand. */
  onPieceCarry?:
    ((from: CarryTarget, clientX: number, clientY: number, single: boolean) => boolean) | undefined;
  /** **The long press on a squad**: `start` at the press, `done` once it takes one troop, `end`
   *  when the press is over — the ring under the pointer fills meanwhile. */
  onDetach?:
    ((phase: 'start' | 'done' | 'end', clientX: number, clientY: number) => void) | undefined;
  /** **The right button, pressed while a piece is carried**, takes the gesture back; a clean
   *  press of the acting button puts a held piece back too (#229). */
  onCarryCancel?: (() => void) | undefined;
  /** The drag is over, its drop told first: let go, put back or cancelled. */
  onCarryEnd?: (() => void) | undefined;
  /** The carried piece let go on a piece or a label; on the ground it is `onAct`'s. */
  onPieceDrop?: ((on: CarryTarget, clientX: number, clientY: number) => void) | undefined;
  /** What the carried piece is over, at every move — the sign of what a drop would do: a piece, a
   *  label, the bare ground, or `null` once the carry is over. */
  onCarryOver?:
    | ((
        over: CarryTarget | { readonly kind: 'ground' } | null,
        clientX: number,
        clientY: number,
      ) => void)
    | undefined;
  /** **The lasso** (#130): its stroke at every move, and `done` at release. Unset, Maj + drag
   *  is the plain drag it always was. */
  onLasso?: ((stroke: ReadonlyArray<readonly [number, number]>, done: boolean) => void) | undefined;
  /** **A finger held still on the bare board** (#130): the selection starts, taps then add. */
  onSelectHold?: (() => void) | undefined;
  /** A piece in hand, the mouse still `REST_MS` over the board: once per stop. */
  onRest?: (at: PointerStop) => void;
  /** It moved again after `onRest`, or left the board. */
  onRestless?: () => void;

  constructor(
    private readonly container: HTMLElement,
    atlas: Atlas,
    ground: Foundation,
  ) {
    this.routeGrid = ground.grid;
    this.frame = new WorldFrame(PROJECTION);
    this.tourInk = new TourInk(this.frame);

    this.scene.background = new Color(PALETTE.desk);
    this.scene.fog = new Fog(PALETTE.desk, FOG_NEAR * EYE_BACKOFF, FOG_FAR * EYE_BACKOFF);

    this.camera = new PerspectiveCamera(CAMERA_FOV, 1, 0.5, 3000);
    this.camera.position.set(30, 250, 300);

    // The stencil serves the coastal wash, whose ribbons overlap: without it, three opens
    // the context without a stencil buffer since r163 and the material would plead in vain.
    this.renderer = new WebGLRenderer({ antialias: true, stencil: true });
    this.renderer.setPixelRatio(
      Math.min(devicePixelRatio, this.touch ? TOUCH_PIXEL_RATIO : DESK_PIXEL_RATIO),
    );
    TRAME_SCALE.value = this.renderer.getPixelRatio();
    // La lumière du prototype (`carte-refonte`, #195) : couleurs franches sous une lampe forte.
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = LAMP_EXPOSURE;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    // Redrawn on whole frames only (`FrameDemand`): an ambient step moves no piece.
    this.renderer.shadowMap.autoUpdate = false;
    // Off by default in three: a site under the crane is cut where its work has reached, by a
    // plane on its own materials (`maquettes.ts`).
    this.renderer.localClippingEnabled = true;
    // Each program's first use read back its log, a wait on the driver's compiler (~100 ms at the
    // first close-up on a phone, #199): the checks stay in development, where shaders change.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    /** **L'aplomb est permis** (retour d'Abdul, 15/09) : les 0,3 rad d'avant — dix-sept degrés —
     *  interdisaient de regarder la carte perpendiculairement, ce qu'un joueur fait pour lire une
     *  frontière ou viser une région. Les planches sont prévues pour l'angle : elles se couchent
     *  sur le plateau en pivotant sur leur pied (`billboard.ts`). Le reste de zéro reste au
     *  plateau et non à la sphère — à polaire nulle, l'azimut d'`OrbitControls` n'a plus de sens
     *  et la carte tourne sur elle-même au moindre tremblement de la main. */
    this.controls.minPolarAngle = 0.05;
    // Le plafond suit la distance, recalé à chaque tour de boucle (`steepestTiltAt`).
    this.controls.minDistance = CLOSEST_DISTANCE;
    this.controls.maxDistance = DEFAULT_MAX_DISTANCE;
    this.controls.screenSpacePanning = false;
    // **Le doigt ne lit pas le réglage de la souris** (décision mobile-1c) : un doigt déplace,
    // deux pincent et orientent. Le toucher net, lui, est au moteur — il agit, comme le bouton
    // qui agit (`cleanPressAt`).
    this.controls.touches = { ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_ROTATE };
    // The button that acts belongs to the compass rose and drives nothing here. Which one it
    // is is the player's setting; the space alias doubles the pan whatever the mapping, since
    // many trackpads have no third button and that path must stay open.
    this.applyMapping();

    this.lamp = new Lamp(this.scene, this.touch ? TOUCH_SHADOW_MAP : SHADOW_MAP);

    this.sea = this.ambience.enabled('sea') ? new SeaLayer() : null;
    const board = buildBoard(
      PROJECTION,
      this.frame,
      ground.sea,
      this.renderer.capabilities.getMaxAnisotropy(),
      this.sea,
    );
    if (this.sea) this.ambience.add(this.sea);
    this.sea?.shore(this.frame, ground);
    this.surface = board.surface;
    this.night = new NightSky(
      this.scene,
      this.frame,
      this.sea,
      board.surface.geometry,
      atlas.cities().map(({ lonLat }) => lonLat),
    );
    this.halos = new Halos();
    this.scene.add(this.halos.object);
    this.theatreFrame = new TheatreFrame(this.scene, board.surface.geometry);
    this.veil = new CarryVeil(this.scene, board.surface.geometry);
    this.surface.receiveShadow = true;
    this.scene.add(board.surface);
    for (const object of board.decor) this.scene.add(object);

    this.farLevel = levelOf(ground.far);
    this.sheet = buildCountries(this.farLevel, this.night.uniforms);
    const { meshes, borders, coast, wash } = this.sheet;
    this.countries = meshes;
    this.scene.add(wash);
    for (const mesh of meshes) {
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
    this.scene.add(borders);
    this.rivers = new RiverLayer(this.frame, riverData(atlas.rivers(), this.frame));
    this.cities = atlas
      .cities()
      .map((city) => ({ ...city, at: this.frame.projectLonLat(city.lonLat) }));
    this.seas = atlas.seas().map(({ name, rank, spots }) => ({
      name,
      rank,
      spots: spots.map(({ lonLat, radius }) => ({ at: this.frame.projectLonLat(lonLat), radius })),
    }));
    this.scene.add(this.rivers.group);
    this.scene.add(coast);

    for (const mesh of meshes) this.countryOf.set(mesh.userData.adm0, mesh);

    if (this.ambience.enabled('sea')) {
      this.ambience.add(
        new RibbonLayer(this.scene, this.eye, this.renderer, this.frame, {
          ...CURRENT_RIBBONS,
          // An ambience is no rule: the grid alone, not the atlas's 40 µs at sea (#224).
          afloat: (lonLat) => groundAt(this.routeGrid, lonLat) !== 'land',
        }),
      );
    }
    if (this.ambience.enabled('wind')) {
      this.ambience.add(
        new RibbonLayer(this.scene, this.eye, this.renderer, this.frame, WIND_RIBBONS),
      );
    }
    this.ink = new InkLayer(this.frame, this.ambience.enabled('ink'));
    this.arcs = new ArcLayer(
      this.frame,
      this.ink,
      (medium, which, at, hint) => this.endOf(medium, which, at, hint),
      (at, span, far) => this.quayOf(at, span, far),
      (which, at, far) => this.runwayEndOf(which, at, far),
    );
    this.reach = new ReachRing(this.frame);
    this.zones = new OutpostZones(this.frame, this.night.uniforms);
    this.searchArea = new SearchAreaLayer(this.frame);
    this.ghost = new PlacingGhost(this.frame, this.touch);
    this.standing = new StandingLayer(
      this.frame,
      () => this.landed(),
      (id, pile, quay) => this.maquettes.garrisonAt(id, pile, quay),
      (lonLat) => this.seawardOf(lonLat),
    );
    this.ambience.add(this.standing.smoke);
    this.arcs.stopShort = (end) => this.standing.edgeAt(end);
    this.scene.add(this.arcs.group);
    this.scene.add(this.standing.group);
    this.scene.add(this.combats.group);
    this.scene.add(this.razes.group);
    this.razes.onEnded = (id) => {
      this.falling.delete(id);
      this.maquettes.release(id);
      this.standing.display(this.besideSites(this.piles));
      this.standing.rebuild();
      this.pins.rebuild();
      this.invalidate();
    };
    this.combats.phone = this.touch;
    this.combats.onSettled = (id) => this.settleCombat(id);
    this.combats.onShown = (id) => {
      this.groundWords.shown(id);
      this.shots.shown(id);
    };
    this.combats.onReport = (view) => this.onCombatReport?.(view);
    this.combats.onSeatsTag = (view, tag) => this.onCombatSeats?.(view, tag);
    this.combats.host = this.standing;
    this.maquettes = new MaquetteLayer(
      this.frame,
      (regionId) => this.regions.anchorOf(regionId),
      () => {
        this.landed();
        // A maquette that lands off its point, on its ring, takes its pin there.
        this.pins.rebuild();
        // A port that lands moors the threads that leave it (#433), and ranks its hulls along its
        // front (#436).
        this.relayThreads();
        this.standing.display(this.besideSites(this.piles));
      },
      (at, words) =>
        this.inkBurst({
          kind: 'built',
          at: this.frame.lonLatAt(at.x + this.frame.centerX, at.z + this.frame.centerY),
          words,
        }),
      (x, z) => this.landAt(this.frame.lonLatAt(x + this.frame.centerX, z + this.frame.centerY)),
      (x, z) => this.seaFrontOf(x, z),
    );
    this.scene.add(this.maquettes.group);
    this.ambience.add(this.maquettes.smoke);
    this.loops = new SiteLoopLayer(
      this.maquettes,
      this.sequences,
      (box, px) => this.seenBig(box, px),
      () => this.eye.position,
      this.touch ? MAX_LIVING.touch : MAX_LIVING.desk,
    );
    this.ambience.add(this.loops);
    this.ambience.add(
      new FlagWindLayer(
        () => this.maquettes.flying(),
        (box, px) => this.seenBig(box, px),
      ),
    );
    this.beams = new LookoutBeams(
      this.frame,
      () => this.boardNow(),
      (box, px) => this.seenBig(box, px),
      () => this.eye.position,
      this.touch ? MAX_BEAMS.touch : MAX_BEAMS.desk,
      undefined,
      ({ site }) => (site === undefined ? null : this.maquettes.beamSourceOf(site)),
    );
    this.scene.add(this.beams.object);
    this.traces = new BattleTraces(this.frame, this.night.uniforms, () => this.invalidate());
    this.scene.add(this.traces.object);
    this.ambience.add(this.beams);
    this.masts = new StrategicMasts(this.frame, (box, px) => this.seenBig(box, px), this.touch);
    this.scene.add(this.masts.object);
    this.ambience.add(this.masts);
    this.moorings = new Moorings({
      hulls: () => this.standing.mooredHulls(),
      frameOf: (id) => {
        const site = this.maquettes.siteOf(id);
        return site === null
          ? null
          : { toBoard: site.toBoard, toModel: site.toModel, metre: metreOf(site) };
      },
    });
    this.scene.add(this.moorings.group);
    this.scene.add(this.gangplanks.group);
    this.scene.add(this.hoists.group);
    this.scene.add(this.barges.group);
    this.hullBoardings = new HullBoardings({
      feed: (carrierId, riders) => {
        this.onBoarded?.(carrierId, riders);
        this.invalidate();
      },
      start: (cue, now) =>
        cue.ground === 'beach'
          ? this.startBeachBoarding(cue, now)
          : this.startHullBoarding(cue, now),
      unplayed: (cue) => {
        for (const id of this.hullDrawn.get(cue) ?? []) this.standing.unboard(id);
        this.standing.arrive(cue.hull.slice(0, cue.hull.lastIndexOf('/')), []);
      },
    });
    this.camps = new CampLayer(this.frame);
    this.scene.add(this.camps.group);
    this.pins = new PinLayer(
      this.frame,
      (regionId) => this.regions.anchorOf(regionId),
      this.touch,
      () => this.invalidate(),
      (pin) => this.pieceSpanOf(pin.id, pin.shape),
      (id) => this.maquettes.drawnAt(id),
    );
    this.scene.add(this.pins.group);
    this.contactRings = new ContactRings(this.frame);
    this.scene.add(this.contactRings.group);
    this.scene.add(this.ink.group);
    this.parachutes = new ParachuteLayer(this.frame);
    this.scene.add(this.parachutes.group);
    this.airdrops = new Airdrops(() => this.invalidate());
    this.scene.add(this.airdrops.group);
    this.scene.add(this.reach.object);
    this.scene.add(this.zones.object);
    this.scene.add(this.aimRibbon.group);
    this.scene.add(this.tourInk.group);
    this.ambience.add(this.tourInk);
    this.standing.elsewhere = (id) => this.camps.positionOf(id);
    this.scene.add(this.searchArea.object);
    this.scene.add(this.ghost.object);

    this.regions = new RegionLayer(this.frame, this.touch, this.night.uniforms, atlas);
    this.ambience.add(this.regions.contours);
    this.labels = new LabelLayer(
      this.frame,
      (regionId) => this.regions.anchorOf(regionId),
      () => (this.regions.isActive ? this.regions.fade : 0),
      (id) =>
        this.standing.isDressed(id) || this.camps.isDressed(id) || this.maquettes.isDressed(id),
      (id) => this.maquettes.drawnAt(id),
      (id) => this.pieceSpanOf(id),
      (id) => this.masts.headOf(id),
    );

    this.drawings = new TerrainDrawings(
      this.frame,
      this.renderer.capabilities.getMaxAnisotropy(),
      this.touch,
      this.night.uniforms,
    );
    this.scene.add(this.drawings.object);
    this.basins = new DepositBasins(this.frame, this.night.uniforms);
    this.scene.add(this.basins.object);
    this.sweepWave = new SweepWave(this.frame, this.night.uniforms);
    this.scene.add(this.sweepWave.mesh);
    this.scene.add(this.regions.lines);
    this.scene.add(this.regions.held);
    this.scene.add(this.regions.wash);
    this.scene.add(this.regions.contours.group);
    this.scene.add(this.regions.hoverOutline);

    // The thread is aimed at on screen the way it is drawn there: the threshold adds to the
    // ribbon's drawn half-width (`Ribbon.raycast`). Without it, a ribbon at its 2 px floor would
    // only hover to the pixel.
    this.ray.params.Line2 = { threshold: ARC_HOVER_THRESHOLD };

    this.wireInputs();
    this.resize();
    this.loop();
  }

  /** The airfields the threads were last laid against (`runwaysKey`). */
  private runways = '';
  /** **The way a thread moored off its site goes on**, by its end's point (`runwayEndOf`,
   *  `quayOf`): `endOf` reads it there, where no runway nor shore is. */
  private readonly mooredEnds = new Map<string, readonly [number, number]>();

  /**
   * **La carte ne rend plus que si on le lui demande** (`frame-demand.ts`). Toute méthode
   * publique qui change ce qu'on voit commence par cet appel — `frame-demand.test.ts` le vérifie
   * sur la source —, et un composant qui pose ses propres nœuds sur la carte (étiquettes,
   * indicateurs de bord) l'appelle dans un effet dont les dépendances sont tout ce qui fait naître
   * ou change un nœud : ses nœuds naissent cachés et c'est la prochaine image qui les place.
   * Chaque appel coûte `SETTLE_MS` d'images.
   */
  invalidate(): void {
    this.demand.stir(performance.now());
  }

  /**
   * Whether the board is in full day all along the screen's edge — so all over the screen, its
   * night being lowest on its edge: only close in, where the screen holds far less than the
   * night's half of the globe. Not when the horizon is in sight.
   */
  private fullDayInView(sun: LonLat): boolean {
    const points: LonLat[] = [];
    for (const [x, y] of SCREEN_EDGE) {
      this.sight.origin.setFromMatrixPosition(this.eye.matrixWorld);
      this.sight.direction.set(x, y, 0.5).unproject(this.eye).sub(this.sight.origin).normalize();
      if (this.sight.intersectPlane(BOARD_PLANE, this.onGround) === null) return false;
      points.push(
        this.frame.lonLatAt(
          this.onGround.x + this.frame.centerX,
          this.onGround.z + this.frame.centerY,
        ),
      );
    }
    return fullDayOver(sun, points);
  }

  /** A figurine or a maquette landed in the scene: drawn at the next frame, compiled ahead at rest. */
  private landed(): void {
    this.invalidate();
    this.programsStale = true;
  }

  /**
   * **Les programmes se compilent au repos, pas au premier rapproché** (#199). De loin la lampe ne
   * porte pas d'ombre et les pièces ne se dessinent pas : le premier zoom compilait d'un coup une
   * quarantaine de programmes — pièces, et tout ce qui reçoit l'ombre —, une demi-seconde figée
   * au banc du téléphone. Au battement qui suit l'arrivée d'une pièce, de loin comme de près,
   * chaque couche du plateau se compile à son tour, lampe portante, sans rien dessiner ; restent
   * les programmes de la carte d'ombres. De près aussi : la distance d'ouverture porte déjà
   * l'ombre, et ce que le cadre n'y montre pas se compilait au premier zoom.
   */
  private warmPrograms(): void {
    this.programsStale = false;
    // A piece landing meanwhile starts the warm over: the warm before it has nothing left to do.
    const warm = ++this.warms;
    const roots = [...this.scene.children];
    const next = (): void => {
      // Disposed meanwhile: the scene was cleared, and the context is gone with it.
      if (this.disposed || warm !== this.warms) return;
      const light = this.lamp.light;
      const cast = light.castShadow;
      light.castShadow = true;
      // A slice of roots per task, not one: the figurines come last of three hundred layers, and
      // one root a task, a task between two frames, reached them half a minute later or never,
      // the warm starting over at each piece that landed.
      const until = performance.now() + WARM_SLICE_MS;
      while (roots.length > 0 && performance.now() < until) {
        const root = roots.shift()!;
        // A layer taken out meanwhile (a pile gone, a cue over) is skipped, not compiled.
        // `compile` and not `compileAsync`: the latter polls each material until its program is
        // ready, and throws from a timer when a pile is taken away meanwhile.
        if (root.parent === this.scene) this.renderer.compile(root, this.eye, this.scene);
      }
      light.castShadow = cast;
      if (roots.length > 0) setTimeout(next, 0);
    };
    next();
  }

  /** **Couverte par une feuille, la carte ne dessine plus** (#189) : au téléphone, sous le
   *  journal ou une fiche, elle rendait encore 45 images par seconde que personne ne voyait. */
  cover(covered: boolean): void {
    this.invalidate();
    this.demand.cover(covered);
  }

  inkBurst(burst: InkBurst): void {
    this.invalidate();
    if (burst.kind === 'held' && burst.combatId !== undefined) return this.groundWords.hold(burst);
    if (burst.from !== undefined) this.shots.hold(burst);
    if (burst.kind === 'airdropped') this.dropAt(burst);
    this.ink.burst(burst, performance.now());
  }

  /**
   * **A largage is played where the view learns it** (#508, `airdropPlan`): the copy of the plane
   * that was a pawn flies its pass over the target and the crate falls at true size to the piece
   * that takes it; the plane that flies home waits out of sight until the copy has flown on (see
   * `playDrop`). Far, or with no pawn kept (the absence tour), the packet falls in pixels as it
   * always did. On an outpost the crate melts where it lies: its site has no mark for a Magasin.
   */
  private dropAt(burst: InkBurst): void {
    const now = performance.now();
    const delivered = burst.delivered ?? true;
    const flown = this.arcs.takeFlown(burst.at);
    const target = this.frame.projectLonLat(burst.at, COUNTRY_THICKNESS);
    const plan = airdropPlan({
      delivered,
      motion: this.sequences.motion,
      flown: flown !== null,
      whole: !this.veiled(target) && this.seenWhole(target, troopSpan('airTransport')),
    });
    void playDrop({
      plan: flown === null && plan === 'plane' ? 'nothing' : plan,
      delivered,
      squad: burst.squad === true,
      pixels: () => this.parachutes.release(burst.at, now),
      taker: () => takerOffset(this.standing.placedGroups(), target, pieceScale.size),
      play: (to) =>
        this.airdrops.play({
          piece: flown!.piece,
          at: target,
          heading: flown!.heading,
          delivered,
          to,
        }),
      holdBack: (until) => this.arcs.holdBack(burst.at, until),
      now: () => performance.now(),
    });
  }

  /** The stamps of `kind`, or all of them, taken up in a quarter of a second: a replay that is
   *  left takes its own, a gesture ends the absence tour's (#439). */
  liftStamps(kind?: InkBurst['kind']): void {
    this.invalidate();
    this.ink.lift(kind, performance.now());
  }

  /**
   * **La caméra, lue** (#439) : sans lieu, où elle est ; avec, celle qui les cadre de la même
   * orientation — à `distance` quand elle est dite, sinon juste assez loin pour les contenir.
   */
  cameraPose(places: ReadonlyArray<LonLat> = [], distance?: number): CameraPose {
    const orientation = this.camera.position.clone().sub(this.controls.target);
    // In flight, where it is going: the opening framing may still be on its way.
    if (places.length === 0 && this.journey !== null)
      return {
        target: this.journey.arrival.toArray(),
        distance: this.journey.arrivalDistance,
        orientation: this.journey.orientation.toArray(),
      };
    if (places.length === 0)
      return {
        target: this.controls.target.toArray(),
        distance: orientation.length(),
        orientation: orientation.normalize().toArray(),
      };
    const points = places.map((place) => this.frame.projectLonLat(place));
    const center = points
      .reduce((sum, point) => sum.add(point), new Vector3())
      .divideScalar(points.length);
    const radius = Math.max(...points.map((point) => point.distanceTo(center)));
    const framing = framingDistanceOf(
      radius * TOUR_FRAME_MARGIN,
      this.camera.fov,
      this.camera.aspect,
    );
    return {
      target: center.toArray(),
      distance: Math.min(
        this.controls.maxDistance,
        Math.max(this.controls.minDistance, distance ?? framing),
      ),
      orientation: orientation.normalize().toArray(),
    };
  }

  /** **Le temps qu'il reste au voyage de la caméra**, 0 à l'arrêt : le rejeu d'absence laisse
   *  atterrir le cadrage d'ouverture (#439). */
  settlesIn(): number {
    const journey = this.journey;
    if (journey === null) return 0;
    return Math.max(0, journey.startMs + (journey.durationMs ?? JOURNEY_MS) - performance.now());
  }

  /** **La caméra, rendue** (#439) : un voyage de `durationMs`, coupé net hors des actives ; `lift`
   *  monte le sujet au-dessus d'une feuille basse, comme `journeyTo`. */
  poseCamera(pose: CameraPose, durationMs: number, lift = 0): void {
    this.invalidate();
    const orientation = new Vector3(...pose.orientation);
    const arrival = new Vector3(...pose.target).add(
      this.groundShift(0, -lift, pose.distance, orientation),
    );
    this.travel(arrival, orientation, pose.distance, durationMs);
  }

  /**
   * **Le recul de la victoire** (#442) : la caméra prend du champ jusqu'à tenir les Sept, en
   * `durationMs` — coupé net hors des actives. Le voyage tient la boucle jusqu'à son arrivée.
   * Au téléphone, debout, des Sept dispersés passent le plafond ordinaire de l'orbite : il se lève
   * jusqu'à eux, et le reste — la saison est close, la carte n'a plus qu'à se regarder.
   */
  pullBack(places: ReadonlyArray<LonLat>, durationMs: number, lift = 0): void {
    this.invalidate();
    this.controls.maxDistance = Infinity;
    const pose = this.cameraPose(places);
    this.controls.maxDistance = Math.max(DEFAULT_MAX_DISTANCE, pose.distance);
    this.poseCamera(pose, durationMs, lift);
  }

  /** **Le trait de la victoire** (#442) : une ligne d'encre d'un point tenu au suivant, dans
   *  l'ordre de leur prise, refermée sur le premier — la plume du cercle d'un point. */
  traceThrough(places: ReadonlyArray<LonLat>, ink: string, penMs: number, holdMs: number): void {
    this.invalidate();
    const loop = [...places, ...places.slice(0, 1)];
    const stroke = loop.slice(1).flatMap((to, leg) => {
      const from = loop[leg]!;
      return Array.from({ length: 24 }, (_, i) =>
        this.frame.projectLonLat(
          [from[0] + ((to[0] - from[0]) * i) / 24, from[1] + ((to[1] - from[1]) * i) / 24],
          COUNTRY_THICKNESS + 0.04,
        ),
      );
    });
    this.ink.traceReach(stroke, performance.now(), { ink, penMs, holdMs });
  }

  /** **Le coup de ma batterie** (B20) : un trait d'encre droit d'elle au tampon, tenu puis levé
   *  comme le cercle d'un point — la même plume. */
  private traceShot({ from, at: to }: InkBurst): void {
    if (from === undefined) return;
    this.invalidate();
    const shot = Array.from({ length: 25 }, (_, i) =>
      this.frame.projectLonLat(
        [from[0] + ((to[0] - from[0]) * i) / 24, from[1] + ((to[1] - from[1]) * i) / 24],
        COUNTRY_THICKNESS + 0.04,
      ),
    );
    this.ink.traceReach(shot, performance.now());
  }

  /** A site of mine just cut off: its stamp beside the maquette, where its region anchors it. */
  inkCut(regionId: string, words: StampWords): void {
    this.invalidate();
    const at = this.regions.anchorOf(regionId);
    if (at === null) return;
    this.ink.burst(
      {
        kind: 'cut',
        at: this.frame.lonLatAt(at.x + this.frame.centerX, at.z + this.frame.centerY),
        words,
      },
      performance.now(),
    );
  }

  /** A point of mine now holds this far: its reach is inked once around it. */
  inkReach(at: LonLat, km: number): void {
    this.invalidate();
    this.ink.traceReach(this.circleVertices(at, km), performance.now());
  }

  /** **The area a dismantled point coloured goes** (#340): its circle is erased, turning. */
  eraseReach(at: LonLat, km: number): void {
    this.invalidate();
    this.ink.eraseReach(this.circleVertices(at, km), performance.now());
  }

  private circleVertices(at: LonLat, km: number): Vector3[] {
    const ring = circleAround(this.frame, at, km).positions;
    return Array.from(
      { length: ring.length / 3 },
      (_, i) => new Vector3(ring[3 * i], ring[3 * i + 1], ring[3 * i + 2]),
    );
  }

  displayArcs(
    arcs: ReadonlyArray<ArcView>,
    troops: ReadonlyArray<TroopView>,
    /** What each movement of mine shows on land, by its id (#276): the route lays it out. */
    columns: ReadonlyMap<string, PilePieces>,
  ): void {
    this.invalidate();
    this.arcs.troops = troops;
    this.arcs.columns = columns;
    this.arcs.display(arcs);
    // New pick targets under an unmoved pointer: the hover must be recomputed even though
    // nothing on screen moved.
    this.hoverDirty = true;
  }

  /** My piles standing at a point, dressed in figurines up close (ADR 0026 §5). */
  displayStanding(piles: ReadonlyArray<StandingPile>): void {
    this.invalidate();
    this.piles = piles;
    this.standing.display(this.besideSites(piles));
  }

  /** **A garrison stands at the foot of the maquette at its point** (#341): that of a razed site
   *  stays where it stood while the site falls (#326), then at the foot of its neighbour's. */
  private besideSites(piles: ReadonlyArray<StandingPile>): ReadonlyArray<StandingPile> {
    const falling = [...this.falling].flatMap((id) => {
      const at = this.maquettes.heldAt(id);
      return at === null ? [] : [{ id, at }];
    });
    return besideSites(piles, [...falling, ...this.maquettes.buildingPoints()]);
  }

  /** My buildings, my surveys of the enemy's and the neutral objectives, in maquettes up close
   *  (ADR 0026 §1). */
  displayMaquettes(served: ReadonlyArray<StandingMaquette>): void {
    // Before the flags: they keep this view as the one served.
    const geared = this.gearedUnderTheEyes(served);
    const hoisted = this.takenUnderTheEyes(served);
    // A site a capture took from me stands as it stood, its flag coming down, then is gone or
    // surveyed again (#279).
    const maquettes = [
      ...served.filter(
        ({ buildingId }) => buildingId === undefined || !this.lowering.has(buildingId),
      ),
      ...this.lowering.values(),
    ];
    // A razed maquette is copied as it is drawn before its lot is rebuilt without it, and its
    // place held while it falls: its neighbours on a ring stay where they stand.
    const now = performance.now();
    let fell = false;
    for (const id of razedOf(this.razing, maquettes)) {
      const drawn = this.maquettes.drawnOf(id);
      if (drawn === null || !this.razes.play(id, drawn, now)) continue;
      this.maquettes.hold(id);
      this.falling.add(id);
      fell = true;
    }
    if (fell) {
      this.invalidate();
      this.standing.display(this.besideSites(this.piles));
    }
    // The view is re-served at every step of any column: a frame only when something changed.
    if (!this.maquettes.display(maquettes)) return;
    this.invalidate();
    for (const id of hoisted)
      this.maquettes.runFlag(id, {
        from: 0,
        to: 1,
        start: Date.now() + BARE_MS,
        ms: HOIST_MS,
      });
    for (const { id, from, to } of geared)
      this.maquettes.runGear(id, { from, to, start: Date.now(), ms: GEAR_MS });
    // A pile posted at the point of a maquette that comes or goes stands at its foot, or not.
    this.standing.display(this.besideSites(this.piles));
    // A ring may have carried a maquette elsewhere: its pin follows.
    this.pins.rebuild();
    this.relayThreads();
  }

  /**
   * **An outpost took or left its trade's gear under my eyes** (#468, `gearCues`): played up close,
   * in the field and at full motion alone, as a flag is — else it stands as served. Read before
   * the view is displayed, while the maquette is drawn as it stood.
   */
  private gearedUnderTheEyes(served: ReadonlyArray<StandingMaquette>) {
    return gearCues(this.servedMaquettes, served, (id) => {
      const box = this.maquettes.boxOf(id);
      return this.sequences.motion === 'full' && box !== null && this.seenBig(box, TAKING_PX);
    });
  }

  /**
   * **A site changed hands under my eyes** (#279, `flagCues`): the ids whose flag runs up once
   * displayed; a site taken from me is held in `lowering`, its flag running down, and displayed
   * as served after. Played up close, in the field and at full motion alone — else the end pose.
   */
  private takenUnderTheEyes(served: ReadonlyArray<StandingMaquette>): ReadonlyArray<string> {
    const before = this.servedMaquettes;
    const { hoisted, lowered } = flagCues(before, served);
    this.servedMaquettes = served;
    // Where it stood before this view: the site I took was a survey of mine until now.
    const seenBefore = (buildingId: string | undefined) => {
      const was = before.find((maquette) => maquette.buildingId === buildingId);
      const box = was === undefined ? null : this.maquettes.boxOf(was.id);
      return this.sequences.motion === 'full' && box !== null && this.seenBig(box, TAKING_PX);
    };
    for (const { capture: _staple, ...held } of lowered) {
      const { buildingId } = held;
      if (buildingId === undefined || !seenBefore(buildingId)) continue;
      this.lowering.set(buildingId, held);
      this.maquettes.runFlag(held.id, { from: 1, to: 0, start: Date.now(), ms: LOWER_MS });
      clearTimeout(this.lettingGo.get(buildingId));
      this.lettingGo.set(
        buildingId,
        setTimeout(() => {
          if (this.disposed) return;
          this.lettingGo.delete(buildingId);
          this.lowering.delete(buildingId);
          this.displayMaquettes(this.servedMaquettes);
          // The decor's names return with the next frame, whether or not the view changed.
          this.invalidate();
        }, LOWER_MS),
      );
    }
    return hoisted.filter((id) =>
      seenBefore(served.find((maquette) => maquette.id === id)?.buildingId),
    );
  }

  /**
   * **Where a hull of `span` leaves or reaches my port at `at`** (#433): its quay as the port is
   * drawn, and a hull's step off it to seaward, as its garrison stands there (`formationOf`, up
   * close) — the hull sails from where it stood.
   */
  private quayOf(at: Vector3, span: number, far?: Vector3): { at: Vector3; scale: number } | null {
    const quay = this.maquettes.quayAt(at.x, at.z, span);
    if (quay === null) return null;
    // Off its mole, the hull docks and puts to sea by its own storyboard (#270).
    const offshore = this.offshoreOf(at, far);
    if (offshore !== null) return { at: offshore.setY(at.y), scale: quay.scale };
    // Along the port's front, as its garrison's formation steps it (#436).
    const [sx, sz] = quay.front;
    const off = (GROUP_SPACING * pieceScale.size * span * quay.scale) / LAID_OUT_FOR;
    return { at: quay.at.clone().add(new Vector3(sx * off, 0, sz * off)), scale: quay.scale };
  }

  /** **The offshore of the port at `at`** (#270), `null` for none, or a way too short to moor
   *  there (`far`, its other end). Its way there is kept for `endOf`. */
  private offshoreOf(at: Vector3, far?: Vector3): Vector3 | null {
    const port = this.maquettes.kitSiteAt('port', at.x, at.z);
    const site = port === null ? null : this.maquettes.siteOf(port);
    if (site === null) return null;
    const offshore = site.toBoard(new Vector3(OFFSHORE.x, 0, OFFSHORE.z));
    if (!moors(at, offshore, far ?? null, this.blitz)) return null;
    const way = site.toBoard(new Vector3(OFFSHORE.x, 0, OFFSHORE.z + 100)).sub(offshore);
    this.mooredEnds.set(endKey(offshore), [way.x, way.z]);
    return offshore;
  }

  /**
   * **Where a plane of mine leaves or reaches the airfield at `at`** (#269): the end of its thread
   * (`FIL`) or of its approach (`APPROACH`), on the runway's axis beyond its free end, at the
   * height its take-off climbs to; `null` for none there, or a flight too short for it (`far`, its
   * other end). Its way there is kept for `endOf`.
   */
  private runwayEndOf(which: 'start' | 'end', at: Vector3, far: Vector3): Vector3 | null {
    const id = this.maquettes.kitSiteAt('airfield', at.x, at.z);
    const site = id === null ? null : this.maquettes.siteOf(id);
    const axis = this.maquettes.runwayAt(at.x, at.z);
    if (site === null || axis === null) return null;
    // No runway drawn (#493): nothing to moor to.
    if (site.runway === 0) return null;
    const { x, y, z } = (which === 'start' ? filOf : approachOf)(site.runway);
    const end = site.toBoard(new Vector3(x, y, z));
    if (!moors(at, end, far, this.blitz)) return null;
    this.mooredEnds.set(endKey(end), which === 'start' ? axis : [-axis[0], -axis[1]]);
    return end;
  }

  /** The threads are laid again once the airfields and ports they leave are placed otherwise. */
  private relayThreads(): void {
    const runways = this.maquettes.runwaysKey();
    if (runways === this.runways) return;
    this.runways = runways;
    this.arcs.rebuild();
  }

  /**
   * **Lifts a piece, or puts it back with `null`** (ADR 0026 §6). The original washes out where
   * it stands; a copy of the held groups follows the ground under the mouse, and the
   * cursor closes — the cursor alone when the pile is not dressed. Pointer stops are
   * told through `onRest` from the first move on; the clean left press then puts down
   * (`onAct`) rather than reads.
   */
  holdPiece(held: PieceHold | null, sent = false): void {
    this.invalidate();
    this.held = held;
    this.standing.hold(held, sent);
    // Put back mid-drag (Échap, the right button): letting go afterwards orders nothing.
    const gesture = this.gesture;
    if (held === null && gesture?.carrying === true) {
      gesture.carrying = false;
      gesture.carry = null;
      gesture.pastThreshold = true;
      this.tellCarryOver(null, gesture.x, gesture.y);
      this.onCarryEnd?.();
    }
    this.veil.show(held?.forbidden ?? null, performance.now());
    if (this.veil.needsGround) this.veil.ground(this.routeGrid, this.frame);
    // Another piece, or none: the route told for the last stop is not this one's.
    if (this.rest.stop()) this.onRestless?.();
    if (held === null) this.carryOver = null;
    this.refreshRings();
    this.hoverDirty = true;
    this.refreshCursor();
  }

  /** **The ring under the carried piece reads the drop**: an order, a refusal, or nothing. */
  markDrop(verdict: DropVerdict, ring: RingState | null = null): void {
    this.invalidate();
    this.verdict = verdict;
    this.dropRing = ring;
    this.standing.markDrop(verdict);
    this.refreshRings();
  }

  /** **My transports that could take the piece in hand**: their rings pulse while it is held. */
  setAvailable(pileIds: ReadonlyArray<string>): void {
    this.invalidate();
    this.available = pileIds;
    this.refreshRings();
  }

  /** **The piles taken together** (#130): each wears the ring of a piece in hand. */
  setSelected(pileIds: ReadonlyArray<string>): void {
    this.invalidate();
    this.selected = pileIds;
    this.refreshRings();
  }

  private tellCarryOver(
    over: CarryTarget | { readonly kind: 'ground' } | null,
    clientX: number,
    clientY: number,
  ): void {
    this.carryOver = over;
    this.onCarryOver?.(over, clientX, clientY);
  }

  /** **Every pile's ring, from what the hand is doing** (POC, `ringStyle`): hovered, in hand,
   *  aimed at, or a seat that could take it. */
  private refreshRings(): void {
    const rings = new Map<string, RingState>();
    const held = this.held;
    if (held === null) {
      this.camps.mark(null, null);
      if (this.hoveredPile !== null) rings.set(this.hoveredPile, 'hover');
      for (const id of this.selected) rings.set(id, 'selected');
      this.standing.setRings(rings);
      return;
    }
    for (const id of this.available) rings.set(id, 'avail');
    for (const id of this.selected) rings.set(id, 'selected');
    rings.set(held.pileId, 'selected');
    const over = this.carryOver;
    const target =
      over === null || over.kind === 'ground'
        ? null
        : over.kind === 'canvas'
          ? over.pick.pileId
          : this.standing.pileOfLabel(over.labelId);
    const ringed = target !== null && target !== held.pileId && this.dropRing !== null;
    if (ringed) rings.set(target, this.dropRing as RingState);
    // An enemy camp under the hand wears its own ring (POC, `enemy`).
    const camp =
      over !== null && over.kind === 'label' && this.camps.isDressed(over.labelId)
        ? over.labelId
        : null;
    this.camps.mark(camp, camp === null ? null : this.dropRing);
    // The target answers with a click of wood as the hand comes over it (POC, `snap`).
    const aimed = ringed ? target : camp !== null && this.dropRing !== null ? camp : null;
    if (aimed !== null && aimed !== this.aimedPile) playTableSound('snap');
    this.aimedPile = aimed;
    this.standing.setRings(rings, aimed);
  }

  /** **The server's road for the drop under the resting pointer**, `null` while it moves: the
   *  hand draws a straight line from home until then (`AimRibbon`). */
  setAimRoute(
    points: ReadonlyArray<LonLat> | null,
    kept: Exclude<DropVerdict, 'none'> | null = null,
  ): void {
    this.invalidate();
    this.aimRoute = points === null ? null : points.map((point) => this.frame.projectLonLat(point));
    this.aimKept = kept;
  }

  /** **Les boucles de mes tournées**, à l'encre (ADR 0028) : posées une fois, leurs tirets
   *  défilent par l'ambiance (`TourInk.frame`). */
  showTours(loops: ReadonlyArray<TourLoop>, runs: ReadonlyArray<ReadonlyArray<LonLat>> = []): void {
    this.invalidate();
    this.tourLoops = loops;
    this.tourRuns = runs;
    this.tourInk.show(inkedLoops(loops, this.tourInkShown, this.tourSelected), runs);
  }

  /**
   * **Le tracé des tournées** (#723) : éteint, les boucles posées disparaissent, le pion roule ;
   * celle qu'on trace reste dessinée, et les routes courues avant un cap changé aussi, comme la
   * boucle du transport qu'on a en main (`troopIds`, #725).
   */
  setTourInk(shown: boolean, troopIds: ReadonlyArray<string> = []): void {
    this.invalidate();
    this.tourInkShown = shown;
    this.tourSelected = troopIds;
    this.tourInk.show(inkedLoops(this.tourLoops, shown, troopIds), this.tourRuns);
  }

  /** **The drop is refused**: the piece shakes its head before it goes home. */
  refuseDrop(): void {
    this.invalidate();
    playTableSound('bad');
    this.standing.refuseDrop();
  }

  /** **The piece in hand is set down where the pose opened its rose**, and waits there for
   *  the order: it no longer follows the pointer on its way to the rose. */
  setDownPiece(clientX: number, clientY: number): void {
    this.invalidate();
    if (this.held === null || !this.castAt(clientX, clientY)) return;
    const ground = this.sheetPoint() ?? undefined;
    if (ground !== undefined) this.standing.setDown(ground);
  }

  /** The enemy's surveyed camps, annotated in ink up close (F2, ADR 0026 §4 révisé). */
  displayCamps(camps: ReadonlyArray<SurveyedCamp>): void {
    this.invalidate();
    this.camps.display(camps);
  }

  /** **Au loin, chaque pièce est une épingle** (#234) : celles que la vue sert, par étiquette. */
  displayPins(pins: ReadonlyArray<Pin>): void {
    this.invalidate();
    this.pinShapes = new Map(pins.map((pin) => [pin.id, pin.shape]));
    // The pin a dismantled outpost or a razed building leaves (#465) is copied as it stands
    // before the list drops it; up close it weighs nothing, and the maquette falls instead.
    const now = performance.now();
    for (const id of razedOf(this.dismantling, pins))
      this.pins.leave(id, now, this.ambience.motion);
    for (const id of razedOf(this.razing, pins)) {
      // In reduced motion it does not tip: where only its pin stood, its place is ringed in ink,
      // as a raze up close is — that one plays from `displayMaquettes`.
      const stood = this.pins.leave(id, now, this.ambience.motion);
      const whole =
        stood === null || this.maquettes.drawnOf(id) !== null ? null : this.maquettes.wholeOf(id);
      if (whole !== null) this.razes.play(id, whole, now);
    }
    this.pins.display(pins);
  }

  /**
   * **What a label's piece gives way to its pin by** (ADR 0035 §3): its socle on one (ADR 0038 §7), what is drawn here, else a
   * socle for a building (#465) and a tank on its floor for the rest (§10) — what an enemy shows says
   * nothing of what it is —; `null` for an outpost no maquette stands for here (one just dismantled):
   * its pin stands at every distance, its label up close.
   */
  private pieceSpanOf(id: string, shape = this.pinShapes.get(id)): PinnedBy | null {
    const drawn = this.maquettes.spanOf(id) ?? this.standing.spanOf(id) ?? this.arcs.spanOf(id);
    if (drawn !== null) return drawn;
    if (shape === 'outpost') return null;
    return shape === 'building' ? 'socle' : troopPinSpan(ANONYMOUS_SPAN);
  }

  /** **Les accrochages** (#441) : cerclés sur la carte, et leurs épingles étiquetées. */
  displayContacts(contacts: ReadonlyArray<Contact>): void {
    this.invalidate();
    this.contactRings.display(contacts);
    this.pins.engage(new Set(contacts.flatMap(({ pinIds }) => pinIds)));
  }

  /** **The designated piece far away** — a pile checked, a site opened: a ring at my ink on its pin. */
  selectPin(labelId: string | null): void {
    this.invalidate();
    this.pins.select(labelId, nationInk(this.playerNation));
  }

  setLabelAnchors(anchors: ReadonlyArray<NamedAnchor>): void {
    this.invalidate();
    this.labels.setAnchors(anchors);
    // The label set changed: the overlap degradation must be redone, but not before the
    // loop has laid the new positions — the camera rest serves that too.
    this.postponeRest();
  }

  setEdgeInsets(insets: EdgeInsets): void {
    this.invalidate();
    this.labels.edgeInsets = insets;
  }

  /** The near level of the atlas, after the board like the regions: drawn from the next frame
   *  close enough (`levelAt`). */
  displayNearAtlas({ atlas, sheet }: { atlas: Atlas; sheet: NearSheet }): void {
    this.invalidate();
    this.nearLevel = levelOf(sheet.sheet);
    this.rivers.add('near', sheet.rivers);
    this.regions.showAtlas(atlas, {
      far: fromGeometryData(sheet.lines.far),
      near: fromGeometryData(sheet.lines.near),
    });
    if (sheet.types !== null) this.drawings.display(sheet.types);
  }

  /**
   * **Les bassins des gisements** (#239) : la bascule des gisements les montre, en Mondiale
   * seule. `public/deposit-basins.json` n'est demandé qu'à la première fois qu'on les montre ;
   * un échec se retente à la prochaine.
   */
  setDepositBasins(shown: boolean): void {
    this.invalidate();
    this.basins.show(shown);
    this.loadBasins();
  }

  /**
   * **Les noms des villes** (#716) : éteints, `nameSpots` n'en rend aucun ; les mers et les
   * fleuves restent écrits. L'image suivante repeint la couche des noms.
   */
  setCityNames(shown: boolean): void {
    this.invalidate();
    this.cityNames = shown;
  }

  private loadBasins(): void {
    if (!this.basins.wanted || this.basinsLoading) return;
    this.basinsLoading = true;
    fetch('/deposit-basins.json')
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json();
      })
      .then((basins) => {
        this.basins.display(basins);
        this.invalidate();
      })
      .catch(() => {})
      .finally(() => (this.basinsLoading = false));
  }

  private basinsLoading = false;

  /**
   * **Where the sweep starts** (#249): the ground at the middle of the map left clear by the
   * rule and the columns — the middle its edge arrows point from. Off the sheet, where the eye
   * looks.
   */
  sweepOrigin(): LonLat {
    const { top, right, bottom, left } = this.labels.edgeInsets;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const middle = this.pointAt(
      rect.left + left + (rect.width - left - right) / 2,
      rect.top + top + (rect.height - top - bottom) / 2,
    );
    const looked = this.controls.target;
    return (
      middle ?? this.frame.lonLatAt(looked.x + this.frame.centerX, looked.z + this.frame.centerY)
    );
  }

  /**
   * **Sonder la carte** (#249) : l'onde part de `from` à l'encre de l'espèce et éveille chaque
   * bassin nommé quand son front l'atteint. Hors des animations actives, ni onde ni battement :
   * les bassins s'allument d'un coup, jusqu'à ce que le plateau efface la sonde (`null`).
   */
  sweepDeposits(
    sweep: {
      readonly from: LonLat;
      readonly species: DepositKey;
      readonly targets: ReadonlyArray<SweepTarget>;
    } | null,
  ): void {
    this.invalidate();
    const now = performance.now();
    const still = this.ambience.motion !== 'full';
    this.sweeping =
      sweep === null
        ? null
        : {
            targets: still
              ? sweep.targets.map((target) => ({ ...target, hitMs: 0 }))
              : sweep.targets,
            startedAt: now,
            still,
          };
    // A new sweep tells its names afresh, even the very ones of the last at the same place.
    this.sweepSaid = '';
    this.basins.sweep(this.sweeping?.targets ?? null, now, still);
    this.loadBasins();
    if (sweep === null || still) this.sweepWave.stop();
    else this.sweepWave.start(sweep.from, sweep.species, now);
  }

  /** The front runs, or a basin it reached still beats: the loop draws each frame. */
  private sweepMoving(now: number): boolean {
    const sweeping = this.sweeping;
    if (sweeping === null || sweeping.still) return false;
    const last = Math.max(0, ...sweeping.targets.map((target) => target.hitMs));
    return this.sweepWave.active || now - sweeping.startedAt <= last + SWEEP_GLOW_MS;
  }

  /** **The sweep's names**, told to the board at a rendered frame when they move on screen. */
  private tellSweep(now: number): void {
    const sweeping = this.sweeping;
    let tags: SweepTag[] | null = null;
    if (sweeping !== null) {
      const { top, right, bottom, left } = this.labels.edgeInsets;
      const width = this.screenWidth - left - right;
      const height = this.screenHeight - top - bottom;
      const centre = { x: width / 2, y: height / 2 };
      tags = sweeping.targets
        .filter((target) => now - sweeping.startedAt >= target.hitMs)
        .map((target) => {
          const at = this.mapPointOf(target.lonLat);
          const edge = threadPath(centre, { x: at.x - left, y: at.y - top }, width, height);
          const angle = Math.atan2(at.y - top - centre.y, at.x - left - centre.x);
          const rim = this.mapPointOf(destinationPoint(target.lonLat, BASIN_KM, 90));
          const radius = Math.max(BASIN_MIN_RADIUS_PX, Math.hypot(rim.x - at.x, rim.y - at.y));
          return edge.off
            ? { id: target.id, x: edge.to.x + left, y: edge.to.y + top, off: true, angle, radius }
            : { id: target.id, x: at.x, y: at.y, off: false, angle: 0, radius };
        });
    }
    const said = JSON.stringify(tags);
    if (said === this.sweepSaid) return;
    this.sweepSaid = said;
    this.onSweep?.(tags);
  }

  /** The regions' terrain and anchor points: the lines, the hover and the terrain wait for them. */
  displayRegions(
    types: ReadonlyMap<string, RegionType>,
    points: ReadonlyMap<string, LonLat>,
  ): void {
    this.invalidate();
    this.regions.display(types, points);
    // The anchors land after the board, so the buildings are asked for before
    // the ground that carries them: a region anchor has no position until now, and without
    // this their labels would never find their footing.
    this.labels.rebuild();
    this.maquettes.rebuild();
    this.pins.rebuild();
    // The regions land half a second after the map: without this, hovering only wakes up on
    // the next pointer move, over a layer that is already drawn.
    this.hoverDirty = true;
  }

  setPlayerNation(nation: string | null): void {
    this.invalidate();
    this.playerNation = nation;
    this.arcs.setPlayerNation(nation);
    this.standing.setNation(nation);
    this.hoverDirty = true;
  }

  accentArc(id: string | null): void {
    this.invalidate();
    this.arcs.accent(id);
  }

  /** **La route qu'une flotte reprise en mer quitte** (#449), pâle tant qu'elle est en main. */
  fadeArc(id: string | null): void {
    this.invalidate();
    this.arcs.fade(id);
  }

  /**
   * **Plays a combat's replay at its point** (surface 4.7, ADR 0026 §7): the camera travels
   * there, my figurines and the enemy's — in its nation's figurines, or blocks on an account from
   * before the fire was seen (F1) — are set down face to face, and the steps of
   * `replayAt` play out — automatically, about ten seconds, unless `setReplayAutoplay(false)`.
   * `onStep` is told each step as it begins, `compte-rendu` included, and once more with `ended`
   * when the replay has played to its end: the account card is the caller's. `below` is the share
   * of the screen the caller covers at the bottom: the scene is framed above it. Whatever stands
   * at the point is hidden meanwhile. A second call replaces the first replay but keeps the
   * camera saved by the first.
   */
  playReplay(
    view: ReplayView,
    onStep: (step: ReplayStep, ended: boolean) => void = () => {},
    below = 0,
  ): void {
    this.invalidate();
    // A combat played on the map would play twice: the replay is the one looked at.
    this.combats.clear();
    this.onReportsLift?.();
    const saved = this.replay?.saved ?? {
      target: this.controls.target.clone(),
      position: this.camera.position.clone(),
    };
    this.replay?.scene.dispose();
    const lonLat = [view.point.lon, view.point.lat] as const;
    const onLand = this.landAt(lonLat);
    // At sea, the ships fight alone: what they carried drowns in the dispatch (#324).
    const shown = onLand ? view : afloat(view);
    const center = this.frame.projectLonLat(lonLat, onLand ? COUNTRY_THICKNESS : SEA_LEVEL);
    const orientation = this.camera.position.clone().sub(this.controls.target).normalize();
    const flat = Math.hypot(orientation.x, orientation.z);
    // Seen from forty degrees above, whatever the orbit was: straight down, a fallen man is a
    // standing one.
    const tilted =
      flat < 1e-3
        ? new Vector3(0, Math.sin(REPLAY_ELEVATION), Math.cos(REPLAY_ELEVATION))
        : new Vector3(
            (orientation.x / flat) * Math.cos(REPLAY_ELEVATION),
            Math.sin(REPLAY_ELEVATION),
            (orientation.z / flat) * Math.cos(REPLAY_ELEVATION),
          );
    const yaw = Math.atan2(tilted.x, tilted.z);
    const fire = this.replayFire(view, center, yaw);
    const reach =
      replayReach(shown, fire, onLand ? 'land' : 'sea') * REPLAY_STAGE * pieceScale.size;
    // Fitted to the height left above `below`, and to the width on a portrait screen.
    const aspect = this.screenWidth / this.screenHeight;
    const distance = Math.max(
      REPLAY_MIN_DISTANCE,
      reach * 2.2 * Math.max(1 / (1 - below), 1 / Math.min(1, aspect)),
    );
    // The eye aims nearer than the scene, on the ground towards itself, so that the scene rises
    // to the middle of the height left: by `below / 2` of the screen.
    const nearer =
      (below * Math.tan((this.camera.fov * Math.PI) / 360) * distance) / Math.sin(REPLAY_ELEVATION);
    const aim = center
      .clone()
      .add(new Vector3(tilted.x, 0, tilted.z).normalize().multiplyScalar(nearer));
    const scene = new ReplayScene(
      this.playerNation,
      replayAt(shown, 0).pieces,
      onLand ? 'land' : 'sea',
      fire,
      view.faced?.nation ?? null,
      null,
      sceneSpan(shown),
    );
    scene.object.position.copy(center);
    scene.object.rotation.y = yaw;
    this.scene.add(scene.object);
    this.replay = {
      view: shown,
      scene,
      saved,
      center,
      reach,
      t: 0,
      until: REPLAY_MS,
      clock: performance.now(),
      step: null,
      ended: false,
      onStep,
    };
    this.travel(aim, tilted, distance, stepBounds('voyage').end - stepBounds('voyage').start);
  }

  /** **Un bombardement** (B20, A4) : chez le tireur, sa batterie là où elle a tiré, dans le repère
   *  de la scène ; chez la cible, rien d'où le coup parte. */
  private replayFire(view: ReplayView, center: Vector3, yaw: number): ReplayFire {
    if (view.bombardment === undefined) return null;
    const from = view.bombardment.from;
    if (from === undefined) return view.side === 'defender' ? 'unseen' : null;
    const battery = this.frame
      .projectLonLat([from.lon, from.lat], center.y)
      .sub(center)
      .applyAxisAngle(new Vector3(0, 1, 0), -yaw);
    // In the scene's own units (`REPLAY_STAGE`).
    const stage = REPLAY_STAGE * pieceScale.size;
    return { battery: batteryAt([battery.x / stage, battery.z / stage]) };
  }

  /** Off, the step under way plays to its end and the replay holds there; on, it reads on to the end. */
  setReplayAutoplay(on: boolean): void {
    this.invalidate();
    const replay = this.replay;
    if (replay === null) return;
    // Played again from the end, it starts over.
    if (on && replay.t >= REPLAY_MS) {
      replay.t = 0;
      // Told again even when the end is shown at once, as cut motion does.
      replay.ended = false;
    }
    replay.until = on ? REPLAY_MS : this.stepEndAt(replay.t);
    replay.clock = performance.now();
  }

  /** An arrow: the next or the previous step, played from its start. Paused, it holds at its end. */
  stepReplay(direction: 1 | -1): void {
    this.invalidate();
    const replay = this.replay;
    if (replay === null) return;
    const paused = replay.until < REPLAY_MS;
    replay.t = steppedFrom(replay.t, direction);
    replay.until = paused ? this.stepEndAt(replay.t) : REPLAY_MS;
    replay.clock = performance.now();
  }

  /** Leaves the replay: the scene goes, what stood at the point comes back, the camera returns where it was. */
  stopReplay(): void {
    this.invalidate();
    const replay = this.replay;
    if (replay === null) return;
    this.replay = null;
    replay.scene.dispose();
    for (const pawn of this.replayHidden) pawn.visible = true;
    this.replayHidden.clear();
    const { target, position } = replay.saved;
    const orientation = position.clone().sub(target);
    this.travel(target, orientation.clone().normalize(), orientation.length(), JOURNEY_MS * 2);
  }

  /** Camera rest has two audiences — the labels and the edge — hence the subscription. */
  subscribeRest(listener: () => void, first = false): () => void {
    const listeners = first ? this.firstRestListeners : this.restListeners;
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  /** **The sites held while their flag comes down** (#279), in its pixels: their labels are
   *  gone already, and the decor's names stand clear of them all the same. */
  heldRects(): Rect[] {
    return [...this.lowering.values()].flatMap(({ id }) => this.pieceRect(id) ?? []);
  }

  /** Every pin and label on the canvas, in its pixels: what a cartouche stands clear of. */
  markRects(): Rect[] {
    return this.pins.rects();
  }

  /** **What the contacts hold** (#441): the decor's names, painted on their own canvas at the
   *  same rest, give way to it. */
  reserveNames(boxes: ReadonlyArray<Rect>): void {
    this.namesReserved = boxes;
  }

  /**
   * Bring the orbit target onto one or several anchors. A clustered indicator frames its
   * group: the view widens just enough to contain it, and never tightens — a click that
   * zoomed in unasked would lose the thread of the map.
   *
   * `places` are lon/lat rather than anchors, for what has no marker to aim at: a troop left on
   * open ground is a place before it is a datum, and « à faire maintenant » names it that way.
   */
  journeyTo(
    ids: ReadonlyArray<string>,
    places: ReadonlyArray<LonLat> = [],
    lift = 0,
    /** Une distance demandée : la seule façon de rapprocher la caméra, pour un lieu à regarder.
     *  Elle ne fait que rapprocher — déjà plus près, on y reste. */
    distance?: number,
    /** Cadrer la pièce là où elle est dessinée, non son étiquette : un bâtiment qu'un anneau a
     *  écarté de son point se tient loin de son mât, et la feuille qui s'ouvre le couvrirait. */
    onPiece = false,
  ): void {
    this.invalidate();
    const framed = this.framedArrival(ids, places, lift, distance, onPiece);
    if (framed === null) return;
    if (this.ambience.motion !== 'full') {
      this.travel(framed.arrival, framed.orientation, framed.distance, 0);
      return;
    }
    this.journey = {
      departure: this.controls.target.clone(),
      arrival: framed.arrival,
      orientation: framed.orientation,
      departureDistance: this.camera.position.distanceTo(this.controls.target),
      arrivalDistance: framed.distance,
      startMs: performance.now(),
    };
  }

  /**
   * **Where the board opens** (#750): the camera put on these anchors and places at once, with no
   * journey — the entrance veil is still down —, `back` times farther than their framing when a
   * descent follows (`descend`), within the orbit's ceiling. It says whether a descent is left to
   * play: none when nothing was framed, or when the framing is the ceiling already. A pointer left
   * alone hovers nothing from here on (`StillPointer`).
   */
  openOn(
    ids: ReadonlyArray<string>,
    places: ReadonlyArray<LonLat> = [],
    lift = 0,
    distance?: number,
    onPiece = false,
    back = 1,
  ): boolean {
    this.invalidate();
    this.stillPointer.arm();
    const framed = this.framedArrival(ids, places, lift, distance, onPiece);
    if (framed === null) return false;
    const from = Math.min(this.controls.maxDistance, framed.distance * Math.max(1, back));
    this.journey = null;
    this.opening =
      from > framed.distance ? { arrival: framed.arrival, distance: framed.distance } : null;
    this.controls.target.copy(framed.arrival);
    this.camera.position.copy(framed.arrival).addScaledVector(framed.orientation, from);
    this.hoverDirty = true;
    this.postponeRest();
    return this.opening !== null;
  }

  /**
   * **The opening descent** (#750): from where `openOn` held the camera back down to its framing,
   * each instant closer by the same ratio (`descentDistance`). It leaves `delayMs` from now, lands
   * at the first hand on the board (`yieldJourney`), and is at its framing at once when motion is
   * not full. Longer than `SETTLE_MS`: like any journey, it asks the loop for each of its images.
   */
  descend(durationMs: number, delayMs: number, ease: (share: number) => number): void {
    this.invalidate();
    const opening = this.opening;
    this.opening = null;
    if (opening === null) return;
    const orientation = this.camera.position.clone().sub(this.controls.target).normalize();
    if (this.ambience.motion !== 'full') {
      this.travel(opening.arrival, orientation, opening.distance, 0);
      return;
    }
    this.journey = {
      departure: this.controls.target.clone(),
      arrival: opening.arrival.clone(),
      orientation,
      departureDistance: this.camera.position.distanceTo(this.controls.target),
      arrivalDistance: opening.distance,
      startMs: performance.now() + delayMs,
      durationMs,
      ease,
      descends: true,
    };
  }

  /** **The opening cut short** (« passer », #751): the camera at its framing at once, whether the
   *  descent was in flight or still to come. Any other journey goes on. */
  land(): void {
    this.invalidate();
    if (this.journey?.descends === true) this.yieldJourney();
    const opening = this.opening;
    this.opening = null;
    if (opening === null) return;
    const orientation = this.camera.position.clone().sub(this.controls.target).normalize();
    this.controls.target.copy(opening.arrival);
    this.camera.position.copy(opening.arrival).addScaledVector(orientation, opening.distance);
    this.hoverDirty = true;
    this.postponeRest();
  }

  /**
   * **Told once, when the next whole image is on the canvas** (#750): the entrance veil lifts on a
   * map that is drawn, where the page's curtain rose on a clock. No image is drawn under a sheet
   * that covers the map or in a hidden tab, and nothing is told then: the caller bounds its wait.
   */
  whenDrawn(listener: () => void): () => void {
    this.invalidate();
    this.drawnListeners.add(listener);
    return () => {
      this.drawnListeners.delete(listener);
    };
  }

  /** Where a journey to these anchors and places ends, seen from where the camera looks now:
   *  their middle, far enough to hold them all; `null` when none of them is on the board. */
  private framedArrival(
    ids: ReadonlyArray<string>,
    places: ReadonlyArray<LonLat>,
    lift: number,
    distance: number | undefined,
    onPiece: boolean,
  ): { arrival: Vector3; distance: number; orientation: Vector3 } | null {
    const points = [
      ...ids
        .map((id) => this.anchorPoint(id, onPiece))
        .filter((point): point is Vector3 => point !== undefined),
      ...places.map((place) => this.frame.projectLonLat(place)),
    ];
    if (points.length === 0) return null;

    const arrival = points
      .reduce((sum, point) => sum.add(point), new Vector3())
      .divideScalar(points.length);
    const radius = Math.max(...points.map((point) => point.distanceTo(arrival)));
    const currentDistance = this.camera.position.distanceTo(this.controls.target);
    const framing = framingDistanceOf(radius, this.camera.fov, this.camera.aspect);
    const arrivalDistance = Math.min(
      this.controls.maxDistance,
      Math.max(
        Math.min(distance ?? currentDistance, currentDistance),
        framing,
        this.controls.minDistance,
      ),
    );
    const orientation = this.camera.position.clone().sub(this.controls.target).normalize();

    /** **Le sujet monte au-dessus de ce qui le couvrirait** : une feuille basse cache le bas de
     *  la carte, et un point cadré au centre tomberait dessous. */
    arrival.add(this.groundShift(0, -lift, arrivalDistance, orientation));
    return { arrival, distance: arrivalDistance, orientation };
  }

  /** Où un ancrage se tient sur le plateau : son étiquette, ou la pièce là où elle est dessinée. */
  private anchorPoint(id: string, onPiece: boolean): Vector3 | undefined {
    const anchor = this.labels.position(id, this.arcs.headPositions);
    const drawn = onPiece ? this.maquettes.drawnAt(id) : null;
    return drawn === null || anchor === undefined ? anchor : drawn.clone().setY(anchor.y);
  }

  /** Où `journeyTo` viserait cet ancrage sur la page, `null` s'il n'est plus là ou tourne le dos. */
  screenOfAnchor(id: string, onPiece: boolean): { x: number; y: number } | null {
    const ndc = this.ndcOfAnchor(id, onPiece);
    if (ndc === null || ndc.z > 1) return null;
    const box = this.renderer.domElement.getBoundingClientRect();
    return {
      x: box.left + ((ndc.x + 1) / 2) * box.width,
      y: box.top + ((1 - ndc.y) / 2) * box.height,
    };
  }

  /** Le même point dans le cadre de la carte, sans lire la page : de quoi le suivre à chaque
   *  image (l'objet tenu, `heldRim`). Loin derrière le plan lointain il se lit encore, et dos
   *  tourné il se lit au point opposé, comme les étiquettes au bord (`LabelLayer.project`). */
  boardPointOfAnchor(id: string, onPiece: boolean): { x: number; y: number } | null {
    const ndc = this.ndcOfAnchor(id, onPiece);
    if (ndc === null) return null;
    const x = ((ndc.x + 1) / 2) * this.screenWidth;
    const y = ((1 - ndc.y) / 2) * this.screenHeight;
    return ndc.behind ? { x: this.screenWidth - x, y: this.screenHeight - y } : { x, y };
  }

  private ndcOfAnchor(
    id: string,
    onPiece: boolean,
  ): { x: number; y: number; z: number; behind: boolean } | null {
    const at = this.anchorPoint(id, onPiece);
    if (at === undefined) return null;
    const behind =
      at.clone().sub(this.eye.position).dot(this.eye.getWorldDirection(new Vector3())) < 0;
    const point = at.clone().project(this.eye);
    return { x: point.x, y: point.y, z: point.z, behind };
  }

  /** Où la caméra se tient de son point visé : un regroupement en tire la distance qui sépare
   *  les siens (`separatingDistance`). */
  cameraDistance(): number {
    return this.camera.position.distanceTo(this.controls.target);
  }

  /** La caméra ne peut plus s'approcher : ce que le zoom ne sépare pas doit se séparer autrement. */
  atZoomFloor(): boolean {
    return this.cameraDistance() <= this.controls.minDistance * ZOOM_FLOOR_SLACK;
  }

  /**
   * **Pousser la carte de quelques pixels, sans voyage** : la rose s'ouvre là où le doigt a
   * touché, et quand elle déborderait de l'écran c'est la carte qui se recale sous elle — un
   * médaillon hors cadre est une action vue mais imprenable. Positif vers la droite et le bas,
   * en pixels du plateau.
   */
  nudge(dx: number, dy: number): void {
    this.invalidate();
    if (dx === 0 && dy === 0) return;
    // A journey yields as it does to a hand: the opening descent lands first (#750).
    this.yieldJourney();
    const distance = this.camera.position.distanceTo(this.controls.target);
    const orientation = this.camera.position.clone().sub(this.controls.target).normalize();
    const shift = this.groundShift(dx, dy, distance, orientation);
    this.controls.target.add(shift);
    this.camera.position.add(shift);
    this.hoverDirty = true;
    this.postponeRest();
  }

  /**
   * Le déplacement au sol qui fait glisser ce qu'on voit de `(dx, dy)` pixels d'écran. Au centre
   * de l'image et à cette distance : la carte est inclinée, et un pixel vertical y couvre plus de
   * sol qu'un pixel horizontal — d'où le sinus de l'élévation, borné pour qu'une caméra rasante
   * ne parte pas à l'horizon.
   */
  private groundShift(dx: number, dy: number, distance: number, orientation: Vector3): Vector3 {
    const perPixel = this.unitsPerPixel(distance);
    const flat = new Vector3(-orientation.x, 0, -orientation.z);
    const along = flat.length();
    const forward = along < 1e-3 ? new Vector3(0, 0, -1) : flat.divideScalar(along);
    const right = new Vector3(-forward.z, 0, forward.x);
    const elevation = Math.max(0.35, orientation.y);
    return right
      .multiplyScalar(-dx * perPixel)
      .add(forward.multiplyScalar((dy * perPixel) / elevation));
  }

  /**
   * Frame the public uncertainty itself. Unlike an entity journey this may tighten the view:
   * the requested subject is the whole circle, not a pin whose wider map context must survive.
   */
  showSearchArea(area: SearchArea | null): void {
    this.invalidate();
    this.searchArea.show(area);
    if (area === null) {
      this.restoreDefaultZoom();
      return;
    }

    const { center, rim } = this.searchArea.framingPoints(area);
    const radius = Math.max(...rim.map((point) => point.distanceTo(center)));
    const verticalHalfFov = (this.camera.fov * Math.PI) / 360;
    const horizontalHalfFov = Math.atan(Math.tan(verticalHalfFov) * this.camera.aspect);
    const framing =
      (radius * SEARCH_AREA_MARGIN) / Math.tan(Math.min(verticalHalfFov, horizontalHalfFov));
    const currentDistance = this.camera.position.distanceTo(this.controls.target);

    const arrivalDistance = Math.max(SEARCH_AREA_MIN_DISTANCE, framing, this.controls.minDistance);
    // A circle cut by the map's seam occupies both canonical rims. The ordinary 300-unit
    // orbit ceiling cannot contain that honest projection, so it is lifted only for this
    // journey and restored once the zone is dismissed or a local zone is selected.
    this.controls.maxDistance = Math.max(DEFAULT_MAX_DISTANCE, currentDistance, arrivalDistance);
    const orientation = this.camera.position.clone().sub(this.controls.target).normalize();
    if (this.ambience.motion !== 'full') {
      this.controls.target.copy(center);
      this.camera.position.copy(center).addScaledVector(orientation, arrivalDistance);
      this.controls.maxDistance = Math.max(DEFAULT_MAX_DISTANCE, arrivalDistance);
      this.hoverDirty = true;
      this.postponeRest();
      return;
    }
    this.journey = {
      departure: this.controls.target.clone(),
      arrival: center,
      orientation,
      departureDistance: currentDistance,
      arrivalDistance,
      maxDistanceAtEnd: Math.max(DEFAULT_MAX_DISTANCE, arrivalDistance),
      startMs: performance.now(),
    };
  }

  select(adm0: string | null): void {
    this.invalidate();
    this.selection = adm0;
    if (adm0 === null && this.fingerOnBoard) this.updateRegionHover(null);
  }

  /**
   * The country under a screen point, as an `adm0_a3`, aimed on demand. The rose also opens
   * from an HTML label, which ate the canvas's `pointermove`: reading the last frame's hover
   * would give the land before entering the label, not the one it designates.
   */
  countryAtPoint(clientX: number, clientY: number): string | null {
    return this.aimAt(clientX, clientY)?.country.userData.adm0 ?? null;
  }

  /**
   * **The place under a screen point, at every scale and over water too.** The ray is given the
   * sea as well as the land, because a point aimed at the open sea is a legal destination and a
   * ray that only knew the continents would answer nothing there (ADR 0019 §1).
   */
  pointAt(clientX: number, clientY: number): LonLat | null {
    const hit = this.castAt(clientX, clientY) ? this.sheetPoint() : null;
    if (hit === null) return null;
    return this.frame.lonLatAt(hit.x + this.frame.centerX, hit.z + this.frame.centerY);
  }

  /**
   * The region under a screen point, or `null` when the layer is not on screen — the fade
   * threshold is the aiming threshold, so the player only ever aims at what he can see.
   */
  regionAtPoint(clientX: number, clientY: number): RegionIdentity | null {
    if (!this.regions.isActive) return null;
    const point = this.aimAt(clientX, clientY)?.point;
    if (point === undefined) return null;
    return this.regions.regionAt(point.x + this.frame.centerX, point.z + this.frame.centerY);
  }

  /**
   * The region under a lon/lat, by the same pick as the hover (`Atlas.regionAt`), so a pile's
   * cartouche and the hover card can never name two regions for one spot. `null` until the
   * layer has landed, and wherever no region lies.
   */
  regionAtLonLat(lonLat: LonLat): RegionIdentity | null {
    const point = this.frame.projectLonLat(lonLat);
    return this.regions.regionAt(point.x + this.frame.centerX, point.z + this.frame.centerY);
  }

  /** **The maquette under a screen point**, by its label's id: what a tile from the personal
   *  board lets go on (#205). Its mast, folded, takes no pointer, and the garrison standing at its
   *  foot does not hide it — a tile only ever acts on a building. */
  maquetteAtPoint(clientX: number, clientY: number): string | null {
    if (!this.castAt(clientX, clientY)) return null;
    return this.maquettes.under(this.ray)?.id ?? null;
  }

  private aimAt(clientX: number, clientY: number): Landing | null {
    return this.castAt(clientX, clientY) ? this.landUnderRay() : null;
  }

  /** Where the ray meets the sheet, sea or land, inside the board's outline. */
  private sheetPoint(): Vector3 | null {
    const point = this.ray.ray.intersectPlane(this.sheetPlane, new Vector3());
    if (point === null || Math.abs(point.z) > this.frame.height / 2) return null;
    const x = point.x + this.frame.centerX;
    const { westX, eastX } = this.frame.edgeAtLatitude(
      this.frame.lonLatAt(x, point.z + this.frame.centerY)[1],
    );
    return x >= westX && x <= eastX ? point : null;
  }

  /** The country under the ray: the one of the region there once the regions have landed, the
   *  far sheets themselves until then. */
  private landUnderRay(): Landing | null {
    if (!this.regions.ready) {
      const hit = this.ray.intersectObjects(this.countries, false)[0];
      return hit ? { point: hit.point, country: hit.object as CountryMesh } : null;
    }
    const point = this.sheetPoint();
    if (point === null) return null;
    const region = this.regions.regionAt(
      point.x + this.frame.centerX,
      point.z + this.frame.centerY,
    );
    const country = region === null ? undefined : this.countryOf.get(region.country);
    return country === undefined ? null : { point, country };
  }

  private castAt(clientX: number, clientY: number): boolean {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    this.aim.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.ray.setFromCamera(this.aim, this.syncEye());
    return true;
  }

  /** The camera holds still while a rose is open: one does not aim at a moving target. */
  freezeOrbit(frozen: boolean): void {
    this.invalidate();
    this.controls.enabled = !frozen;
  }

  /**
   * **Qui tient quelles régions** (ADR 0033). Le contour reste au loin quand les frontières
   * s'effacent : on lit qui tient quoi sans lire le découpage — voir `RegionLayer.showHeld`.
   */
  showHeldRegions(claims: ReadonlyArray<HeldClaim>): void {
    this.invalidate();
    this.regions.showHeld(claims);
  }

  /**
   * **The ground one detector covers, while the pointer asks for it and no longer** (fiche 03).
   * `null` puts it away — the ring is an answer to a hover, not a layer of the board.
   */
  showReach(reach: Reach | null): void {
    this.invalidate();
    this.reach.show(reach);
  }

  /** **Mes avant-postes en service et leurs liaisons tracées** (#375), redessinés à chaque vue. */
  showOutpostZones(
    points: ReadonlyArray<ZonePoint>,
    liaisons: ReadonlyArray<readonly [string, string]>,
    linesOnly = false,
    patrol?: { readonly liaisons: ReadonlyArray<readonly [string, string]>; readonly ink: string },
  ): void {
    this.invalidate();
    this.zones.show(points, liaisons, linesOnly, patrol);
  }

  /** **Les vigies qui guettent balaient le sol la nuit** (#644), calque des zones ou non. */
  showLookoutBeams(points: ReadonlyArray<BeamPoint>): void {
    this.invalidate();
    this.beams.show(points);
  }

  /** **Un mât à pavois par point stratégique** (#677), redressé à chaque vue : `id` est celui du marqueur. */
  showStrategicMasts(points: ReadonlyArray<MastPoint>): void {
    this.invalidate();
    this.masts.show(points);
  }

  /** **The flame of a taken point goes down and up** (#682), for the absence tour that replays a view already served with the new holder. */
  swapMast(at: LonLat, fromInk: string | null): void {
    this.invalidate();
    this.masts.swapAt(at, fromInk);
  }

  /** **Le champ de bataille se souvient** (#642) : les cratères de mes combats sur terre. */
  showBattleTraces(traces: ReadonlyArray<BattleTrace>): void {
    this.invalidate();
    this.traces.show(traces);
  }

  /** **La liaison tracée sous le pointeur** (#376), par les clés de ses deux points, ou `null`. */
  liaisonAt(clientX: number, clientY: number): readonly [string, string] | null {
    if (!this.castAt(clientX, clientY)) return null;
    return this.zones.liaisonUnder(this.ray);
  }

  /** Ce que la main tient sur les zones : le compas d'un point, de tous, ou rien. */
  focusOutpostZones(focus: ZoneFocus): void {
    this.invalidate();
    this.zones.focus(focus);
  }

  /** **Une liaison qui naît se trace à la plume** (#375), en mouvement actif seulement. */
  inkLiaison(from: LonLat, to: LonLat): void {
    this.invalidate();
    if (this.ambience.motion !== 'full') return;
    for (const line of this.zones.segment(from, to))
      this.ink.traceReach(
        Array.from({ length: line.length / 3 }, (_, i) => new Vector3().fromArray(line, 3 * i)),
        performance.now(),
      );
  }

  /** The km labels of the compasses, told when they move on screen, at a rendered frame only. */
  private tellZoneLabels(): void {
    const labels = this.zones
      .labels()
      .map(({ lonLat, km, kind }) => ({ at: this.mapPointOf(lonLat), km, kind }))
      .filter(
        ({ at }) =>
          at.x > LABEL_ROOM_PX &&
          at.x < this.screenWidth - LABEL_ROOM_PX &&
          at.y > 20 &&
          at.y < this.screenHeight,
      );
    const said = JSON.stringify(labels);
    if (said === this.zoneLabelsSaid) return;
    this.zoneLabelsSaid = said;
    this.onZoneLabels?.(labels);
  }

  resize(): void {
    this.invalidate();
    const { clientWidth, clientHeight } = this.container;
    if (!clientWidth || !clientHeight) return;
    this.camera.aspect = clientWidth / clientHeight;
    this.camera.updateProjectionMatrix();
    this.eye.aspect = this.camera.aspect;
    this.eye.updateProjectionMatrix();
    this.renderer.setSize(clientWidth, clientHeight);
    this.sheet.coast.material.resolution.set(clientWidth, clientHeight);
    this.rivers.resize(clientWidth, clientHeight);
    this.screenWidth = clientWidth;
    this.screenHeight = clientHeight;
    // A target's least width on screen is counted in this window's own pixels (`targetGrowth`).
    pieceScale.pxPerUnit = 1 / this.unitsPerPixel(1);
    this.arcs.resize(clientWidth, clientHeight);
    this.ink.resize(clientWidth, clientHeight);
    this.reach.resize(clientWidth, clientHeight);
    this.zones.resize(clientWidth, clientHeight);
    this.pins.resize(clientWidth, clientHeight);
    this.basins.resize(clientWidth, clientHeight);
    this.hoverDirty = true;
  }

  /**
   * The whole board is GPU memory: geometries, materials and the sea texture baked at
   * construction. Dropping the JavaScript references is not enough — WebGL keeps them until
   * `dispose()` is called on each. The layers that own shared resources free them
   * themselves and detach, then the sweep below takes what is left in the scene.
   */
  dispose(): void {
    this.disposed = true;
    setNearFloor(0);
    cancelAnimationFrame(this.animation);
    if (this.restTimer !== null) clearTimeout(this.restTimer);
    removeEventListener('pointermove', this.trackGesture);
    removeEventListener('pointerup', this.endGesture);
    removeEventListener('pointercancel', this.endGesture);
    removeEventListener('keydown', this.onKeyCaught, true);
    removeEventListener('keydown', this.onKeyDown);
    removeEventListener('keyup', this.onKeyUp);
    removeEventListener('blur', this.onFocusLost);

    this.reach.dispose();
    this.zones.dispose();
    this.aimRibbon.dispose();
    this.tourInk.dispose();
    this.searchArea.dispose();
    this.ghost.dispose();
    for (const { mesh } of this.planks) mesh.dispose();
    this.standing.dispose();
    this.loops.dispose();
    this.moorings.dispose();
    this.gangplanks.dispose();
    this.hoists.dispose();
    this.barges.dispose();
    this.sequences.dispose();
    this.combats.dispose();
    this.razes.dispose();
    this.groundWords.dispose();
    this.shots.dispose();
    this.maquettes.dispose();
    this.camps.dispose();
    this.pins.dispose();
    this.replay?.scene.dispose();
    this.arcs.dispose();
    this.ink.dispose();
    this.parachutes.dispose();
    this.airdrops.dispose();
    this.regions.dispose();
    this.drawings.dispose();
    this.basins.dispose();
    this.sweepWave.dispose();
    this.sea?.dispose();
    this.veil.dispose();
    this.halos.dispose();
    this.beams.dispose();
    this.masts.dispose();
    this.traces.dispose();
    this.scene.traverse(disposeNode);
    this.scene.clear();

    this.controls.dispose();
    this.renderer.dispose();
    // Without this, the browser keeps the context alive until it garbage-collects the
    // canvas, and a page that rebuilds the map a few times hits the context limit.
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.lassoPath?.ownerSVGElement?.remove();
  }

  private wireInputs(): void {
    const canvas = this.renderer.domElement;
    this.controls.addEventListener('change', () => {
      this.invalidate();
      // The camera moved: the sheet would hang where the cluster no longer stands.
      this.closeCluster();
      this.hoverDirty = true;
      this.postponeRest();
      // The ground slid under a still pointer: the stop it was on is not the same place.
      if (this.pointer.x !== -2) this.pointerMoved();
    });
    canvas.addEventListener('pointermove', (event) => this.pointerMove(event));
    canvas.addEventListener('pointerleave', () => {
      this.pointer.set(-2, -2);
      this.hoverDirty = true;
      if (this.rest.stop()) this.onRestless?.();
      if (this.held !== null && this.gesture?.carrying !== true) this.tellCarryOver(null, 0, 0);
    });
    canvas.addEventListener('pointerdown', (event) => {
      this.onHandOnBoard?.();
      this.yieldJourney();
      this.stillPointer.release();
      this.onReportsLift?.();
      this.fingerOnBoard = event.pointerType === 'touch';
      // A second finger makes it a pinch: the press it joins can no longer be a clean one.
      if (this.gesture !== null && this.fingerOnBoard) {
        this.gesture.pastThreshold = true;
        return;
      }
      const button = buttonAt(event.button);
      const role = this.roleOf(event.pointerType, event.button);
      this.gesture = {
        pointerId: event.pointerId,
        pointerType: event.pointerType,
        index: event.button,
        button,
        // A finger pans only once it has moved: still, it is a clean press that acts.
        panning: !this.fingerOnBoard && (role === 'pan' || (button === 'left' && this.spaceHeld)),
        traveledPx: 0,
        x: event.clientX,
        y: event.clientY,
        pastThreshold: false,
        carry: null,
        carrying: false,
        fromLabel: this.pressedOnStamp?.() === true,
        hold: null,
      };
      this.armCarry(this.gesture, event, () => this.carryFrom(event.clientX, event.clientY));
      this.armSelection(this.gesture, event);
      this.refreshCursor();
    });
    canvas.addEventListener('wheel', () => {
      this.onHandOnBoard?.();
      this.yieldJourney();
      this.onReportsLift?.();
    });
    // The browser's autoscroll arms on the middle button and plants itself over the map.
    // It is only cut here: pointer events give no purchase on it.
    canvas.addEventListener('mousedown', (event) => {
      if (buttonAt(event.button) === 'middle') event.preventDefault();
    });

    // Cut whatever the right button carries: it may orient, pan or act, and none of the three
    // wants the browser's menu planted over the board.
    canvas.addEventListener('contextmenu', (event) => {
      event.preventDefault();
    });

    // The gesture is tracked on the window, not the canvas: a drag released over a card is
    // still a drag, and leaving it running would freeze the cursor on a closed hand.
    addEventListener('pointermove', this.trackGesture);
    addEventListener('pointerup', this.endGesture);
    addEventListener('pointercancel', this.endGesture);
    addEventListener('keydown', this.onKeyCaught, true);
    addEventListener('keydown', this.onKeyDown);
    addEventListener('keyup', this.onKeyUp);
    // A window switch swallows the release: without this, space would stay held on return.
    addEventListener('blur', this.onFocusLost);
    warmTableSoundOnFirstPress();
  }

  private trackGesture = (event: PointerEvent): void => {
    const gesture = this.gesture;
    if (gesture === null || event.pointerId !== gesture.pointerId) return;
    gesture.traveledPx += Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y);
    gesture.x = event.clientX;
    gesture.y = event.clientY;
    if (gesture.lasso !== undefined) {
      this.drawLasso(gesture as Gesture & { lasso: Array<[number, number]> });
      return;
    }
    if (gesture.carrying) {
      // Chorded: a second button down during a drag comes as a move, never as a press.
      if ((event.buttons & 2) !== 0) this.onCarryCancel?.();
      else this.carryMove(event.clientX, event.clientY);
      return;
    }
    if (gesture.pastThreshold || gesture.traveledPx < CLEAN_CLICK_PX) return;
    gesture.pastThreshold = true;
    this.endDetach(gesture);
    // A finger that moves before its long press pans the board, as it always did.
    if (gesture.hold !== null) {
      clearTimeout(gesture.hold);
      gesture.hold = null;
      gesture.carry = null;
    } else if (gesture.carry !== null) this.beginCarry(gesture);
    if (gesture.carrying || gesture.fromLabel) return;
    if (this.roleOf(gesture.pointerType, gesture.index) === 'orient' && !gesture.panning)
      this.onOrientationStarted();
  };

  /**
   * **Pressed on one of my pieces, a drag carries it** (glisser-déposer, 15/10) — the left button
   * whatever the mapping, as the click that lifts, and a finger after a long press: a quick finger
   * pans the board, as it always did. The orbit holds still from the press, so a mouse drag does
   * not turn the table under the piece.
   */
  private armCarry(gesture: Gesture, event: PointerEvent, from: () => CarryTarget | null): void {
    if (this.onPieceCarry === undefined || this.placing !== null) return;
    const finger = event.pointerType === 'touch';
    if (!finger && (buttonAt(event.button) !== 'left' || this.spaceHeld)) return;
    gesture.carry = from();
    if (gesture.carry === null) return;
    if (!finger) {
      this.holdOrbit();
      const carry = gesture.carry;
      if (carry.kind === 'canvas' && carry.pick.squad === true) {
        this.onDetach?.('start', gesture.x, gesture.y);
        gesture.detach = setTimeout(() => {
          gesture.detach = null;
          if (this.gesture !== gesture || gesture.carrying || gesture.pastThreshold) return;
          gesture.single = true;
          this.onDetach?.('done', gesture.x, gesture.y);
          playTableSound('tick');
        }, DETACH_MS);
      }
      return;
    }
    gesture.hold = setTimeout(() => {
      gesture.hold = null;
      if (this.gesture === gesture) this.beginCarry(gesture);
    }, LONG_PRESS_MS);
  }

  /**
   * **Maj + drag on the bare board draws the lasso** (#130) — the drag that pans or turns it is
   * the one without Maj — and **a finger held still there starts a selection**, which its taps
   * then fill: on a piece, that same long press carries it, as it always did.
   */
  private armSelection(gesture: Gesture, event: PointerEvent): void {
    if (gesture.carry !== null || this.held !== null || this.placing !== null) return;
    if (event.pointerType === 'touch') {
      const onSelectHold = this.onSelectHold;
      if (onSelectHold === undefined) return;
      gesture.hold = setTimeout(() => {
        gesture.hold = null;
        if (this.gesture !== gesture || gesture.pastThreshold) return;
        gesture.pastThreshold = true;
        navigator.vibrate?.(12);
        onSelectHold();
      }, LONG_PRESS_MS);
      return;
    }
    if (this.onLasso === undefined || !event.shiftKey || gesture.button !== 'left') return;
    if (this.spaceHeld) return;
    gesture.lasso = [[event.clientX, event.clientY]];
    this.holdOrbit();
  }

  /** The stroke follows the hand, never closed back to its start (POC du 16/10). */
  private drawLasso(gesture: Gesture & { lasso: Array<[number, number]> }): void {
    const [lastX, lastY] = gesture.lasso.at(-1)!;
    if (Math.hypot(gesture.x - lastX, gesture.y - lastY) < 3) return;
    gesture.lasso.push([gesture.x, gesture.y]);
    if (this.lassoPath === null) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.classList.add('map-lasso');
      this.lassoPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      svg.append(this.lassoPath);
      this.container.append(svg);
    }
    const box = this.container.getBoundingClientRect();
    this.lassoPath.setAttribute(
      'd',
      `M${gesture.lasso.map(([x, y]) => `${x - box.left} ${y - box.top}`).join(' L')}`,
    );
    this.onLasso?.(gesture.lasso, false);
  }

  private endLasso(gesture: Gesture & { lasso: Array<[number, number]> }): void {
    this.lassoPath?.ownerSVGElement?.remove();
    this.lassoPath = null;
    this.onLasso?.(gesture.lasso, true);
  }

  private beginCarry(gesture: Gesture): void {
    if (gesture.carry === null) return;
    gesture.carrying =
      this.onPieceCarry?.(gesture.carry, gesture.x, gesture.y, gesture.single === true) === true;
    if (!gesture.carrying) {
      gesture.carry = null;
      this.releaseOrbit();
      return;
    }
    this.holdOrbit();
    if (gesture.pointerType === 'touch') navigator.vibrate?.(12);
    this.carryMove(gesture.x, gesture.y);
    this.refreshCursor();
  }

  /** The carried piece follows the pointer, a finger's too, and says what it is over. */
  private carryMove(clientX: number, clientY: number): void {
    this.invalidate();
    this.fingerOnBoard = false;
    this.aimPointer(clientX, clientY);
    this.lastPointer.clientX = clientX;
    this.lastPointer.clientY = clientY;
    this.hoverDirty = true;
    // The stop that tells the server's route counts from the last move, a carried one too.
    this.pointerMoved();
    this.tellCarryOver(
      this.carryTargetAt(clientX, clientY) ?? { kind: 'ground' },
      clientX,
      clientY,
    );
  }

  /** What stands under the pointer, a label first — never the carried copy, which is always there. */
  private carryTargetAt(clientX: number, clientY: number): CarryTarget | null {
    const label = document
      .elementFromPoint(clientX, clientY)
      ?.closest<HTMLElement>('[data-label-id]')?.dataset.labelId;
    if (label !== undefined) return { kind: 'label', labelId: label };
    if (!this.castAt(clientX, clientY)) return null;
    // Far away a pin is what one drops on, as on its label.
    const pin = this.pinUnder(this.aim);
    if (pin?.kind === 'pin') return { kind: 'label', labelId: pin.id };
    const pick = this.standing.pick(this.ray, { under: true });
    // An enemy camp's annotation is aimed at by its label: the rose reads it there (POC, attack).
    // A pile under the pointer wins over a mast behind it, but the carried pile's own pale home
    // is no pile to drop on: the mast takes a drop on bare ground or under it.
    const camp = nearer(
      this.camps.under(this.ray),
      pick === null || pick.pileId === this.held?.pileId ? this.masts.under(this.ray) : null,
    );
    if (
      camp !== null &&
      (pick === null || pick.pileId === this.held?.pileId || camp.distance < pick.distance)
    )
      return { kind: 'label', labelId: camp.id };
    return pick === null ? null : { kind: 'canvas', pick };
  }

  /** The long press is over, taken or not: the ring under the pointer goes. */
  private endDetach(gesture: Gesture): void {
    if (gesture.detach != null) clearTimeout(gesture.detach);
    gesture.detach = null;
    if (gesture.carry?.kind === 'canvas' && gesture.carry.pick.squad === true)
      this.onDetach?.('end', gesture.x, gesture.y);
  }

  private holdOrbit(): void {
    if (!this.controls.enabled || this.orbitHeld) return;
    this.controls.enabled = false;
    this.orbitHeld = true;
  }

  private releaseOrbit(): void {
    if (!this.orbitHeld) return;
    this.controls.enabled = true;
    this.orbitHeld = false;
  }

  /**
   * **A press on a label of mine** may become a drag that carries its pile: the engine follows it
   * from there. A press that stays a click is the label's own (`consumeCarry`).
   */
  pressOnLabel(labelId: string, event: PointerEvent): void {
    this.invalidate();
    this.onHandOnBoard?.();
    if (this.gesture !== null) return;
    const gesture: Gesture = {
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      index: event.button,
      button: buttonAt(event.button),
      panning: false,
      traveledPx: 0,
      x: event.clientX,
      y: event.clientY,
      pastThreshold: false,
      carry: null,
      carrying: false,
      fromLabel: true,
      hold: null,
    };
    this.armCarry(gesture, event, () => ({ kind: 'label', labelId }));
    if (gesture.carry !== null) this.gesture = gesture;
  }

  /** **The piece let go boards a transport** (15/10): it glides into it at the pointer, or, onto
   *  a truck its men board under the eyes (`home`, #277), it goes home and they board from there. */
  boardInto(clientX: number, clientY: number, home = false): void {
    this.invalidate();
    if (home) {
      this.standing.boardInto(null);
      return;
    }
    if (!this.castAt(clientX, clientY)) return;
    const ground = this.sheetPoint();
    if (ground !== null) this.standing.boardInto(ground);
  }

  /** **Whether the click now arriving closes a carry** — the browser sends it at once after the
   *  release, so a click later than that is a click. */
  consumeCarry(): boolean {
    return performance.now() - this.carriedAt < CARRY_CLICK_MS;
  }

  /**
   * Two clean clicks, never a drag: **the left one reads whatever role its drag carries** — that
   * invariant is what keeps the board selectable under any mapping — and the one that acts opens
   * the rose. A drag was an orientation or a pan; held space makes the left button a pan, not a
   * designation. Both fire when the player put `act` on the left button, and in that order: the
   * rose answers about what the click has just designated. A clean touch is always both. **A
   * piece in hand turns the left one into a putting down** — it acts, once — and before any of
   * it, the left press or the touch takes one of my pieces when it lands on one.
   */
  private endGesture = (event: PointerEvent): void => {
    const gesture = this.gesture;
    // Another finger of a pinch lifted: the press stays spoiled until its own finger goes.
    if (gesture !== null && event.pointerId !== gesture.pointerId) return;
    this.gesture = null;
    if (gesture?.hold != null) clearTimeout(gesture.hold);
    if (gesture !== null) this.endDetach(gesture);
    this.releaseOrbit();
    this.applyMapping();
    this.refreshCursor();
    // A tap on a card, a sheet's « fermer », lands here too (#189): it pressed nothing on the
    // board, and marking the hover dirty woke the map for a second and a half at sixty frames.
    if (gesture === null) return;
    // A press hides the piece under the pointer: released, it is there again.
    this.hoverDirty = true;
    if (gesture.lasso !== undefined) {
      this.endLasso(gesture as Gesture & { lasso: Array<[number, number]> });
      if (gesture.lasso.length > 2) return;
    }
    if (gesture.carrying) {
      this.carriedAt = performance.now();
      this.tellCarryOver(null, event.clientX, event.clientY);
      if (event.type === 'pointerup') this.dropCarried(event);
      this.onCarryEnd?.();
      return;
    }
    if (event.type !== 'pointerup' || gesture.fromLabel) return;
    const press = cleanPressAt(
      this.mapping,
      gesture.pointerType,
      gesture.index,
      this.held !== null,
    );
    // A piece in hand goes back home at any clean press that does not put it down, the button
    // that pans included, like Escape (#229).
    const release = releaseOf(gesture, press);
    if (release === 'cancel') return this.onCarryCancel?.();
    if (release === 'none') return;
    // A finger has no hover to read from: the board is aimed where it lifted, now, so the
    // ghost of a placement and the country under it answer for this point and not the last.
    if (this.fingerOnBoard) {
      this.aimPointer(event.clientX, event.clientY);
      this.hoverDirty = false;
      this.updateHover();
    }
    if (press.picks && this.approachClusterAt(event.clientX, event.clientY, gesture.pointerType))
      return;
    this.closeCluster();
    if (press.picks && this.pickAt(event, gesture.single === true)) return;
    if (this.pressPiece(event, press)) return;
    if (press.reads) this.readAt();
    if (press.acts && !press.reads && this.placing !== null) return this.onPlacingDismiss();
    if (press.acts) this.onAct(this.actClickAt(event.clientX, event.clientY));
  };

  /** **The carried piece let go** (15/10): on a piece or a label, the host says what it does
   *  there; on the ground it is put down, as a click in hand puts it down. */
  private dropCarried(event: PointerEvent): void {
    const on = this.carryTargetAt(event.clientX, event.clientY);
    if (on !== null) {
      this.onPieceDrop?.(on, event.clientX, event.clientY);
      return;
    }
    if (!this.castAt(event.clientX, event.clientY)) return;
    this.onAct(this.actClickAt(event.clientX, event.clientY));
  }

  private actClickAt(clientX: number, clientY: number): MapActClick {
    return {
      country: this.countryAtPoint(clientX, clientY),
      region: this.regionAtPoint(clientX, clientY),
      point: this.pointAt(clientX, clientY),
      clientX,
      clientY,
    };
  }

  /** A building held or a key armed wants the ground, not the piece standing on it. */
  private pickAt(event: PointerEvent, single: boolean): boolean {
    const onPieceClick = this.onPieceClick;
    if (onPieceClick === undefined || this.placing !== null) return false;
    if (!this.castAt(event.clientX, event.clientY)) return false;
    const piece = this.pieceToTake();
    if (piece === null) return false;
    onPieceClick({
      ...piece,
      clientX: event.clientX,
      clientY: event.clientY,
      ...(single ? { single } : {}),
    });
    return true;
  }

  /** **The piece the ray takes**, unless a maquette stands in front of it: a garrison at its
   *  building's foot is lifted by its figurines, the building by its maquette opens its site. */
  private pieceToTake(): PiecePick | null {
    const piece = this.standing.pick(this.ray);
    if (piece === null || piece.carried) return piece;
    // An outpost's pin is drawn over its own garrison and opens it; a pile beside it stays takable.
    if (isPinOf(this.pinUnder(this.aim), this.standing.labelOfPile(piece.pileId))) return null;
    const maquette = this.maquettes.under(this.ray);
    return maquette !== null && maquette.distance < piece.distance ? null : piece;
  }

  /** A finger lifts where it was never hovering: the piece under it is cast for, then. */
  private pressPiece(event: PointerEvent, press: CleanPress): boolean {
    if (this.onPiecePress === undefined || this.placing !== null) return false;
    if (!this.castAt(event.clientX, event.clientY)) return false;
    const labelId = this.pieceUnder(this.aim)?.id;
    if (labelId === undefined) return false;
    return this.onPiecePress({
      labelId,
      press,
      pointerType: event.pointerType,
      clientX: event.clientX,
      clientY: event.clientY,
    });
  }

  /** Where a place of the board falls on the page, for what flies to it (`shell/flights`). */
  screenOf(at: LonLat): { x: number; y: number } | null {
    const point = this.frame.projectLonLat(at, COUNTRY_THICKNESS).project(this.eye);
    if (point.z > 1) return null;
    const box = this.renderer.domElement.getBoundingClientRect();
    return {
      x: box.left + ((point.x + 1) / 2) * box.width,
      y: box.top + ((1 - point.y) / 2) * box.height,
    };
  }

  /**
   * **Les noms du décor à écrire maintenant** (#440), à l'écran : les villes et les mers (#457)
   * que la distance montre, les fleuves du niveau dessiné, et les épingles qu'aucun nom ne couvre. Rien loin du
   * plateau, rien pendant un rejeu. La couche des étiquettes les place (`placeNames`).
   */
  nameSpots(): NameSpots {
    const distance = this.cameraDistance();
    const none = { cities: [], rivers: [], seas: [], pins: [], night: this.warmed };
    const replaying = this.replay !== null;
    if (!namesShown(distance, replaying)) return none;
    const onScreen = (at: Vector3, margin: number) => {
      const point = NAME_POINT.copy(at).project(this.eye);
      if (point.z > 1) return null;
      const x = ((point.x + 1) / 2) * this.screenWidth;
      const y = ((1 - point.y) / 2) * this.screenHeight;
      return x < -margin ||
        y < -margin ||
        x > this.screenWidth + margin ||
        y > this.screenHeight + margin
        ? null
        : { x, y };
    };
    return {
      cities: (this.cityNames
        ? namedCities(this.cities, { distance, touch: this.touch, replaying })
        : []
      ).flatMap(({ at, name, capital }) => {
        const point = onScreen(at, 0);
        return point === null ? [] : [{ ...point, name, capital }];
      }),
      rivers: this.rivers.names().flatMap(({ name, spots }) => {
        const seen = spots.flatMap(({ at, from, to }) => {
          const [middle, a, b] = [onScreen(at, 0), onScreen(from, 400), onScreen(to, 400)];
          return middle === null || a === null || b === null
            ? []
            : [
                {
                  ...middle,
                  angle: Math.atan2(b.y - a.y, b.x - a.x),
                  length: Math.hypot(b.x - a.x, b.y - a.y),
                },
              ];
        });
        return seen.length === 0 ? [] : [{ name, spots: seen }];
      }),
      seas: namedSeas(this.seas, { distance, touch: this.touch, replaying }).flatMap(
        ({ name, spots }) => {
          const seen = spots.flatMap(({ at, radius }) => {
            const middle = onScreen(at, 0);
            // The disc's rim, wherever it falls: only its distance to the middle counts.
            const rim = onScreen(SEA_RIM.copy(at).setX(at.x + radius), Infinity);
            return middle === null || rim === null
              ? []
              : [{ ...middle, diameter: 2 * Math.hypot(rim.x - middle.x, rim.y - middle.y) }];
          });
          return seen.length === 0 ? [] : [{ name, spots: seen }];
        },
      ),
      pins: [...this.pins.rects(), ...this.namesReserved],
      night: this.warmed,
    };
  }

  /** Whether a pile hangs from this label (`StandingPile.label`). */
  ownsPile(labelId: string): boolean {
    const pile = this.standing.pileOfLabel(labelId);
    return pile !== null && pile !== labelId;
  }

  /** **Where the number of my heap sits** (#707): the top of the heap drawn in its yard, in
   *  screen pixels; `null` for a site without one, or not drawn as a maquette. */
  heapPoint(labelId: string): { x: number; y: number } | null {
    const top = this.maquettes.heapTopOf(labelId)?.project(this.eye) ?? null;
    return top === null
      ? null
      : { x: ((top.x + 1) / 2) * this.screenWidth, y: ((1 - top.y) / 2) * this.screenHeight };
  }

  pieceRect(labelId: string): Rect | null {
    const box =
      this.standing.boxOf(labelId) ??
      this.camps.boxOf(labelId) ??
      this.arcs.boxOf(labelId) ??
      this.maquettes.boxOf(labelId);
    return box === null || box.isEmpty()
      ? this.pins.rectOf(labelId)
      : screenRect(box, this.eye, this.screenWidth, this.screenHeight);
  }

  /** The pin under a point of the screen, in device coordinates; a pin is drawn over everything. */
  private pinUnder(ndc: Vector2): PinHit | null {
    return this.pins.under(
      ((ndc.x + 1) / 2) * this.screenWidth,
      ((1 - ndc.y) / 2) * this.screenHeight,
    );
  }

  /** **What a press on the canvas would carry**: the figurine under it, or far away its pin. */
  private carryFrom(clientX: number, clientY: number): CarryTarget | null {
    if (!this.castAt(clientX, clientY)) return null;
    const pick = this.pieceToTake();
    if (pick !== null) return pick.carried ? null : { kind: 'canvas', pick };
    return this.pileOfPin(this.pinUnder(this.aim)) ?? this.movementToTake();
  }

  /** **My column on its road is taken by its pawn**, as by its label (Doctrine du porte-avions,
   *  #449): the host says whether it may change course. */
  private movementToTake(): Extract<CarryTarget, { kind: 'label' }> | null {
    const pawn = this.arcs.pawnUnder(this.ray, true);
    return pawn === null ? null : { kind: 'label', labelId: pawn.id };
  }

  /** A pin of one of my piles carries it, as its label does. */
  private pileOfPin(pin: PinHit | null): CarryTarget | null {
    return pin?.kind === 'pin' && this.standing.pileOfLabel(pin.id) !== null
      ? { kind: 'label', labelId: pin.id }
      : null;
  }

  /** **A cluster is not lifted, it is approached** (#234): the camera comes down until it opens. */
  approachCluster(ids: ReadonlyArray<string>): void {
    this.invalidate();
    this.closeCluster();
    this.journeyTo(ids, [], 0, PIN_APPROACH_DISTANCE);
  }

  /** A click on a cluster approaches it; a finger, which has no hover, opens its sheet. */
  private approachClusterAt(clientX: number, clientY: number, pointerType = 'mouse'): boolean {
    // A piece in hand puts down on a cluster: it is a place like any other.
    if (this.held !== null || !this.castAt(clientX, clientY)) return false;
    const pin = this.pinUnder(this.aim);
    if (pin?.kind !== 'cluster') return false;
    if (pointerType === 'touch') this.openCluster(pin);
    else this.approachCluster(pin.ids);
    return true;
  }

  private openCluster(cluster: Extract<PinHit, { kind: 'cluster' }>): void {
    const key = cluster.ids.join(' ');
    if (key === this.openedCluster) return;
    this.openedCluster = key;
    const box = this.renderer.domElement.getBoundingClientRect();
    this.onClusterOpen?.({
      ids: cluster.ids,
      clientX: box.left + cluster.x,
      clientY: box.top + cluster.y,
    });
  }

  /** Its sheet closed: the next hover over the cluster opens it again. */
  closeCluster(): void {
    this.invalidate();
    if (this.openedCluster === null) return;
    this.openedCluster = null;
    this.onClusterOpen?.(null);
  }

  /** Every piece the canvas draws, nearest first: they stand in front of the regions they are on. */
  private pieceUnder(ndc: Vector2 = this.pointer): PieceHit | null {
    const pin = this.pinUnder(ndc);
    if (pin !== null) return pin.kind === 'pin' ? { id: pin.id, distance: 0 } : null;
    const pile = this.standing.under(this.ray);
    return [
      pile,
      this.camps.under(this.ray),
      // A pile touched wins over the mast it stands by: the mast is taken only on bare ground.
      pile === null ? this.masts.under(this.ray) : null,
      this.arcs.pawnUnder(this.ray),
      this.maquettes.under(this.ray),
    ].reduce(nearer, null);
  }

  /**
   * **The mouse moved over a DOM label**, which takes it from the canvas: a held piece's stop is
   * told there too, on that label — a mast, a camp, an objective are where one puts down.
   */
  pointerOverLabel(labelId: string, clientX: number, clientY: number): void {
    this.invalidate();
    this.restLabel = labelId;
    this.lastPointer.clientX = clientX;
    this.lastPointer.clientY = clientY;
    this.pointerMoved();
  }

  private pointerMoved(): void {
    if (this.held !== null && this.rest.moved(performance.now())) this.onRestless?.();
  }

  private tellRest(): void {
    const { clientX, clientY } = this.lastPointer;
    const click = this.actClickAt(clientX, clientY);
    // A drag holds the pointer: no label hears it pass, and the stop reads the one the drop
    // would (`carryTargetAt`), or the route measured would not be the order let go (#451).
    const carried = this.held === null ? null : this.carryTargetAt(clientX, clientY);
    const under = carried?.kind === 'label' ? carried.labelId : null;
    if (click.point === null && this.restLabel === null && under === null) return;
    this.onRest?.({ ...click, labelId: this.restLabel ?? under ?? this.hoveredLabel });
  }

  private readAt(): void {
    if (this.placing !== null) {
      const spot = this.ghost.spot;
      if (spot !== null) this.onPlacePoint(this.placingSpotAt(spot));
      return;
    }
    if (this.fingerOnBoard) {
      this.regionTapped = true;
      this.updateHover();
    }
    this.onSelect(this.hovered?.userData.adm0 ?? null);
  }

  /** A key that stopped the absence tour leaves the camera where it was, like a hand on the
   *  board; an Escape that did is spent there, and leaves the journal open beside the map. */
  private onKeyCaught = (event: KeyboardEvent): void => {
    if (this.onHandOnBoard?.() !== true) return;
    this.journey = null;
    if (event.key === 'Escape') event.stopImmediatePropagation();
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.code !== 'Space' || isTyping()) return;
    // Without this, the page scrolls under the map on every press.
    event.preventDefault();
    if (this.spaceHeld) return;
    this.spaceHeld = true;
    this.applyMapping();
    this.refreshCursor();
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    if (event.code !== 'Space' || !this.spaceHeld) return;
    this.spaceHeld = false;
    this.applyMapping();
    this.refreshCursor();
  };

  private onFocusLost = (): void => {
    if (!this.spaceHeld) return;
    this.spaceHeld = false;
    this.applyMapping();
    this.refreshCursor();
  };

  /**
   * **The one place a button becomes a role.** Nothing else in the engine reads a button
   * number: a second reading would be a second mapping, and the day the player swaps two
   * buttons only one of them would have moved.
   */
  private roleOf(pointerType: string, index: number): MouseRole | null {
    return dragRoleAt(this.mapping, pointerType, index);
  }

  /** The pointer moved over the board: the aim, and what a piece held by a click reads. */
  private pointerMove(event: PointerEvent): void {
    if (this.gesture?.carrying === true) return;
    if (event.pointerType === 'mouse' && this.stillPointer.holds(event.clientX, event.clientY))
      return;
    this.fingerOnBoard = event.pointerType === 'touch';
    // A tile carried under a finger is aimed above it: the finger would hide the point. A press
    // on the canvas is put down under the finger at its release (`endGesture`), so aims there.
    const lift =
      this.placing !== null && this.fingerOnBoard && this.gesture === null
        ? PLACING_FINGER_LIFT_PX
        : 0;
    this.aimPointer(event.clientX, event.clientY - lift);
    this.placingFinger =
      lift === 0 ? null : { x: this.pointerScreen.x, y: this.pointerScreen.y + lift };
    this.lastPointer.clientX = event.clientX;
    this.lastPointer.clientY = event.clientY;
    this.restLabel = null;
    if (!this.fingerOnBoard) this.pointerMoved();
    // Lifted by a click, the piece reads its drop as a carried one does: the release is the click.
    if (this.held !== null && !this.fingerOnBoard)
      this.tellCarryOver(
        this.carryTargetAt(event.clientX, event.clientY) ?? { kind: 'ground' },
        event.clientX,
        event.clientY,
      );
  }

  private aimPointer(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerScreen.x = clientX - rect.left;
    this.pointerScreen.y = clientY - rect.top;
    this.pointer.x = (this.pointerScreen.x / rect.width) * 2 - 1;
    this.pointer.y = -(this.pointerScreen.y / rect.height) * 2 + 1;
    this.hoverDirty = true;
  }

  private syncEye(): PerspectiveCamera {
    const target = this.controls.target;
    this.eye.position
      .subVectors(this.camera.position, target)
      .multiplyScalar(EYE_BACKOFF)
      .add(target);
    this.eye.quaternion.copy(this.camera.quaternion);
    const near = nearPlaneAt(this.camera.position.distanceTo(target));
    if (this.eye.near !== near) {
      this.eye.near = near;
      this.eye.updateProjectionMatrix();
    }
    this.eye.updateMatrixWorld();
    return this.eye;
  }

  setDayCycle(cycle: DayCycle): void {
    this.invalidate();
    this.dayCycle = cycle;
  }

  setContourWeight(weight: ContourWeight): void {
    this.invalidate();
    this.regions.contours.weight = weight;
  }

  /** **Le cadre d'une Blitz** (B1) : la boîte du théâtre, et le reste délavé ; `null` l'ôte. */
  setTheatre(theatre: Theatre | null): void {
    this.invalidate();
    this.theatreFrame.show(theatre);
    this.arcs.setAloft(theatre !== null);
    this.blitz = theatre !== null;
  }

  /** The one percentage from the settings (ADR 0035 §6); the pieces re-measure on the next frame. */
  setPieceScale(percent: number): void {
    this.invalidate();
    pieceScale.size = drawnSizeAt(percent);
    this.maquettes.resize();
    this.pins.rebuild();
  }

  /** **The map plays what the view has just learnt** (ADR 0036). */
  cue(cue: Cue): void {
    this.invalidate();
    switch (cue.kind) {
      case 'sortie':
      case 'entree':
        // Its pile was just drawn again: the walk is laid out once the pile stands (`walkOut`).
        this.sorties.push({ cue, since: performance.now() });
        this.standing.inkArrival(cue.pileId);
        break;
      case 'deploiement':
        this.deployments.push({ cue, since: performance.now() });
        break;
      case 'formation':
      case 'retour':
        if (this.blitz) break;
        this.standing.arrivedAt(
          cue.pileId,
          cue.groups,
          cue.kind === 'formation' ? 'formed' : 'returned',
        );
        // Its hawsers come with the hull's touch, not before (#500).
        if (this.sequences.motion === 'full')
          for (const k of cue.groups)
            this.moorings.pending(`${cue.pileId}/${k}`, performance.now());
        this.siteWays.push({ cue, since: performance.now() });
        break;
      case 'depart': {
        if (this.blitz) break;
        // Its hawsers stand a moment past its pile, until it casts them off (#500).
        const arc = this.arcs.viewOf(cue.arcId);
        const troop = arc?.state === 'mine' ? arc.troopIds[0] : undefined;
        if (this.sequences.motion === 'full' && troop !== undefined)
          this.moorings.expectCastOff(troop, performance.now());
        this.siteWays.push({ cue, since: performance.now() });
        break;
      }
      case 'descente':
        if (this.sequences.motion === 'off') break;
        // The truck and its rank hold where they stood until the men are down (`landOf`).
        this.standing.expect(cue.truck.slice(0, cue.truck.lastIndexOf('/')));
        this.landings.push({ cue, since: performance.now() });
        break;
      case 'montee':
        if (this.sequences.motion === 'off') {
          // A plane's tag was kept at its old count (`WorldMap`): the pose is final, feed it.
          this.feedPlane(cue);
          break;
        }
        // The truck holds where it stood until its men are under the tarp (`boardOf`).
        this.standing.expect(cue.truck.slice(0, cue.truck.lastIndexOf('/')));
        this.boardings.push({ cue, since: performance.now() });
        break;
      case 'embarquement':
        // A cargo's men go up its gangway, a carrier's up a plank to its deck and down its lift, and
        // the tag is fed as each is through; before a beach a cargo's men go back aboard in its
        // canots (#510). The second boarding of a hull, the other settings and a hull that cannot
        // play pose the end at once (#479, #506; a cargo's vehicles go up by the derrick, #505).
        if (this.sequences.motion === 'full') {
          if (this.hullBoardings.cue(cue, performance.now())) {
            // The rank holds where it stood until the men are up (`startHullBoarding`).
            this.standing.expect(cue.hull.slice(0, cue.hull.lastIndexOf('/')));
            break;
          }
        } else if (ringsLeft(this.sequences.motion, { veiled: false, unplayable: false }))
          this.standing.inkArrival(cue.hull.slice(0, cue.hull.lastIndexOf('/')));
        this.onBoarded?.(
          cue.carrierId,
          cue.riders.map(({ troopId }) => troopId),
        );
        break;
      case 'debarquement':
        // The men go ashore in canots at a beach (`landOnBeach`), and come off a gangway and a derrick at
        // a quay (`landAtQuay`); the other settings pose the end at once, with a ring of ink where
        // `ringsLeft` says.
        if (this.sequences.motion !== 'full') {
          const at = this.standing.placeOf(cue.hull)?.at;
          if (
            ringsLeft(this.sequences.motion, {
              veiled: at !== undefined && this.veiled(at),
              unplayable: true,
            })
          )
            this.standing.inkArrival(cue.hull.slice(0, cue.hull.lastIndexOf('/')));
          break;
        }
        // The hull and its rank hold where they stood until the men are ashore.
        this.standing.expect(cue.hull.slice(0, cue.hull.lastIndexOf('/')));
        this.debarkations.push({ cue, since: performance.now() });
        break;
      case 'dispersion':
        if (this.sequences.motion === 'off') break;
        // What stays glides to the point once the crown is laid out (`disperseOf`).
        this.standing.expect(cue.pileId);
        this.dispersions.push({ cue, since: performance.now() });
        break;
      case 'chargement':
        this.loadings.push({ cue, since: performance.now() });
        break;
      case 'tournee':
        this.touring.push({ cue, since: performance.now() });
        break;
      case 'prise':
        if (takingStepOf(this.sequences.motion) !== 'nothing')
          this.takings.push({ cue, since: performance.now() });
        break;
      case 'combat':
        this.playCombat(cue);
        break;
    }
  }

  /**
   * **Un combat se joue à son point** (#272) : sur terre comme en mer (#324), s'il est dans le
   * champ et sa plus longue pièce dessinée au signal, et qu'aucun rejeu n'est ouvert ; sinon rien,
   * la dépêche suffit. Sans sa
   * vue encore, le point se masque en l'attendant. La ligne du défenseur se tient sur sa pile,
   * l'attaquant en face, du côté d'où il est venu (`toward`), sinon à gauche, comme au rejeu.
   */
  private playCombat(cue: Extract<Cue, { kind: 'combat' }>): void {
    const medium = this.landAt(cue.point) ? 'land' : 'sea';
    const point = this.frame.projectLonLat(
      cue.point,
      medium === 'land' ? COUNTRY_THICKNESS : SEA_LEVEL,
    );
    const now = performance.now();
    // Its view still on its way, a sea combat is seen by the least of the ships that fight.
    const span =
      cue.view !== null
        ? sceneSpan(cue.view)
        : medium === 'sea'
          ? troopSpan('escort')
          : ANONYMOUS_SPAN;
    // My battery, when it fired (#325): the scene plays when either end is in the field.
    const battery =
      cue.from === null
        ? null
        : {
            at: this.frame.projectLonLat(cue.from, COUNTRY_THICKNESS),
            within: this.frame
              .projectLonLat([cue.from[0] + BATTERY_SEARCH_DEGREES, cue.from[1]], COUNTRY_THICKNESS)
              .distanceTo(this.frame.projectLonLat(cue.from, COUNTRY_THICKNESS)),
          };
    const seen =
      this.seenWhole(point, span) ||
      (battery !== null && this.seenWhole(battery.at, troopSpan('artillery')));
    if (this.replay !== null || (!this.combats.waits(cue.id) && !seen)) {
      this.settleCombat(cue.id);
      return;
    }
    if (cue.view === null) {
      this.combats.wait(cue.id, point, span, floorSpanOf(medium, span), now);
      return;
    }
    let yaw: number;
    if (cue.toward === null) {
      const eye = this.camera.position.clone().sub(this.controls.target);
      yaw = Math.atan2(eye.x, eye.z);
    } else {
      const away = this.frame.projectLonLat(cue.toward, COUNTRY_THICKNESS).sub(point);
      yaw =
        cue.view.side === 'attacker' ? Math.atan2(away.z, -away.x) : Math.atan2(-away.z, away.x);
    }
    this.combats.play(cue.view, this.playerNation, point, yaw, now, medium, battery);
  }

  /** A combat has done showing itself: « terrain tenu » stands if no scene did, and its dispatch
   *  may come — unless a stamp holds it until it lifts. */
  private settleCombat(id: string): void {
    this.groundWords.abandon(id);
    this.shots.abandon(id);
    this.onCombatSettled?.(id);
  }

  /** In the field, and near enough for a troop of `span` to stand rather than its pin. */
  private seenWhole(point: Vector3, span = ANONYMOUS_SPAN): boolean {
    this.eyeFrustum.setFromProjectionMatrix(
      this.eyeMatrix.multiplyMatrices(this.eye.projectionMatrix, this.eye.matrixWorldInverse),
    );
    return (
      this.eyeFrustum.containsPoint(point) &&
      troopWeight(this.camera.position.distanceTo(point), span) > 0
    );
  }

  /**
   * **The recruits of a barracks walk out** (#268): each new group from its door — a man by the
   * door, a vehicle by the shed — to its place in the rank, the doors held open until the last
   * has passed, the rank recentred at the arrival. **A column entering a garrison** walks from the
   * end of its route to its place, round the building, no door (décision de Pierre du 28/10).
   * Laid out once the pile stands; `false` until.
   */
  /**
   * **A plane or a hull by its site's storyboard** (#269, #270), once what it plays on stands:
   * - `formation`: a new plane rolls out of its hangar to its place, its doors open and shut; a
   *   new hull is launched stern first off the slip and hauled to its place;
   * - `retour`: a plane that flew in comes down its approach, lands and taxis to its place; a hull
   *   that sailed in comes from its offshore and docks;
   * - `depart`: my movement just born, moored off its site, takes off from the yard or puts to sea
   *   from its place, to where its thread starts.
   * The site plays with it: its runway lit by night, the hangar's doors, the slip. Only at full
   * motion — reduced rings each piece in ink at its place, cut plays nothing. `true` once done.
   */
  /**
   * **Where the pawn of an arrival stood, when its thread did not come in moored** (#269, #270):
   * the site's point for a plane, the port's front for a hull; `null` when it came in moored, or
   * nothing says where it came from.
   */
  private unmooredEnd(
    siteId: string,
    air: boolean,
    from: readonly [number, number] | undefined,
  ): Vector3 | null {
    const at = this.maquettes.pointOf(siteId);
    if (from === undefined || at === null) return null;
    const far = this.frame.projectLonLat(from);
    if (air) return this.runwayEndOf('end', at, far) === null ? at : null;
    if (this.offshoreOf(at, far) !== null) return null;
    return this.quayOf(at, 1, far)?.at ?? at;
  }

  private siteWayOf({ cue, since }: (typeof this.siteWays)[number], now: number): boolean {
    if (this.sequences.motion === 'off') return true;
    if (cue.kind === 'depart') return this.departOf(cue.arcId, since, now);
    const site = this.maquettes.siteOf(cue.siteId);
    const pieces = this.standing.piecesOf(cue.pileId);
    if (site === null || pieces === null) return false;
    const airfield = cue.siteId.startsWith('building-airfield');
    // What the pile has not room for is not drawn: nothing plays for it, and nothing is retried.
    const parts: Array<{
      id: string;
      role: UnitRole;
      place: NonNullable<ReturnType<StandingLayer['placeOf']>>;
      drawn: NonNullable<ReturnType<StandingLayer['pieceOf']>>;
    }> = [];
    const found = cue.groups.map((k) => {
      const id = `${cue.pileId}/${k}`;
      const role = pieces.groups[k]?.role;
      const place = this.standing.placeOf(id);
      const drawn = this.standing.pieceOf(id);
      const ready = role !== undefined && place !== null && drawn !== null;
      const state = this.standing.unposted(id) ? 'unposted' : ready ? 'ready' : 'wait';
      return { state, part: ready ? { id, role, place, drawn } : null } as const;
    });
    const stand = playable(found.map(({ state }) => state));
    if (stand === null) return false;
    for (const k of stand) parts.push(found[k]!.part!);
    // Reduced: it stands at its place already, a ring of ink under it (storyboard).
    if (this.sequences.motion !== 'full') {
      for (const { at, radius } of arrivalRings(
        parts.map(({ role, place }) => ({ role, at: place.at })),
        metreOf(site),
      ))
        this.standing.rippleAt(at, radius);
      return true;
    }
    // Planes leave one after the other in the order of the lanes then of the places, and come
    // home in the reverse order (#478).
    const spots = new Map(parts.map(({ id, place }) => [id, spotOf(site, place.at, place.front)]));
    if (airfield) {
      const line = parts.map((part) => ({ part, ...spots.get(part.id)! }));
      const order = cue.kind === 'formation' ? inFormationOrder(line) : landingOrder(line);
      parts.splice(0, parts.length, ...order.map(({ part }) => part));
    }
    const queue: Array<{ align: number; free: number }> = [];
    // What came or left before holds the runway still: the first to land waits for it.
    let longest = 0;
    const hangars = new Map<number, Array<Parameters<typeof doorsOf>[0][number]>>();
    const slips: Array<Parameters<typeof slipSequence>[0][number]> = [];
    // The hulls docked before this one, and the crane's visit to the hull that touches the mole.
    const docked: Array<{ ms: number }> = [];
    const touching = new Set<string>();
    let crane: Sequence<'port'> | null = null;
    let turn = 0;
    for (const { id, role, place, drawn } of parts) {
      const spot = spots.get(id)!;
      const length = troopMetres(role);
      // Come in unmoored, it starts where its pawn stood at its thread's end.
      const pawn = cue.kind === 'retour' ? this.unmooredEnd(cue.siteId, airfield, cue.from) : null;
      const from = (way: Sequence) =>
        pawn === null
          ? way
          : arriving(way, [pawn.x - place.at.x, 0, pawn.z - place.at.z], !airfield);
      let sequence: Sequence | null = null;
      let queued: { align: number; free: number } | null = null;
      let wait = 0;
      // What the site plays for this piece, once it plays.
      let door: [number, Parameters<typeof doorsOf>[0][number]] | null = null;
      let slip: Parameters<typeof slipSequence>[0][number] | null = null;
      let visit: Sequence<'port'> | null = null;
      let dock: { ms: number } | null = null;
      if (airfield && isAirRole(role)) {
        const out = cue.kind === 'formation' ? formation(role, spot, length / 2) : null;
        const down = out === null ? landing(role, spot, flownLength(site.runway)) : null;
        const track = out ?? down!;
        const articulated = drawn.url !== undefined;
        // Home, each touches as the one before leaves the runway; past the queue, it stands.
        queued = down === null ? null : { align: down.touch, free: down.clear };
        const waits =
          queued === null
            ? formationLead(turn)
            : this.airfields.landingLead(cue.siteId, since, queue, queued);
        if (waits === null) continue;
        const lead = waits;
        wait = lead;
        sequence = delayed(
          from(trackSequence(site, track, place.at, role, articulated, out?.born)),
          lead,
        );
        if (out !== null) door = [laneOf(spot.x), { lead, doors: out.doors, closing: out.closing }];
      } else if (!airfield && isSeaRole(role)) {
        const beam = (beamShareOf(drawn.url) ?? HULL_BEAM_SHARE) * length;
        const launched =
          cue.kind === 'formation' ? launch(role, beam, KEEL_SHARE * length, spot) : null;
        const track = launched ?? docking(role, beam, spot);
        // Hulls formed together are launched one after the other, the next when the last is
        // moored; hulls come home each touching when the one before is moored (`dockLeads`).
        const lead =
          cue.kind === 'formation' ? launchLead(slips) : dockLeads([...docked, track]).at(-1)!.lead;
        sequence = delayed(
          from(trackSequence(site, track, place.at, role, false, launched?.dressed)),
          lead,
        );
        if (launched !== null) slip = { lead, ...launched };
        else dock = { ms: track.ms };
        // The crane comes when the hull touches the mole: its loop goes on till then, from the
        // phase it stood at when the order was given.
        const phase = this.loops.phaseOf(cue.siteId);
        visit = craneSequence(
          {
            post: this.standing.postOf(id),
            length: (this.standing.lengthOf(id) ?? length * metreOf(site)) / metreOf(site),
            ...spot,
          },
          lead + track.ms,
          phase === null ? null : phase - (now - since) / 1000,
        );
      }
      if (sequence === null) continue;
      // Past `MAX_PLAYING` it stands at its place, and the doors, the slip and the turns of the
      // others do not wait for it.
      if (!this.sequences.play(this.standing, id, sequence, since, now)) continue;
      if (queued !== null) {
        queue.push(queued);
        this.airfields.landed(cue.siteId, since, since + wait + queued.free);
      }
      longest = Math.max(longest, sequence.ms);
      turn++;
      if (door !== null) hangars.set(door[0], [...(hangars.get(door[0]) ?? []), door[1]]);
      if (slip !== null) slips.push(slip);
      if (dock !== null) docked.push(dock);
      // The hawsers run from the instant the hull touches.
      const touch = airfield ? null : touchOf(this.standing.postOf(id), since, sequence.ms);
      if (touch !== null) {
        touching.add(id);
        this.moorings.dock(id, touch);
      }
      crane ??= visit;
    }
    const slipping = slips.length > 0 ? slipSequence(slips) : null;
    const working =
      slipping === null ? crane : crane === null ? slipping : alongside(slipping, crane);
    if (working !== null) this.sequences.play(this.maquettes, cue.siteId, working, since, now);
    else if (airfield && longest > 0) {
      const doors = [...hangars].map(([lane, planes]) => ({ lane, open: doorsOf(planes) }));
      this.lightUp(cue.siteId, since, now, since + longest, doors);
    }
    if (longest > 0) this.standing.arrive(cue.pileId, [since + longest - now]);
    // A hull the site plays nothing for stands with its hawsers at rest.
    for (const { id } of parts) if (!touching.has(id)) this.moorings.settle(id);
    return true;
  }

  /** **My movement leaves its airfield or its port** by its storyboard (#269, #270): when its
   *  thread is moored off the site its route starts at, from the place the piece rested at. */
  private departOf(arcId: string, since: number, now: number): boolean {
    const arc = this.arcs.viewOf(arcId);
    const start = this.arcs.startOf(arcId);
    const from = arc?.route.points[0];
    if (arc === null || start === null || from === undefined) return true;
    const origin = this.frame.projectLonLat(from);
    // Not moored, the flight is too short: its thread leaves from its point, as it always did.
    const moored = Math.hypot(start.at.x - origin.x, start.at.z - origin.z) >= 1e-6;
    const air = start.medium === 'air';
    if (!departs(air, moored)) return true;
    const id = this.maquettes.kitSiteAt(air ? 'airfield' : 'port', origin.x, origin.z);
    const site = id === null ? null : this.maquettes.siteOf(id);
    const role = movementRoles(arc)?.[air ? 'air' : 'sea'] ?? null;
    if (id === null || site === null || role === null) return true;
    const rest = this.arcs.riderAt(arcId);
    const piece = this.arcs.pieceOf(arcId);
    if (rest === null || piece === null) return false;
    const length = troopMetres(role);
    // Reduced motion: it stands at its thread's start already, a ring of ink under it (storyboard).
    if (this.sequences.motion !== 'full') {
      this.standing.rippleAt(rest.clone().setY(origin.y), (length / 2) * metreOf(site));
      return true;
    }
    // Where it rested at its site, remembered by its troop; the left lane without (a view loaded
    // cold, or long ago).
    const troop = arc.state === 'mine' ? arc.troopIds[0] : undefined;
    const kept = troop === undefined ? null : this.standing.restOf(troop);
    const place = restAt(kept, id);
    let sequence = null;
    let plane: Departing | null = null;
    let wait = 0;
    let castOff: number | null = null;
    if (air && isAirRole(role)) {
      const at = place ?? { x: AIRFIELD_LANES[1], z: parkingZ(length / 2) };
      const runway = flownLength(site.runway);
      const flight = takeoff(role, at, 0, runway);
      plane = { x: at.x, z: at.z, align: flight.ready, free: flight.leaves };
      // Planes taking off together leave right lane first, one on the runway at a time, and what
      // holds the runway from earlier orders is waited for.
      const queued = this.airfields.takeoffLead(
        id,
        { ...plane, since },
        this.otherDepartures(arcId, id),
      );
      if (queued === null) return true;
      wait = queued.lead;
      // Each stops on its thread short of the one before, in file.
      const way = trackSequence(
        site,
        takeoff(role, at, queued.turn * THREAD_GAP_M, runway),
        rest,
        role,
        piece.url !== undefined,
      );
      sequence = delayed(moored ? way : homing(way), queued.lead, false);
    } else if (!air && isSeaRole(role)) {
      // Where it stood without a place kept: by its file's own beam, as `berths` lays it out.
      const beam = (beamShareOf(piece.url) ?? HULL_BEAM_SHARE) * length;
      sequence = trackSequence(
        site,
        undocking(role, beam, place ?? berthOf(role, beam)),
        rest,
        role,
        false,
      );
      // Several hulls putting to sea together: the outer one first, the others when it is clear.
      const lead = undockLead({ post: kept?.post ?? null, since }, this.otherDepartures(arcId, id));
      // Its hawsers come aboard before it backs out (storyboard « Largue »).
      const leaving = departureOf(kept?.post ?? null, since, lead);
      castOff = leaving.castOff;
      sequence = delayed(sequence, leaving.wait, false);
    }
    if (sequence === null) return true;
    // Only a plane that plays holds the runway, or makes the others wait.
    const played = this.airfields.depart(
      {
        arcId,
        site: id,
        post: kept?.post ?? null,
        since,
        ...(plane === null ? {} : { plane }),
      },
      wait,
      () => this.sequences.play(this.arcs, arcId, sequence, since, now),
    );
    if (played && plane !== null) this.lightUp(id, since, now, since + sequence.ms);
    if (troop !== undefined && !(played && castOff !== null)) this.moorings.forget(troop);
    if (played && castOff !== null && troop !== undefined) {
      this.moorings.release(troop, castOff);
      // The hull at the mole's side was moored to the one that leaves.
      if (kept?.post === 'mole') this.moorings.releaseBeside(id, castOff);
    }
    return true;
  }

  /** **The airfield's lights** (`Runways.lightUp`), on until `end`. */
  private lightUp(
    siteId: string,
    since: number,
    now: number,
    end: number,
    doors: ReadonlyArray<Doors> = [],
    length = flownLength(this.maquettes.siteOf(siteId)?.runway ?? 0),
  ): void {
    this.airfields.lightUp(
      siteId,
      since,
      end,
      doors,
      {
        playing: () => this.sequences.playsOn(this.maquettes, siteId),
        play: (sequence) => this.sequences.play(this.maquettes, siteId, sequence, since, now),
      },
      length,
    );
  }

  /** **The other hulls cued or put to sea from this port** (#487), those not yet played and those
   *  already playing, each once. */
  private otherDepartures(arcId: string, siteId: string) {
    const runway = flownLength(this.maquettes.siteOf(siteId)?.runway ?? 0);
    const pending = this.siteWays.flatMap(({ cue, since }) => {
      const arc = cue.kind === 'depart' ? this.arcs.viewOf(cue.arcId) : null;
      const troop = arc?.state === 'mine' ? arc.troopIds[0] : undefined;
      const kept = troop === undefined ? null : this.standing.restOf(troop);
      const role = arc === null ? null : (movementRoles(arc)?.air ?? null);
      const flight =
        role !== null && isAirRole(role) && kept?.site === siteId
          ? takeoff(role, kept.rest, 0, runway)
          : null;
      return cue.kind === 'depart' && kept?.site === siteId
        ? [
            {
              arcId: cue.arcId,
              site: siteId,
              post: kept.post,
              since,
              ...(flight === null
                ? {}
                : {
                    plane: {
                      x: kept.rest.x,
                      z: kept.rest.z,
                      align: flight.ready,
                      free: flight.leaves,
                    },
                  }),
            },
          ]
        : [];
    });
    return this.airfields.others(arcId, siteId, pending);
  }

  /** **The hull at the mole's side is hauled up to the mole** when the one there has put to sea
   *  (#487): the last of an accosting, from where it lay. `true` once done. */
  private haulOf({ promotion, since }: (typeof this.hauls)[number], now: number): boolean {
    if (this.sequences.motion !== 'full') return true;
    const site = this.maquettes.siteOf(promotion.site);
    const place = this.standing.placeOf(promotion.id);
    if (site === null || place === null) return false;
    const { role } = promotion;
    if (!isSeaRole(role)) return true;
    const way = haulSequence(site, role, promotion.from, promotion.to, place.at);
    const touch = touchOf('mole', since, way.ms);
    if (this.sequences.play(this.standing, promotion.id, way, since, now) && touch !== null)
      this.moorings.dock(promotion.id, touch);
    else this.moorings.settle(promotion.id);
    return true;
  }

  private walkOutOf({ cue, since }: (typeof this.sorties)[number], now: number): boolean {
    const site = this.maquettes.siteOf(cue.siteId);
    const pieces = this.standing.piecesOf(cue.pileId);
    const ids = cue.groups.map((k) => `${cue.pileId}/${k}`);
    const places = ids.map((id) => this.standing.placeOf(id));
    if (site === null || pieces === null || places.some((place) => place === null)) return false;
    const metre = metreOf(site);
    // The way goes round the building, on its socle's yard when it stands on one.
    const box = { min: site.building.min.toArray(), max: site.building.max.toArray() };
    const queued = { caserne: 0, remise: 0 };
    const entering = cue.kind === 'entree';
    const arrived = entering ? site.toModel(this.frame.projectLonLat(cue.at)) : null;
    const came = entering && cue.toward ? site.toModel(this.frame.projectLonLat(cue.toward)) : null;
    const walks = ids.flatMap((id, n) => {
      const place = places[n]!;
      const role = pieces.groups[cue.groups[n]!]?.role;
      const man = role === 'infantry';
      const door: 'caserne' | 'remise' = man ? 'caserne' : 'remise';
      const [inside, out] = man
        ? [site.marker('fx_entree'), site.marker('fx_sortie')]
        : [site.marker('fx_entree_remise'), site.marker('fx_sortie_remise')];
      const drawn = this.standing.pieceOf(id);
      if (role === undefined || (!entering && (inside === null || out === null)) || !drawn?.box)
        return [];
      const length = (drawn.length ?? 0) / metre;
      const front = site
        .toModel(place.at.clone().add(place.front))
        .sub(site.toModel(place.at))
        .setY(0)
        .normalize();
      const pace = PACES[role as keyof typeof PACES] ?? PACES.armor;
      const start = (entering ? 0 : pace.lead) + queued[door]++ * pace.gap;
      let shut = 0;
      /** One walk from the door to `to` on the board, `from` in the piece: a man of a squad
       *  walks to his own place, in file behind the one before him. */
      const walkTo = (to: Vector3, part: 'root' | `man_${number}`, after: number) => {
        const rank = site.toModel(to).toArray();
        const path = (
          arrived !== null
            ? wayIn({
                at: arrived.toArray(),
                toward: (came ?? site.toModel(to)).toArray(),
                rank,
                front: front.toArray(),
                length,
                box,
              })
            : wayOut({
                inside: inside!.toArray(),
                out: out!.toArray(),
                rank,
                front: front.toArray(),
                length,
                box,
              })
        ).map((point) =>
          site
            .toBoard(new Vector3(...point))
            .sub(to)
            .toArray(),
        );
        const walk = walkOut({
          path,
          start: start + after,
          ms: paceMs(lengthOf(path) / metre, pace),
          curve: pace.curve,
          stride: man && pace.mps * metre,
          part,
          emerges: !entering,
        });
        // The door shuts once the last through it is at the foot of the steps, clear of the shed.
        shut = Math.max(shut, walk.passed(man ? 3 : 2) + CLOSE_AFTER_MS);
        return walk;
      };
      const walk =
        place.men.length > 0
          ? together(place.men.map((at, k) => walkTo(at, `man_${k}`, k * MEN_GAP_MS)))
          : walkTo(place.at, 'root', 0);
      // A gun has no motor: it is pushed out.
      const motor = !entering && !man && role !== 'artillery' ? [start] : [];
      return [{ id, walk, door, shut, motor }];
    });
    // The rank recentres at each arrival, half a step each (décision de Pierre du 23/10).
    const arrivals: number[] = [];
    // The doors open only for whom walks through them: a walk refused (out of the field, too
    // many at once) has its piece in the rank already.
    const shuts: { caserne?: number; remise?: number } = {};
    const motors: number[] = [];
    // A sortie keeps a place for its doors: no recruit walks out through a shut door (ADR 0036).
    const keep = !entering && !this.sequences.playsOn(this.maquettes, cue.siteId) ? 1 : 0;
    for (const { id, walk, door, shut, motor } of walks) {
      if (this.sequences.room <= keep) break;
      if (!this.sequences.play(this.standing, id, walk, since, now)) continue;
      shuts[door] = Math.max(shuts[door] ?? 0, shut);
      motors.push(...motor);
      const alone = pieces.groups.length === 1;
      this.walks.push({ id, pileId: cue.pileId, alone, walk, since });
      arrivals.push(since + walk.ms - now);
    }
    if (arrivals.length > 0) {
      if (!entering) this.passDoors(cue.siteId, shuts, motors, since, now);
      this.standing.arrive(cue.pileId, arrivals);
    }
    return true;
  }

  /**
   * **A column deploys at its point** (#362, storyboard de la marche): each piece leaves the file
   * where the pawn left it for its own place in the pile, and turns to the pile's front
   * (`deployAt`). At reduced motion the file holds, then the pile stands with its ring of ink.
   * Nothing plays under a combat at the point (#272), out of the field or beyond the floor.
   * Laid out once the pile stands; `false` until.
   */
  private deployOf({ cue, since }: (typeof this.deployments)[number], now: number): boolean {
    const pieces = this.standing.piecesOf(cue.pileId);
    const ids = cue.groups.map((k) => `${cue.pileId}/${k}`);
    const places = ids.map((id) => this.standing.placeOf(id));
    if (pieces === null || places.some((place) => place === null)) return false;
    const point = places[0]!.at;
    const motion = this.sequences.motion;
    if (motion === 'off' || this.veiled(point) || !this.seenWhole(point)) return true;
    if (motion === 'reduced')
      this.inkDue.push({
        at: since + FILE_HOLD_MS,
        run: () => this.standing.inkArrival(cue.pileId),
      });
    const file = ids.flatMap((id, n) => {
      const group = pieces.groups[cue.groups[n]!];
      const left = group === undefined ? null : this.arcs.fileLeftBy(group.troopIds[0]!);
      const box = this.standing.pieceOf(id)?.box;
      return left === null || group === undefined || !box
        ? []
        : [{ id, place: places[n]!, left, infantry: group.role === 'infantry', box }];
    });
    // A file longer than the room left stands whole at once: half a column deploying would read
    // as half a column.
    if (file.length === 0 || file.length > this.sequences.roomFor('deployment')) return true;
    const size = new Vector3();
    const deploying = {
      span: Math.max(...file.map(({ box }) => Math.max(box.getSize(size).x, size.z))),
      road: file[0]!.left.road.map(({ x, z }) => [x, z] as const),
      pieces: file.map(({ place, left, infantry }) => ({
        from: [left.at.x, left.at.z] as const,
        heading: left.heading,
        back: left.back,
        side: left.side,
        to: [place.at.x, place.at.z] as const,
        infantry,
      })),
    };
    const { front } = places[0]!;
    const facing = Math.atan2(front.x, front.z);
    const ms = motion === 'reduced' ? FILE_HOLD_MS : deployMs(deploying);
    const arrivals: number[] = [];
    file.forEach(({ id, place }, j) => {
      const sequence: Sequence<never> = {
        ms,
        minPx: WALK_MIN_PX,
        pool: 'deployment',
        ...(motion === 'reduced' ? { reduced: true as const } : {}),
        at: (t) => {
          if (t < 0 || t >= ms) return {};
          const piece = deployAt(deploying, facing, motion === 'reduced' ? 0 : t)[j]!;
          const stride = piece.walking ? { stride: t / 1000 } : {};
          return {
            root: {
              travel: [piece.at[0] - place.at.x, 0, piece.at[1] - place.at.z],
              heading: piece.heading,
            },
            man_0: stride,
            man_1: stride,
            man_2: stride,
          };
        },
      };
      if (!this.sequences.play(this.standing, id, sequence, since, now)) return;
      arrivals.push(since + ms - now);
      if (motion === 'full')
        this.walks.push({
          id,
          pileId: cue.pileId,
          alone: pieces.groups.length === 1,
          walk: sequence,
          since,
        });
    });
    if (arrivals.length > 0)
      this.standing.arrive(cue.pileId, arrivals, {
        opens: true,
        formed: !this.headsThere(cue.pileId),
      });
    return true;
  }

  /**
   * **A squad disbands under the eyes** (#277, U, storyboard « une pile vivante »): the head
   * glides to the point, each piece set apart walks from its place in the rank to its place in the
   * crown, 0.16 s apart in the rank's order, and turns away from the point (`crownWayOf`); each
   * lays a ring of ink as it stands, a vehicle kicks up dust as it sets off. At reduced motion, or
   * for a crown past the room left, or a pile drawn whole, the crown stands at once with its rings;
   * under a combat, out of the field, nothing. Laid out once the crown stands; `false` until.
   */
  private disperseOf({ cue, since }: (typeof this.dispersions)[number], now: number): boolean {
    const head = this.standing.placeOf(`${cue.pileId}/0`);
    const places = cue.moves.map(({ groupId }) => this.standing.placeOf(groupId));
    if (head === null || places.some((place) => place === null)) return false;
    const pileOf = (groupId: string) => groupId.slice(0, groupId.lastIndexOf('/'));
    const motion = this.sequences.motion;
    const veiled = this.veiled(head.at);
    const rings = (unplayable: boolean) => {
      if (ringsLeft(motion, { veiled, unplayable }))
        for (const { groupId } of cue.moves) this.standing.inkArrival(pileOf(groupId), true);
    };
    if (motion !== 'full' || veiled || !this.seenWhole(head.at)) {
      rings(cue.whole);
      this.standing.arrive(cue.pileId, []);
      return true;
    }
    const size = new Vector3();
    const walks = cue.moves.flatMap(({ groupId, troopId, rank }, n) => {
      const seen = this.standing.lastSeen(troopId);
      const box = this.standing.pieceOf(groupId)?.box;
      const k = Number(groupId.slice(groupId.lastIndexOf('/') + 1));
      const role = this.standing.piecesOf(pileOf(groupId))?.groups[k]?.role;
      return seen === null || !box || role === undefined
        ? []
        : [{ groupId, rank, seen, box, place: places[n]!, infantry: role === 'infantry' }];
    });
    if (
      cue.whole ||
      walks.length < cue.moves.length ||
      walks.length > this.sequences.roomFor('deployment')
    ) {
      rings(true);
      this.standing.arrive(cue.pileId, []);
      return true;
    }
    const span = Math.max(...walks.map(({ box }) => Math.max(box.getSize(size).x, size.z)));
    this.standing.arrive(cue.pileId, [0]);
    for (const { groupId, rank, seen, place, infantry } of walks) {
      const way = crownWayOf({
        center: [head.at.x, head.at.z],
        from: [seen.at.x, seen.at.z],
        front: [Math.sin(seen.heading), Math.cos(seen.heading)],
        to: [place.at.x, place.at.z],
        span,
        rank,
        infantry,
      });
      const ms = way.start + way.ms;
      const sequence: Sequence<never> = {
        ms,
        minPx: WALK_MIN_PX,
        pool: 'deployment',
        at: (t) => {
          if (t < 0 || t >= ms) return {};
          const { at, heading, moving } = way.at(t);
          const stride = moving ? { stride: (t - way.start) / 1000 } : {};
          return {
            root: { travel: [at[0] - place.at.x, 0, at[1] - place.at.z], heading },
            man_0: stride,
            man_1: stride,
            man_2: stride,
          };
        },
      };
      if (!this.sequences.play(this.standing, groupId, sequence, since, now)) continue;
      const pileId = pileOf(groupId);
      if (!infantry)
        this.inkDue.push({
          at: since + way.start + 100,
          run: () => this.standing.dustAt(pileId, seen.at),
        });
      this.inkDue.push({ at: since + ms, run: () => this.standing.inkArrival(pileId, true) });
    }
    return true;
  }

  /**
   * **A cargo's men go up its gangway, its vehicles go up by the derrick** (#479, #505, storyboard
   * `mer-air` « 1. Au cargo »): each squad of riders is drawn where it last stood, leaves its rank,
   * goes along the quay and the mole's outer edge, up the plank laid from the mole to the door on
   * the flank by the mole (`gangwayDoor`), and is taken by the dark of the door; each vehicle is
   * drawn where it last stood, drives down the mole to the spot under a mast's tip, is slung and
   * hoisted, carried over its hold and lowered out of sight (`hoistsOf`). The tag takes its riders
   * as each is through. A carrier's men go up a plank laid from the mole to the deck's edge on its
   * side (`deckOf`: the files carry no door), walk to the lift and are taken down it, to the dark
   * of the hangar (#506); its vehicles are posed at once, the quay's crane reaches no deck. A rider
   * with nowhere he stood is posed at once. `'wait'` while the hull,
   * its port, its masts and the riders are not drawn; `null` where it plays nothing: not a cargo or a carrier,
   * not at the mole (a hull at its side or in the roads is posed at
   * once), out of the field or too far (`BOARDING_PX`), under a combat, no room left, or one of the
   * pieces would not play.
   */
  private startHullBoarding(
    cue: Extract<Cue, { kind: 'embarquement' }>,
    now: number,
  ): Started | 'wait' | null {
    const pileId = cue.hull.slice(0, cue.hull.lastIndexOf('/'));
    const hull = this.standing.placeOf(cue.hull);
    const role =
      this.standing.piecesOf(pileId)?.groups[Number(cue.hull.slice(pileId.length + 1))]?.role;
    const box = this.standing.pieceOf(cue.hull)?.box;
    if (hull === null || role === undefined || box === undefined || box === null) return 'wait';
    const site = this.maquettes.siteOf(this.standing.restOf(cue.carrierId)?.site ?? '');
    const verdict = boardingVerdict({
      role,
      post: this.standing.postOf(cue.hull),
      motion: this.sequences.motion,
      veiled: this.veiled(hull.at),
      big: this.seenBig(box, BOARDING_PX),
    });
    if (verdict !== 'play') return verdict;
    if (site === null) return 'wait';
    const carrier = role === 'carrier';
    // A cargo's door, its marks in the port's metres as the file has them, a port laid in mirror
    // turned back; a carrier has none, its men go up to the deck's edge (read off the file).
    const gate = carrier ? null : this.cargoDoorOf(cue.hull, site);
    if (!carrier && gate === null) return null;
    const cargoDoor = gate?.door ?? null;
    const deck = carrier ? this.deckOfFile(this.standing.pieceOf(cue.hull)?.url) : null;
    if (deck === undefined) return 'wait';
    if (carrier && deck === null) return null;

    const kindOf = new Map(cue.riders.map(({ troopId, role: kind }) => [troopId, kind]));
    const troopOf = (id: string) => id.slice(pileId.length + 2);
    // The masts and the frame of the hull, to lift its vehicles by: not drawn yet, we wait.
    const hulled = this.standing.pieceOf(cue.hull)?.url;
    const booms = hulled === undefined ? null : this.boomsOf(hulled);
    const frame = this.standing.frameOf(cue.hull);
    if (booms === null || frame === null) return 'wait';

    let drawn = this.hullDrawn.get(cue);
    if (drawn === undefined) {
      drawn = this.standing.board(
        pileId,
        cue.riders.flatMap(({ troopId, figures, role: kind }) => {
          const hoisted = HOISTED_ROLES.has(kind);
          if (kind !== 'infantry' && !(hoisted && booms.length > 0)) return [];
          const was = this.standing.lastSeen(troopId) ?? this.arcs.fileLeftBy(troopId);
          return was === null
            ? []
            : [{ troopId, figures, role: kind, at: was.at, heading: was.heading }];
        }),
      );
      this.hullDrawn.set(cue, drawn);
    }
    const places = drawn.map((id) => this.standing.placeOf(id));
    if (places.some((place) => place === null)) return 'wait';
    const size = new Vector3();
    const sizeOf = (id: string) => this.standing.pieceOf(id)?.box?.getSize(size).y ?? 0;
    const menIds = drawn.filter((id) => kindOf.get(troopOf(id)) === 'infantry');
    const carIds = drawn.filter((id) => kindOf.get(troopOf(id)) !== 'infantry');
    const height = Math.max(0, ...menIds.map(sizeOf));
    if (
      drawn.length === 0 ||
      (menIds.length > 0 && height === 0) ||
      this.sequences.roomFor('boarding') < drawn.length
    )
      return null;
    const board = (x: number, y: number, z: number) => site.toBoard(new Vector3(x, y, z));
    const placeOf = (id: string) => places[drawn!.indexOf(id)]!;

    const portMetre = site.toBoard(new Vector3()).distanceTo(site.toBoard(new Vector3(1, 0, 0)));
    // A carrier's men go up a plank to its deck and down its lift; a cargo's up its gangway.
    const aboard =
      deck === null || menIds.length === 0
        ? null
        : carrierBoarding({
            deck,
            frame,
            toModel: site.toModel,
            toBoard: site.toBoard,
            portMetre,
            height,
            squads: menIds.map((id) => placeOf(id).men),
          });
    if (deck !== null && menIds.length > 0 && aboard === null) return null;
    const door = aboard?.head ?? cargoDoor ?? new Vector3();
    const doorBoard = aboard?.headBoard ?? gate?.doorBoard ?? door;

    const plan =
      aboard !== null
        ? aboard.plan
        : menIds.length === 0
          ? null
          : gangwayOf({
              man: height,
              squads: menIds.map((id) => ({
                men: placeOf(id).men.map((man) => [
                  [man.x, man.y, man.z] as const,
                  ...quayWay(site.toModel(man), door).map((at) => {
                    const point = board(...at);
                    return [point.x, point.y, point.z] as const;
                  }),
                ]),
              })),
            });

    // The vehicles: each takes a mast, drives to the spot under its tip, and is lifted (#505).
    const lengthOf = (id: string) => {
      const box = this.standing.pieceOf(id)?.box?.getSize(size);
      return Math.max(box?.x ?? 0, box?.z ?? 0);
    };
    const hoist = hoistedBoarding({
      booms,
      frame,
      toModel: site.toModel,
      toBoard: site.toBoard,
      deck: plankFoot(door)[1],
      vehicles: carIds.map((id) => ({
        id,
        rest: placeOf(id).at,
        length: lengthOf(id),
        height: sizeOf(id),
      })),
    });
    // All or nothing: the men, the vehicles and the masts play together, or none does.
    const hoisting = carIds.length > 0;
    const playing = [
      ...menIds.map((id, n) => ({ id, sequence: plan!.squads[n]! as Sequence })),
      ...hoist.playing,
    ];
    const walking = playing.filter(({ id, sequence }) =>
      this.sequences.play(this.standing, id, sequence, now),
    );
    // The hull's own part: the masts that lift its vehicles, or a carrier's lift that takes its men.
    const hullPart: Sequence | null = hoisting ? hoist.hull : (aboard?.hull ?? null);
    const mastsPlay =
      hullPart === null || this.sequences.play(this.standing, cue.hull, hullPart, now);
    if (walking.length < playing.length || !mastsPlay) {
      for (const { id } of walking)
        this.sequences.retime(this.standing, id, { ms: 0, at: () => ({}) });
      if (mastsPlay && hullPart !== null)
        this.sequences.retime(this.standing, cue.hull, { ms: 0, at: () => ({}) });
      return null;
    }
    const settled = Math.max(plan?.settled ?? 0, hoist.settled);
    this.standing.arrive(pileId, [settled]);
    if (plan !== null)
      this.gangplanks.lay(
        cue.hull,
        doorBoard,
        board(...plankFoot(door)),
        now,
        plan.plank,
        portMetre,
      );
    if (hoisting)
      this.hoists.lay(cue.hull, hoist.strokes, now, now + hoist.settled - 1, hoist.metre);
    const posed = cue.riders
      .map(({ troopId }) => troopId)
      .filter((troopId) => !drawn!.some((id) => troopOf(id) === troopId));
    return {
      ms: settled,
      feeds: [
        ...(posed.length > 0 ? [{ at: 0, riders: posed }] : []),
        ...menIds.map((id, n) => ({ at: plan!.through[n]!, riders: [troopOf(id)] })),
        ...hoist.feeds.map(({ at, id }) => ({ at, riders: [troopOf(id)] })),
      ].sort((a, b) => a.at - b.at),
      over: () =>
        !drawn!.some((id) => this.sequences.playsOn(this.standing, id)) &&
        !this.sequences.playsOn(this.standing, cue.hull),
      end: () => {
        for (const id of drawn!) this.standing.unboard(id);
        this.hoists.clear(cue.hull);
        // Cut before its time (a hand on the pile, the zoom), the plank goes with the men.
        if (plan !== null && cutShort(performance.now() - now, plan.through))
          this.gangplanks.clear(cue.hull);
      },
    };
  }

  /**
   * **A cargo's men go back aboard before a beach** (#510, the assault the other way): each squad
   * is drawn where it last stood, walks to the sand, jumps into the bow of the boat that waits
   * for it and is gone aboard; the boats then go home and are hoisted (`beachBoatsOf`,
   * `'reembark'`). The tag takes a squad as its last man is in. Judged on the hull as a landing is
   * (`landingVerdict`), all or nothing; the vehicles are posed at once (#511). `'wait'` while the
   * hull, its file's boats, the coast and the men are not drawn; `null` where it plays nothing, a
   * ring of ink where the boats could not play, as at a landing.
   */
  private startBeachBoarding(
    cue: Extract<Cue, { kind: 'embarquement' }>,
    now: number,
  ): Started | 'wait' | null {
    const pileId = cue.hull.slice(0, cue.hull.lastIndexOf('/'));
    const role =
      this.standing.piecesOf(pileId)?.groups[Number(cue.hull.slice(pileId.length + 1))]?.role;
    const piece = this.standing.pieceOf(cue.hull);
    if (this.standing.placeOf(cue.hull) === null || role === undefined) return 'wait';
    // Only a cargo has canots: a carrier before a beach is posed at once, as it was.
    if (role !== 'cargo') return null;
    if (piece?.box == null || piece.url === undefined) return 'wait';
    const file = this.boatsOfFile(piece.url);
    if (file === undefined) return 'wait';
    // The water edge reads the coast: `landAt` does not ask for it, so it is asked for here.
    if (this.coast === null) {
      this.loadCoast();
      return 'wait';
    }
    this.standing.anchor(cue.hull);
    const hull = this.standing.placeOf(cue.hull);
    const frame = this.standing.frameOf(cue.hull);
    if (hull === null || frame === null) return 'wait';

    let drawn = this.hullDrawn.get(cue);
    if (drawn === undefined) {
      drawn = this.standing.board(
        pileId,
        cue.riders.flatMap(({ troopId, figures, role: kind }) => {
          const was = this.standing.lastSeen(troopId) ?? this.arcs.fileLeftBy(troopId);
          return kind !== 'infantry' || was === null
            ? []
            : [{ troopId, figures, role: kind, at: was.at, heading: was.heading }];
        }),
      );
      this.hullDrawn.set(cue, drawn);
    }
    const places = drawn.map((id) => this.standing.placeOf(id));
    if (places.some((place) => place === null)) return 'wait';
    // A squad with no man drawn has no canot: `assaultOf` leaves it out, so ids and squads stay aligned here.
    const crews = drawn.flatMap((id, n) =>
      places[n]!.men.length > 0 ? [{ id, place: places[n]! }] : [],
    );
    const size = new Vector3();
    const man = Math.max(
      0,
      ...drawn.map((id) => this.standing.pieceOf(id)?.box?.getSize(size).y ?? 0),
    );
    const veiled = this.veiled(hull.at);
    const assault =
      landingVerdict({
        role,
        ground: cue.ground,
        motion: this.sequences.motion,
        veiled,
        big: this.seenBig(piece.box, LANDING_PX),
      }) === 'play' && man > 0
        ? assaultOf({
            frame,
            ...file,
            squads: crews.map(({ place }) => place),
            man,
            wet: (x, z) =>
              !this.landAt(this.frame.lonLatAt(x + this.frame.centerX, z + this.frame.centerY)),
          })
        : null;
    const plan = assault === null ? null : beachBoatsOf(assault, 'full', 'reembark');
    const parts =
      plan?.cargo == null
        ? []
        : [
            { id: cue.hull, sequence: plan.cargo as Sequence },
            ...plan.squads.map((sequence, n) => ({ id: crews[n]!.id, sequence })),
          ].map(({ id, sequence }) => ({
            id,
            sequence: { ...sequence, anywhere: true as const, pool: 'boarding' as const },
          }));
    const playing =
      parts.length > 0 &&
      this.sequences.roomFor('boarding') >= parts.length &&
      parts.filter(({ id, sequence }) => this.sequences.play(this.standing, id, sequence, now))
        .length === parts.length;
    if (!playing) {
      for (const { id } of parts)
        if (this.sequences.playsOn(this.standing, id))
          this.sequences.retime(this.standing, id, { ms: 0, at: () => ({}) });
      for (const id of drawn) this.standing.unboard(id);
      if (ringsLeft(this.sequences.motion, { veiled, unplayable: true }))
        this.standing.inkArrival(pileId);
      return null;
    }
    this.standing.arrive(pileId, [plan!.settled]);
    const troopOf = (id: string) => id.slice(pileId.length + 2);
    const posed = cue.riders
      .map(({ troopId }) => troopId)
      .filter((troopId) => !crews.some(({ id }) => troopOf(id) === troopId));
    return {
      ms: plan!.settled,
      feeds: [
        ...(posed.length > 0 ? [{ at: 0, riders: posed }] : []),
        ...crews.map(({ id }, n) => ({ at: plan!.through[n]!, riders: [troopOf(id)] })),
      ].sort((a, b) => a.at - b.at),
      over: () =>
        !drawn!.some((id) => this.sequences.playsOn(this.standing, id)) &&
        !this.sequences.playsOn(this.standing, cue.hull),
      end: () => {
        for (const id of drawn!) this.standing.unboard(id);
      },
    };
  }

  /** **A cargo's gangway door**, in the port's metres (`door`) and on the board: of its two marks,
   *  the one by the mole. `null` while a mark is not drawn. */
  private cargoDoorOf(
    hull: string,
    site: { readonly toModel: (board: Vector3) => Vector3 },
  ): { readonly door: Vector3; readonly doorBoard: Vector3 } | null {
    const marks = ['fx_passerelle', 'fx_passerelle_tribord'].map((name) =>
      this.standing.markOf(hull, name),
    );
    if (marks.some((mark) => mark === null)) return null;
    const inPort = marks.map((mark) => site.toModel(mark!));
    const door = gangwayDoor(inPort);
    return { door, doorBoard: marks[inPort.indexOf(door)]! };
  }

  /** **The flight deck of a carrier file**, read once the file has landed: `undefined` until then
   *  (the caller waits), `null` for a file with no lift to read it by. */
  private deckOfFile(url: string | undefined): Deck | null | undefined {
    if (url === undefined) return undefined;
    const known = this.decks.get(url);
    if (known !== undefined) return known;
    if (!this.decksAsked.has(url)) {
      this.decksAsked.add(url);
      void posedScene(url)
        .then((scene) => this.decks.set(url, deckOf(scene)))
        // A file that will not load has no deck to read: its boarding is posed at once.
        .catch(() => this.decks.set(url, null));
    }
    return undefined;
  }

  /** **The masts of a cargo file**, read once the file has landed: `null` until then (the caller
   *  waits), and for ever empty for a file without masts. */
  private boomsOf(url: string): ReadonlyArray<Boom> | null {
    const known = this.booms.get(url);
    if (known !== undefined) return known;
    if (!this.boomsAsked.has(url)) {
      this.boomsAsked.add(url);
      void posedScene(url)
        .then((scene) => this.booms.set(url, boomsOfScene(scene)))
        // A file that will not load has no mast: its vehicles are posed at once.
        .catch(() => this.booms.set(url, []));
    }
    return null;
  }

  /**
   * **Men board a truck under the eyes** (#277, storyboard « une pile vivante »): each one is
   * drawn where it last stood — in its rank, or at the end of its file — walks round the rank to
   * the tailgate, hops onto the bed and is swallowed by the tarp, one by one (`boardingOf`). All
   * or nothing: the truck and its squads play together. At reduced motion the truck stands with
   * its ring of ink; under a combat, out of the field, beyond the room left, it stands at once.
   * `false` while the truck, then its men, are not drawn yet.
   */
  private boardOf(boarding: (typeof this.boardings)[number], now: number): boolean {
    const { cue } = boarding;
    const pileId = cue.truck.slice(0, cue.truck.lastIndexOf('/'));
    const truck = this.standing.placeOf(cue.truck);
    const length = this.standing.lengthOf(cue.truck);
    const step = this.standing.stepOf(pileId);
    if (truck === null || length === null || step === null) return false;
    const motion = this.sequences.motion;
    const unseen = motion !== 'full' || this.veiled(truck.at) || !this.seenWhole(truck.at);
    const plane = cue.carrier === 'airTransport';
    const yard = plane ? this.standing.yardOf(pileId) : null;
    // A plane's door and foot are read off the model drawn: not before it stands.
    const flight = plane && !unseen ? this.planeRigOf(cue.truck) : null;
    if (plane && !unseen && flight === null) return false;
    const seated = this.seatMen(boarding, pileId, unseen);
    if (seated === null) return false;
    const { boards, men, height } = seated;
    const squads = men.map((place) => ({
      men: place!.men.map(({ x, z }) => [x, z] as const),
      heading: Math.atan2(place!.front.x, place!.front.z),
    }));
    const unplayable =
      unseen || boards.length === 0 || height === 0 || this.sequences.room < 1 + boards.length;
    const plan =
      unplayable || (plane && flight === null)
        ? null
        : plane
          ? planeBoardingOf({
              plane: {
                at: [truck.at.x, truck.at.z],
                heading: Math.atan2(truck.front.x, truck.front.z),
                metre: flight!.metre,
                rig: flight!.rig,
                // Round its tail, along the line it leaves clear: its end and half the gap to the rail.
                behind: flight!.tail + TAIL_GAP / 2,
              },
              man: height,
              squads,
              ...(yard === null ? {} : { muster: [yard.x, yard.z] as const }),
            })
          : boardingOf({
              down: false,
              truck: {
                at: [truck.at.x, truck.at.z],
                front: [truck.front.x, truck.front.z],
                length,
              },
              man: height,
              step,
              squads,
            });
    // The men first, drawn whole at once; the truck last, or they stop where they stand.
    const walking =
      plan === null
        ? []
        : boards.filter((id, n) => this.sequences.play(this.standing, id, plan.squads[n]!, now));
    const playing = plan === null ? null : 'truck' in plan ? plan.truck : plan.plane;
    const played =
      plan !== null &&
      playing !== null &&
      walking.length === boards.length &&
      this.sequences.play(this.standing, cue.truck, playing as Sequence, now);
    if (!played)
      for (const id of walking) this.sequences.retime(this.standing, id, { ms: 0, at: () => ({}) });
    if (!played) {
      for (const id of boards) this.standing.unboard(id);
      if (ringsLeft(motion, { veiled: this.veiled(truck.at), unplayable: false }))
        this.standing.inkArrival(pileId);
      this.standing.arrive(pileId, []);
      if (plane) this.feedPlane(cue);
      return true;
    }
    this.standing.arrive(pileId, [plan.settled]);
    if (plane && 'plank' in plan) {
      const mesh = new PlankMesh();
      this.standing.group.add(mesh);
      this.planks.push({ mesh, plank: plan.plank, since: now, ms: plan.settled, lift: truck.at.y });
      // Its tag reads « 2/2 » once the last is in and the door shut.
      this.inkDue.push({ at: now + plan.settled, run: () => this.feedPlane(cue) });
    }
    return true;
  }

  /** The door and the foot of each plane file, read once off its articulated rig (`null` while it cooks). */
  private readonly planeFiles = new Map<string, PlaneFile | null>();

  /** **A plane drawn, read for its boarding** (#502): `null` until it stands and its file is read. */
  private planeRigOf(id: string): ReturnType<StandingLayer['rigOf']> {
    const url = this.standing.pieceOf(id)?.url;
    if (url === undefined) return null;
    if (!this.planeFiles.has(url)) {
      this.planeFiles.set(url, null);
      articulatedOf(url, 'airTransport').then(
        (rig) => this.planeFiles.set(url, planeFileOf(rig)),
        () => undefined,
      );
    }
    const file = this.planeFiles.get(url) ?? null;
    return file === null ? null : this.standing.rigOf(id, file);
  }

  /** **A plane's tag may now show its riders** (#502): kept at its old count while they board. */
  private feedPlane(cue: Extract<Cue, { kind: 'montee' }>): void {
    if (cue.carrier === 'airTransport')
      this.onBoarded?.(
        cue.carrierId,
        cue.riders.map(({ troopId }) => troopId),
      );
  }

  /**
   * **The men a boarding draws**, each where it last stood — in its rank, or at the end of its
   * file — once the carrier's pile stands (`board`): their ids, where they are, and the tallest's
   * height. Drawn once, at the first frame the boarding is seen whole; `null` while they are not
   * drawn yet.
   */
  private seatMen(
    boarding: (typeof this.boardings)[number],
    pileId: string,
    unseen: boolean,
  ): {
    boards: ReadonlyArray<string>;
    men: ReturnType<StandingLayer['placeOf']>[];
    height: number;
  } | null {
    const { cue } = boarding;
    if (boarding.boards === undefined && !unseen)
      boarding.boards = this.standing.board(
        pileId,
        cue.riders.flatMap(({ troopId, figures }) => {
          const was = this.standing.lastSeen(troopId) ?? this.arcs.fileLeftBy(troopId);
          return was === null ? [] : [{ troopId, figures, at: was.at, heading: was.heading }];
        }),
      );
    const boards = boarding.boards ?? [];
    const men = boards.map((id) => this.standing.placeOf(id));
    if (men.some((place) => place === null)) return null;
    const size = new Vector3();
    const height = Math.max(
      0,
      ...boards.map((id) => this.standing.pieceOf(id)?.box?.getSize(size).y ?? 0),
    );
    return { boards, men, height };
  }

  /**
   * **Men come down from a truck under the eyes** (#277): the tailgate falls, the dark gives them
   * back one by one, they hop down, the first out going furthest, and walk to their places; the
   * tailgate shuts behind the last (`boardingOf`); with no man to come down (a squad drawn by
   * role), the tailgate alone falls and rises. The rank holds on the truck where it stood
   * (`anchor`) and recentres once they stand. All or nothing, as the boarding; at reduced motion
   * the pile stands with its ring of ink. `false` until the pile stands.
   */
  private landOf({ cue }: (typeof this.landings)[number], now: number): boolean {
    const pileId = cue.truck.slice(0, cue.truck.lastIndexOf('/'));
    if (this.standing.placeOf(cue.truck) === null) return false;
    this.standing.anchor(cue.truck);
    const truck = this.standing.placeOf(cue.truck);
    const length = this.standing.lengthOf(cue.truck);
    const step = this.standing.stepOf(pileId);
    const men = cue.men.map((id) => this.standing.placeOf(id));
    if (truck === null || length === null || step === null || men.some((place) => place === null))
      return false;
    const motion = this.sequences.motion;
    const size = new Vector3();
    const height = Math.max(
      0,
      ...cue.men.map((id) => this.standing.pieceOf(id)?.box?.getSize(size).y ?? 0),
    );
    const plan =
      motion !== 'full' ||
      this.veiled(truck.at) ||
      !this.seenWhole(truck.at) ||
      (men.length > 0 && height === 0) ||
      this.sequences.room < 1 + men.length
        ? null
        : boardingOf({
            down: true,
            truck: { at: [truck.at.x, truck.at.z], front: [truck.front.x, truck.front.z], length },
            man: height,
            step,
            squads: men.map((place) => ({
              men: place!.men.map(({ x, z }) => [x, z] as const),
              heading: Math.atan2(place!.front.x, place!.front.z),
            })),
          });
    const walking =
      plan === null
        ? []
        : cue.men.filter((id, n) => this.sequences.play(this.standing, id, plan.squads[n]!, now));
    const played =
      plan !== null &&
      walking.length === cue.men.length &&
      this.sequences.play(this.standing, cue.truck, plan.truck, now);
    if (!played) {
      for (const id of walking) this.sequences.retime(this.standing, id, { ms: 0, at: () => ({}) });
      if (ringsLeft(motion, { veiled: this.veiled(truck.at), unplayable: false }))
        this.standing.inkArrival(pileId);
      this.standing.arrive(pileId, []);
      return true;
    }
    this.standing.arrive(pileId, [plan.settled]);
    const foot = new Vector3(plan.dust.at[0], truck.at.y, plan.dust.at[1]);
    for (const t of plan.dust.times)
      this.inkDue.push({ at: now + t, run: () => this.standing.dustAt(pileId, foot) });
    return true;
  }

  /**
   * **A cargo's men go ashore in its boats** (#509, storyboard `mer-air` « 4. L'assaut en
   * canots »): the boats come off their davits, run to the beach and ground, the men jump and run
   * to the places the pile drew them in (`beachBoatsOf`); the hull stays where it stood. Judged on
   * the hull (`landingVerdict`), all or nothing as a boarding: the hull's boats and each squad
   * play together or none does, and the pile stands as it is, a ring of ink at reduced motion.
   * The first vehicle comes ashore by the barge (`bargeOf`, #511): the masts put it to the water
   * and the vehicle into it, it grounds, drops its ramp and the vehicle drives to its place; the
   * other vehicles are posed at once. `false` until the pile, its file's boats and masts stand.
   */
  private landOnBeach({ cue }: (typeof this.debarkations)[number], now: number): boolean {
    const pileId = cue.hull.slice(0, cue.hull.lastIndexOf('/'));
    const role =
      this.standing.piecesOf(pileId)?.groups[Number(cue.hull.slice(pileId.length + 1))]?.role;
    const piece = this.standing.pieceOf(cue.hull);
    if (this.standing.placeOf(cue.hull) === null || role === undefined) return false;
    if (piece?.box == null || piece.url === undefined) return false;
    const file = this.boatsOfFile(piece.url);
    if (file === undefined) return false;
    // The water edge reads the coast: `landAt` does not ask for it, so it is asked for here.
    if (this.coast === null) {
      this.loadCoast();
      return false;
    }
    this.standing.anchor(cue.hull);
    const hull = this.standing.placeOf(cue.hull);
    const frame = this.standing.frameOf(cue.hull);
    const squads = cue.men.map((id) => this.standing.placeOf(id));
    if (hull === null || frame === null || squads.some((place) => place === null)) return false;
    const pileGroups = this.standing.piecesOf(pileId)?.groups;
    // One vehicle to a barge: the first a mast can lift, the others stand at once.
    const lifted = cue.vehicles.find((id) =>
      HOISTED_ROLES.has(pileGroups?.[Number(id.slice(pileId.length + 1))]?.role ?? ''),
    );
    const carried = lifted === undefined ? null : this.standing.placeOf(lifted);
    const carriedBox = lifted === undefined ? null : this.standing.pieceOf(lifted)?.box;
    if (lifted !== undefined && (carried === null || !carriedBox)) return false;
    // `assaultOf` leaves a squad with no man out: the ids it plays follow the same filter.
    const crews = cue.men.flatMap((id, n) =>
      squads[n]!.men.length > 0 ? [{ id, place: squads[n]! }] : [],
    );
    const size = new Vector3();
    const man = Math.max(
      0,
      ...cue.men.map((id) => this.standing.pieceOf(id)?.box?.getSize(size).y ?? 0),
    );
    const veiled = this.veiled(hull.at);
    const plays =
      landingVerdict({
        role,
        ground: cue.ground,
        motion: this.sequences.motion,
        veiled,
        big: this.seenBig(piece.box, LANDING_PX),
      }) === 'play';
    const wet = (x: number, z: number) =>
      !this.landAt(this.frame.lonLatAt(x + this.frame.centerX, z + this.frame.centerY));
    const assault =
      plays && man > 0
        ? assaultOf({ frame, ...file, squads: crews.map(({ place }) => place), man, wet })
        : null;
    const plan = assault === null ? null : beachBoatsOf(assault);
    // The masts are read off the file; until they are, the pile waits as it does for the boats.
    const booms = plays && lifted !== undefined ? this.boomsOf(piece.url) : [];
    if (booms === null) return false;
    const barge =
      carried === null || !carriedBox
        ? null
        : bargeOf({
            booms,
            frame,
            beam: file.beam,
            vehicle: {
              rest: carried.at,
              heading: Math.atan2(carried.front.x, carried.front.z),
              length: Math.max(carriedBox.getSize(size).x, carriedBox.getSize(size).z),
              height: carriedBox.getSize(size).y,
            },
            ground: bargeGroundOf({ frame, rest: carried.at, wet }),
          });
    const hullPart = merged(plan?.cargo ?? null, barge?.hull ?? null);
    // Judged on the hull above: the men, the boats, the masts and the vehicle play in the field
    // or not, together.
    const parts =
      hullPart === null
        ? []
        : [
            { id: cue.hull, sequence: hullPart as Sequence },
            ...(plan?.squads ?? []).map((sequence, n) => ({ id: crews[n]!.id, sequence })),
            ...(barge === null ? [] : [{ id: lifted!, sequence: barge.tank as Sequence }]),
          ].map(({ id, sequence }) => ({
            id,
            sequence: { ...sequence, anywhere: true as const, pool: 'boarding' as const },
          }));
    const playing =
      parts.length > 0 &&
      this.sequences.roomFor('boarding') >= parts.length &&
      parts.filter(({ id, sequence }) => this.sequences.play(this.standing, id, sequence, now))
        .length === parts.length;
    if (!playing) {
      for (const { id } of parts)
        if (this.sequences.playsOn(this.standing, id))
          this.sequences.retime(this.standing, id, { ms: 0, at: () => ({}) });
      if (ringsLeft(this.sequences.motion, { veiled, unplayable: true }))
        this.standing.inkArrival(pileId);
      this.standing.arrive(pileId, []);
      return true;
    }
    this.standing.arrive(pileId, [Math.max(plan?.settled ?? 0, barge?.ms ?? 0)]);
    if (barge !== null) {
      this.unloading.push({
        hull: cue.hull,
        ids: parts.map(({ id }) => id),
        since: now,
        through: [],
      });
      this.barges.lay(cue.hull, barge, now);
      this.hoists.lay(cue.hull, barge.strokes, now, now + barge.ms, barge.metre);
    }
    return true;
  }

  /**
   * **A cargo's men and vehicles come off at its quay** (#512, `mer-air` « 1. Au cargo » the other
   * way): each squad is shown by the dark of the gangway's door, comes down the plank, along the
   * mole and the quay to the place the pile drew it in (`gangwayOf`, `way: 'off'`); each vehicle is
   * lifted out of the hold by a mast, set down under its tip and driven to its place
   * (`hoistedBoarding`, `way: 'off'`). Judged on the hull as a boarding is, all or nothing: what
   * cannot play (a hull not at the mole, no room, a piece that will not) stands at once, with a ring
   * of ink. `false` until the hull, its port, its masts and its pile stand.
   */
  private landAtQuay({ cue }: (typeof this.debarkations)[number], now: number): boolean {
    const pileId = cue.hull.slice(0, cue.hull.lastIndexOf('/'));
    const groups = this.standing.piecesOf(pileId)?.groups;
    const roleOf = (id: string) => groups?.[Number(id.slice(pileId.length + 1))]?.role;
    const box = this.standing.pieceOf(cue.hull)?.box;
    const hull = this.standing.placeOf(cue.hull);
    if (hull === null || roleOf(cue.hull) === undefined || !box) return false;
    const veiled = this.veiled(hull.at);
    const stands = (): true => {
      if (ringsLeft(this.sequences.motion, { veiled, unplayable: true }))
        this.standing.inkArrival(pileId);
      this.standing.arrive(pileId, []);
      return true;
    };
    const verdict = boardingVerdict({
      role: roleOf(cue.hull)!,
      post: this.standing.postOf(cue.hull),
      motion: this.sequences.motion,
      veiled,
      big: this.seenBig(box, BOARDING_PX),
    });
    if (verdict === 'wait') return false;
    if (verdict === null) return stands();
    const site = this.maquettes.siteOf(this.standing.restOf(cue.carrierId)?.site ?? '');
    const url = this.standing.pieceOf(cue.hull)?.url;
    const booms = url === undefined ? null : this.boomsOf(url);
    const frame = this.standing.frameOf(cue.hull);
    if (site === null || booms === null || frame === null) return false;
    const gate = this.cargoDoorOf(cue.hull, site);
    if (gate === null) return stands();
    this.standing.anchor(cue.hull);

    const vehicles = cue.vehicles.filter((id) => HOISTED_ROLES.has(roleOf(id) ?? ''));
    const squads = cue.men.map((id) => this.standing.placeOf(id));
    const places = vehicles.map((id) => this.standing.placeOf(id));
    if (squads.some((place) => place === null) || places.some((place) => place === null))
      return false;
    const size = new Vector3();
    const sizeOf = (id: string) =>
      this.standing.pieceOf(id)?.box?.getSize(size) ?? size.set(0, 0, 0);
    const man = Math.max(0, ...cue.men.map((id) => sizeOf(id).y));
    const { door, doorBoard } = gate;
    const board = (x: number, y: number, z: number) => site.toBoard(new Vector3(x, y, z));
    const portMetre = site.toBoard(new Vector3()).distanceTo(site.toBoard(new Vector3(1, 0, 0)));

    const plan =
      cue.men.length === 0 || man === 0
        ? null
        : gangwayOf({
            man,
            way: 'off',
            squads: squads.map((place) => ({
              men: place!.men.map((at) => [
                [at.x, at.y, at.z] as const,
                ...quayWay(site.toModel(at), door).map((point) => {
                  const on = board(...point);
                  return [on.x, on.y, on.z] as const;
                }),
              ]),
            })),
          });
    const hoist = hoistedBoarding({
      booms,
      frame,
      toModel: site.toModel,
      toBoard: site.toBoard,
      deck: plankFoot(door)[1],
      way: 'off',
      vehicles: vehicles.map((id, n) => ({
        id,
        rest: places[n]!.at,
        length: Math.max(sizeOf(id).x, sizeOf(id).z),
        height: sizeOf(id).y,
        heading: Math.atan2(places[n]!.front.x, places[n]!.front.z),
      })),
    });
    const playing = [
      ...(plan?.squads ?? []).map((sequence, n) => ({
        id: cue.men[n]!,
        sequence: sequence as Sequence,
      })),
      ...hoist.playing,
    ];
    if (playing.length === 0 || this.sequences.roomFor('boarding') < playing.length)
      return stands();
    const played = playing.filter(({ id, sequence }) =>
      this.sequences.play(this.standing, id, sequence, now),
    );
    // The masts that lift the vehicles out of the hold: the hull's own part.
    const mastsPlay =
      hoist.hull === null || this.sequences.play(this.standing, cue.hull, hoist.hull, now);
    if (played.length < playing.length || !mastsPlay) {
      for (const { id } of played)
        this.sequences.retime(this.standing, id, { ms: 0, at: () => ({}) });
      if (mastsPlay && hoist.hull !== null)
        this.sequences.retime(this.standing, cue.hull, { ms: 0, at: () => ({}) });
      return stands();
    }
    this.standing.arrive(pileId, [Math.max(plan?.settled ?? 0, hoist.settled)]);
    this.unloading.push({
      hull: cue.hull,
      ids: playing.map(({ id }) => id),
      since: now,
      through: plan?.through ?? [],
    });
    if (plan !== null)
      this.gangplanks.lay(
        cue.hull,
        doorBoard,
        board(...plankFoot(door)),
        now,
        plan.plank,
        portMetre,
      );
    if (hoist.playing.length > 0)
      this.hoists.lay(cue.hull, hoist.strokes, now, now + hoist.settled - 1, hoist.metre);
    return true;
  }

  /** **Takes the plank and the cables away** of a cargo that came off at a quay once none of its
   *  pieces plays, as a boarding does: a plank is taken in by itself after the last man, so it is
   *  cleared only when the men were cut short (a hand on the pile, the motion setting, the zoom). */
  private clearUnloaded(now: number): void {
    this.unloading = this.unloading.filter(({ hull, ids, since, through }) => {
      if ([hull, ...ids].some((id) => this.sequences.playsOn(this.standing, id))) return true;
      this.hoists.clear(hull);
      this.barges.clear(hull);
      if (cutShort(now - since, through)) this.gangplanks.clear(hull);
      return false;
    });
  }

  /** **The canots of a cargo file**, read once the file has landed: `undefined` until then (the
   *  caller waits), and for ever without boat for a file that will not load. */
  private boatsOfFile(url: string): ReturnType<typeof boatsOfScene> | undefined {
    const known = this.boats.get(url);
    if (known !== undefined) return known;
    if (!this.boatsAsked.has(url)) {
      this.boatsAsked.add(url);
      void posedScene(url)
        .then((scene) => this.boats.set(url, boatsOfScene(scene)))
        // A file that will not load puts no boat out: its men are posed at once.
        .catch(() => this.boats.set(url, { boats: [], astern: 0, beam: 0 }));
    }
    return undefined;
  }

  /** Whether one of my columns still heads for the point a pile stands at (#277). */
  private headsThere(pileId: string): boolean {
    const at = this.piles.find((pile) => pile.id === pileId)?.at;
    return at !== undefined && 'lonLat' in at && this.arcs.headsFor(at.lonLat);
  }

  /**
   * **Un camion se charge à son quai** (#271) : il sort de son rang, recule à `fx_quai`, les
   * caisses sautent à bord, la porte regarnit la pile, et il revient (`loadingAt`). Tout ou rien :
   * le camion et son site jouent ensemble, ou aucun — hors du champ, sous `LOADING_PX`, en
   * chantier, sans deux places sous `MAX_PLAYING`. Un second chargement du même camion se joint
   * tant que le hayon n'est pas remonté ; sinon il attend, comme un autre camion du même site,
   * que le camion à quai recule dans sa place (`quayTaken`). En réduites, un anneau d'encre sur
   * sa pile ; un site en chantier ne montre rien.
   */
  private loadOf({ cue }: (typeof this.loadings)[number], now: number): Attempt {
    const motion = this.sequences.motion;
    const pileId = cue.groupId.slice(0, cue.groupId.lastIndexOf('/'));
    // A site in works shows nothing, at any setting.
    const building = this.maquettes.pieceOf(cue.siteId);
    if (motion === 'off' || building === null) return 'done';
    if (motion === 'reduced') {
      this.standing.inkArrival(pileId);
      return 'done';
    }
    const playing = this.docked.get(cue.groupId);
    if (playing !== undefined && this.sequences.playsOn(this.standing, cue.groupId)) {
      const joined = joinedOf(playing, cue.crates, now);
      if (joined === null) return 'queued';
      this.sequences.retime(this.standing, cue.groupId, joined.truck);
      this.sequences.retime(this.maquettes, playing.siteId, joined.site);
      this.docked.set(cue.groupId, joined.docked);
      return 'done';
    }
    if (
      quayTaken(this.docked, cue.siteId, now) ||
      this.sequences.playsOn(this.maquettes, cue.siteId)
    )
      return 'queued';
    const site = this.maquettes.siteOf(cue.siteId);
    const place = this.standing.placeOf(cue.groupId);
    const drawn = this.standing.pieceOf(cue.groupId)?.box;
    const long = this.standing.lengthOf(cue.groupId);
    if (site === null || place === null || !drawn || long === null) return 'wait';
    const stop = site.marker('fx_quai');
    const front = site.front('fx_quai');
    if (
      stop === null ||
      front === null ||
      !mayDock(
        this.sequences.room,
        this.seenBig(drawn, LOADING_PX),
        building.box === null || this.seenBig(building.box, LOADING_PX),
      )
    )
      return 'done';
    const rank = site.toModel(place.at);
    const plan = planOf(site, cue.siteId, {
      stop,
      front,
      rank,
      rankFront: site.toModel(place.at.clone().add(place.front)).sub(rank).setY(0).normalize(),
      long,
      crates: cue.crates,
      origin: place.at,
    });
    const { docked, truck, site: quay } = dockedOf(plan, cue.siteId, now);
    if (!this.sequences.play(this.standing, cue.groupId, truck, now)) return 'done';
    this.docked.set(cue.groupId, docked);
    if (!this.sequences.play(this.maquettes, cue.siteId, quay, now)) this.undock(now);
    return 'done';
  }

  /**
   * **Un camion de tournée se recharge à son quai** (#278) : son pion est retenu au pied du socle,
   * la main pose le camion sur la cour (ou il sort de son rang, s'il y attendait son stock), il
   * recule au quai, charge comme au rang (`loadingAt`), traverse la cour et la main le repose sur
   * la route ; le pion rattrape son horaire sur sa première étape (`caughtUp`). Tout ou rien,
   * comme au rang. Un quai pris : le pion attend au pied du socle `LOADING_WAIT_MS` au plus, puis
   * repart sans séquence. En réduites, un anneau d'encre au `fx_quai`, le pion jamais retenu.
   */
  private tourOf({ cue, since }: (typeof this.touring)[number], now: number): Attempt {
    const building = this.maquettes.pieceOf(cue.siteId);
    const site = this.maquettes.siteOf(cue.siteId);
    const drawn = this.arcs.pieceOf(cue.arcId)?.box;
    const long = this.arcs.truckLength(cue.arcId);
    const step = tourStepOf(
      this.sequences.motion,
      {
        built: building !== null,
        site: site !== null,
        busy:
          quayTaken(this.docked, cue.siteId, now) ||
          this.sequences.playsOn(this.maquettes, cue.siteId),
        drawn: !!drawn && long !== null,
      },
      since,
    );
    if (step === 'nothing') return 'done';
    if (step === 'wait') return 'wait';
    if (step === 'ring') {
      const quay = site?.marker('fx_quai');
      if (site && quay)
        this.standing.rippleAt(site.toBoard(quay), QUAY_RING_METRES * metreOf(site));
      return 'done';
    }
    if (site === null || building === null) return 'wait';
    const inside = (point: Vector3) => {
      const { x, z } = site.toModel(point);
      return (
        x >= site.box.min.x && x <= site.box.max.x && z >= site.box.min.z && z <= site.box.max.z
      );
    };
    if (step !== 'dock') {
      // In file at the socle's foot, from its signal: so long at most.
      if (this.arcs.hold(cue.arcId, inside, step.holdUntil) !== null) this.heldTours.add(cue.arcId);
      return 'wait';
    }
    // The truck itself is read at the quay only: one not landed yet still waits in file.
    if (!drawn || long === null) return 'wait';
    const stop = site.marker('fx_quai');
    const front = site.front('fx_quai');
    if (
      stop === null ||
      front === null ||
      !mayDock(
        this.sequences.room,
        this.seenBig(drawn, LOADING_PX),
        building.box === null || this.seenBig(building.box, LOADING_PX),
      )
    )
      return 'done';
    const foot = this.arcs.hold(cue.arcId, inside, Infinity);
    if (foot === null) return 'done';
    this.heldTours.add(cue.arcId);
    // Out of its rank, where it waited for its stock; or from the road, when it was not seen.
    const stood = cue.from === 'rank' ? this.standing.lastSeen(cue.troopId) : null;
    const rank = site.toModel(stood?.at ?? foot);
    const ahead = stood
      ? stood.at.clone().add(new Vector3(Math.sin(stood.heading), 0, Math.cos(stood.heading)))
      : null;
    const plan = planOf(site, cue.siteId, {
      stop,
      front,
      rank,
      rankFront: ahead ? site.toModel(ahead).sub(rank).setY(0).normalize() : new Vector3(0, 0, 1),
      long,
      crates: cue.crates,
      origin: foot,
      tour: { foot: site.toModel(foot).toArray(), fromRank: stood !== null },
    });
    const { docked, truck, site: quay } = dockedOf(plan, cue.siteId, now, true);
    if (!this.sequences.play(this.arcs, cue.arcId, truck, now)) return 'done';
    this.arcs.hold(cue.arcId, inside, now + truck.ms);
    this.docked.set(cue.arcId, docked);
    if (!this.sequences.play(this.maquettes, cue.siteId, quay, now)) this.undock(now);
    return 'done';
  }

  /**
   * **Ce que ma colonne prend à son point se voit** (#279, `storyboard-prise`) : son pion est
   * retenu au départ, au pied du socle ; un homme va à la caisse et la rapporte à l'épaule, ou deux
   * vont à la porte du site — ils en reviennent chargés (pillage), ou s'effacent dans son noir le
   * temps d'une fumée noire (sabotage). La caisse s'efface au rang, l'étiquette de cargaison prend
   * le relais ; les scellés restent. En réduites, un anneau d'encre sur le site ou la colonne ;
   * rien coupées, hors de vue, ou pour un pion déjà parti.
   * Vrai quand c'est réglé, joué ou non.
   */
  private takeOf({ cue }: (typeof this.takings)[number], now: number): boolean {
    if (takingStepOf(this.sequences.motion) === 'ring') {
      // At reduced motion, a ring of ink on the site, or on the column that took a crate.
      const drawn =
        cue.siteId === undefined
          ? (this.arcs.squads.pieceOf(cue.arcId)?.box ?? this.arcs.boxOf(cue.arcId))
          : this.maquettes.boxOf(cue.siteId);
      if (drawn === null || drawn.isEmpty()) return false;
      const size = drawn.getSize(new Vector3());
      this.standing.rippleAt(
        drawn.getCenter(new Vector3()).setY(drawn.min.y),
        Math.max(size.x, size.z) / 2,
      );
      return true;
    }
    const site = cue.siteId === undefined ? null : this.maquettes.siteOf(cue.siteId);
    if (cue.siteId !== undefined && site === null) return false;
    const inside = (point: Vector3) => {
      if (site === null) return false;
      const { x, z } = site.toModel(point);
      return (
        x >= site.box.min.x && x <= site.box.max.x && z >= site.box.min.z && z <= site.box.max.z
      );
    };
    if (this.arcs.hold(cue.arcId, inside, now + SORTIE_WAIT_MS) === null) return true;
    const squad = this.arcs.squadMen(cue.arcId);
    const box = this.arcs.squads.pieceOf(cue.arcId)?.box ?? null;
    if (squad === null || box === null) return false;
    const letGo = () => {
      this.arcs.letGo(cue.arcId, now);
      return true;
    };
    const building = cue.siteId === undefined ? null : this.maquettes.pieceOf(cue.siteId);
    // A site plays from its socle's size; a crate, as long as the squad stands (`WALK_MIN_PX`).
    if (building?.box && !this.seenBig(building.box, TAKING_PX)) return letGo();
    // The men's own metres: the floor grows them with the distance (ADR 0035 §10).
    const perMetre = box.getSize(new Vector3()).y / MAN_METRES;
    const offset = (man: Vector3, to: Vector3): Trip['to'] => [to.x - man.x, 0, to.z - man.z];
    const [first, second] = squad.men;
    if (first === undefined) return letGo();
    let sequence;
    let perron = null;
    if (cue.act === 'ramassage' || cue.act === 'recherche') {
      // The crate lies a few steps behind the pile, on the way it came (« la pile s'arrête à un pas »).
      const crate = first.clone().addScaledVector(squad.front, -CRATE_STEPS_METRES * perMetre);
      const trip = { part: 'man_0', to: offset(first, crate), perMetre } as const;
      sequence = cue.act === 'ramassage' ? crateTaking(trip) : crateSearch(trip);
    } else if (cue.act === 'pillage' && site !== null && site.crates.length > 0) {
      // Each man takes a crate off the top of the perron's pile, which loses it (storyboard).
      // A man behind the door's front goes round the building: the crate leaves by the door.
      const top = [...site.crates].sort((a, b) => b.at.y - a.at.y);
      const yaw = site.door?.[3] ?? 0;
      const box = {
        minX: site.box.min.x,
        maxX: site.box.max.x,
        minZ: site.box.min.z,
        maxZ: site.box.max.z,
      };
      const building = {
        minX: site.building.min.x,
        maxX: site.building.max.x,
        minZ: site.building.min.z,
        maxZ: site.building.max.z,
      };
      const trips: Trip[] = [first, second].flatMap((man, k) => {
        const crate = top[k]?.at;
        if (man === undefined || crate === undefined) return [];
        const from = site.toModel(man);
        const via = aroundTheFront([from.x, from.z], [crate.x, crate.z], yaw, box, building).map(
          ([x, z]) => offset(man, site.toBoard(new Vector3(x, SOCLE_TOP, z))),
        );
        return [{ part: `man_${k}`, to: offset(man, site.toBoard(crate)), via }];
      });
      const plunder = plunderOf({ trips, perMetre });
      perron = perronOf(
        plunder,
        trips.map((_, k) => top[k]!.name),
      );
      sequence = plunder;
    } else {
      const door = site?.door ?? null;
      if (site === null || door === null) return letGo();
      const [x, , z, yaw] = door;
      const before = (side: number) =>
        site.toBoard(
          new Vector3(
            x + Math.sin(yaw) * DOOR_STEP_METRES + Math.cos(yaw) * side,
            SOCLE_TOP,
            z + Math.cos(yaw) * DOOR_STEP_METRES - Math.sin(yaw) * side,
          ),
        );
      const trips: Trip[] = [{ part: 'man_0', to: offset(first, before(-0.8)) }];
      if (second !== undefined) trips.push({ part: 'man_1', to: offset(second, before(0.8)) });
      if (cue.act === 'pillage') sequence = plunderOf({ trips, perMetre });
      else {
        const sabotage = sabotageOf({ trips, perMetre });
        this.maquettes.blast(cue.siteId!, Date.now() + sabotage.smokeAt);
        sequence = sabotage;
      }
    }
    if (!this.sequences.play(this.arcs.squads, cue.arcId, sequence, now)) return letGo();
    if (perron !== null) this.sequences.play(this.maquettes, cue.siteId!, perron, now);
    this.arcs.hold(cue.arcId, inside, now + sequence.ms);
    return true;
  }

  private undock(now: number): void {
    undock(
      this.docked,
      this.sequences,
      { truck: this.standing, site: this.maquettes, arc: this.arcs },
      now,
    );
    // A tour's truck that played out early, or waited for its quay too long, runs on its road.
    for (const id of toursLetGo(
      this.heldTours,
      (arcId) => this.sequences.playsOn(this.arcs, arcId),
      this.touring,
    )) {
      this.arcs.letGo(id, now);
      this.heldTours.delete(id);
    }
  }

  /** **The doors of a barracks open for its recruits**; a second sortie while they still play
   *  joins the first, on its clock: the door reopens or holds for the newcomer. */
  private passDoors(
    siteId: string,
    shuts: { caserne?: number; remise?: number },
    motors: ReadonlyArray<number>,
    since: number,
    now: number,
  ): void {
    const passing: DoorsPassing = {
      ...(shuts.caserne === undefined ? {} : { caserne: [[0, shuts.caserne]] }),
      ...(shuts.remise === undefined ? {} : { remise: [[0, shuts.remise]] }),
      motors,
    };
    const before = this.doors.get(siteId);
    if (before !== undefined && this.sequences.playsOn(this.maquettes, siteId)) {
      const joined = joinedDoors(before.passing, passing, since - before.since);
      this.sequences.retime(this.maquettes, siteId, barracksDoors(joined));
      this.doors.set(siteId, { since: before.since, passing: joined });
    } else if (this.sequences.play(this.maquettes, siteId, barracksDoors(passing), since, now))
      this.doors.set(siteId, { since, passing });
  }

  /** The instant the board's sun is read at: the forced one (`?instant`), else the cycle's. */
  private boardNow(): number {
    return this.forcedInstant ?? boardInstant(Date.now(), this.dayCycle);
  }

  /** In the eye's field, and at least `px` tall on the 900 px reference window. */
  private seenBig(box: Box3, px: number): boolean {
    this.eyeFrustum.setFromProjectionMatrix(
      this.eyeMatrix.multiplyMatrices(this.eye.projectionMatrix, this.eye.matrixWorldInverse),
    );
    if (!this.eyeFrustum.intersectsBox(box)) return false;
    const size = box.getSize(new Vector3());
    const distance = this.eye.position.distanceTo(box.getCenter(new Vector3()));
    return (Math.max(size.x, size.z) * REFERENCE_PX_PER_UNIT) / Math.max(distance, 1e-6) >= px;
  }

  setMapMotion(motion: MapMotion): void {
    this.invalidate();
    this.ambience.motion = motion;
    this.arcs.motion = motion;
    this.standing.motion = motion;
    this.camps.motion = motion;
    this.veil.motion = motion;
    this.ink.motion = motion;
    this.parachutes.motion = motion;
    this.maquettes.motion = motion;
    this.sequences.motion = motion;
    this.combats.motion = motion;
    this.razes.motion = motion;
    this.ghost.motion = motion;
  }

  /**
   * Le mappage s'applique aussitôt, sans rechargement. Un glisser en cours garde le sien
   * jusqu'au relâchement (règle de controles-camera) : changer de rôle sous les doigts du
   * joueur ferait d'un geste commencé un autre geste.
   */
  setMouseMapping(mapping: MouseMapping): void {
    this.invalidate();
    this.mapping = mapping;
    this.applyMapping();
    this.refreshCursor();
  }

  /** A running drag keeps the mapping it had at press; it resumes on release. */
  private applyMapping(): void {
    if (this.gesture !== null) return;
    const control = (button: MouseButton) => CONTROL_BY_ROLE[this.mapping[button]];
    this.controls.mouseButtons = {
      LEFT: this.spaceHeld ? MOUSE.PAN : control('left'),
      MIDDLE: control('middle'),
      RIGHT: control('right'),
    };
  }

  /**
   * Without this visual feedback, the pan mode is invisible: open hand as soon as space is
   * held, closed hand during the drag. The rest of the time, the system cursor stays the
   * system's.
   */
  private refreshCursor(): void {
    const { style } = this.renderer.domElement;
    if (this.gesture?.panning === true) style.cursor = 'grabbing';
    else if (this.spaceHeld) style.cursor = 'grab';
    else if (this.placing !== null)
      style.cursor =
        this.ghost.spot === null || this.placingRefused ? REFUSED_CURSOR : TROWEL_CURSOR;
    else if (this.held !== null) style.cursor = HOLDING_CURSOR;
    else if (this.aiming) style.cursor = AIM_CURSOR;
    else if (this.hoveredPiece !== null) style.cursor = this.hoveredPiece;
    else style.cursor = '';
  }

  /** The board is in aim: a column is armed and the next right click names its march. */
  setAiming(aiming: boolean): void {
    this.invalidate();
    if (aiming === this.aiming) return;
    this.aiming = aiming;
    this.refreshCursor();
  }

  /** The board says whether the point the ghost holds is refused: the cursor says it too. */
  setPlacingRefused(refused: boolean): void {
    this.invalidate();
    if (refused === this.placingRefused) return;
    this.placingRefused = refused;
    this.ghost.refuse(refused);
    this.refreshCursor();
  }

  /**
   * **The board is holding a building, and the next left click puts it down** (ADR 0029). The
   * ghost follows the pointer anywhere; its magnet, when it has one, makes it leap onto the
   * open-sea coast of the region under the pointer (`nearestCoast`, the file the server refuses
   * with) or onto one of a list of points — the free deposits. What the point is worth is not
   * decided here: the board reads it off `onPlacingAim`, through the placement rule.
   */
  setPlacing(placing: HeldPlacing | null): void {
    this.invalidate();
    if (placing === this.placing) return;
    this.placing = placing;
    this.placingFinger = null;
    this.zones.hold(placing?.reaches ?? []);
    this.basins.wake(placing?.magnet.kind === 'deposits' ? placing.magnet.calls : null);
    this.loadBasins();
    if (placing === null) {
      this.ghost.disarm();
      this.onPlacingAim(null);
      this.refreshCursor();
      return;
    }
    if (placing.magnet.kind === 'coast') this.loadCoast();
    this.ghost.arm(
      placing.sprite,
      (pointer) => this.snapFor(placing.magnet, pointer),
      placing.magnet.kind === 'deposits',
    );
    this.hoverDirty = true;
    this.refreshCursor();
  }

  /**
   * **Dans sa région** (#221) : au-dessus d'une région, le fantôme ne saute que sur sa côte — une
   * région de l'intérieur n'en a pas, et il reste sous le pointeur ; au large, sur la côte la
   * plus proche, de qui qu'elle soit.
   */
  private snapFor(magnet: PlacingMagnet, pointer: LonLat): LonLat {
    if (magnet.kind === 'free') return pointer;
    if (magnet.kind === 'deposits') return depositAim(magnet.calls, pointer).spot;
    if (this.coast === null) return pointer;
    const region = this.regionAtLonLat(pointer)?.id ?? null;
    return nearestCoast(this.coast, pointer, PLACING_SNAP_KM, region)?.lonLat ?? pointer;
  }

  /** Un point posé sur le trait de côte tombe parfois hors du dessin de sa région : la côte la
   *  plus proche la nomme alors. */
  private placingSpotAt(lonLat: LonLat): PlacingSpot {
    const shore = () => {
      const regionId = this.coast && nearestCoast(this.coast, lonLat, COAST_REACH_KM)?.regionId;
      return regionId ? this.regions.identityOf(regionId) : null;
    };
    const region = this.regionAtLonLat(lonLat) ?? shore();
    if (this.coast === null) this.loadCoast();
    return {
      lonLat,
      region,
      coastal:
        this.coast === null
          ? null
          : region !== null && onRegionCoast(this.coast, lonLat, region.id),
      onLand: carriesBuilding(this.routeGrid, this.coast, lonLat),
    };
  }

  /** Where a point of the board falls on the map, in its own CSS pixels. */
  private mapPointOf(lonLat: LonLat): ScreenPoint {
    // ponytail: a point behind the eye mirrors; the board is looked at from above.
    const ndc = this.frame.projectLonLat(lonLat, COUNTRY_THICKNESS).project(this.eye);
    return {
      x: Math.round(((ndc.x + 1) / 2) * this.screenWidth),
      y: Math.round(((1 - ndc.y) / 2) * this.screenHeight),
    };
  }

  /**
   * **The thread of the held building** (#239), told to the board when it changes on screen —
   * at a rendered frame only, so it moves with the aim and the camera, and never at rest.
   */
  private tellThread(): void {
    const spot = this.placing === null ? null : this.ghost.spot;
    let thread: PlacingThread | null = null;
    if (this.placing !== null && spot !== null) {
      const foot = this.mapPointOf(spot);
      const pointer = this.placingFinger ?? {
        x: Math.round(this.pointerScreen.x),
        y: Math.round(this.pointerScreen.y),
      };
      const magnet = this.placing.magnet;
      const target = magnet.kind === 'deposits' ? depositAim(magnet.calls, spot).target : null;
      const long =
        target === null || target.km < 1
          ? null
          : {
              from: foot,
              ...threadPath(
                foot,
                this.mapPointOf(target.call.deposit.lonLat),
                this.screenWidth,
                this.screenHeight,
              ),
              deposit: target.call.deposit.deposit,
              place: this.regions.identityOf(target.call.deposit.regionId)?.name ?? null,
              km: Math.round(target.km),
            };
      const taut =
        Math.hypot(pointer.x - foot.x, pointer.y - foot.y) > TAUT_MIN_PX
          ? { from: pointer, to: foot }
          : null;
      thread = {
        long,
        taut,
        refused: this.placingRefused,
      };
    }
    const said = JSON.stringify(thread);
    if (said === this.threadSaid) return;
    this.threadSaid = said;
    this.onPlacingThread?.(thread);
  }

  private coast: Coast | null = null;
  /** The coast has landed: a rose waiting on it reads itself again (#224). */
  onCoast?: (() => void) | undefined;
  private coastLoading = false;
  /** Après un échec, le prochain essai attend ce délai : la visée le redemande à chaque pas. */
  private coastRetryAt = 0;

  /**
   * La côte de mer ouverte et les régions sans cellule (`public/coast.json`, 0,55 Mo gzip) : la
   * terre de Malte ou du centre de Naples en dépend (#224). Le plateau la demande au repos, après
   * le niveau près (`WorldMap`) ; un geste qui en a besoin avant la demande aussitôt (`groundAt`,
   * `placingSpotAt`). Tant qu'elle n'est pas là le fantôme n'a pas de verdict sur l'eau de la
   * grille (`coastal: null`) ; un échec se retente (`COAST_RETRY_MS`) au prochain point visé.
   */
  loadCoast(): void {
    if (this.coast !== null || this.coastLoading || performance.now() < this.coastRetryAt) return;
    this.coastLoading = true;
    fetch('/coast.json')
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json();
      })
      .then((asset) => {
        const started = performance.now();
        this.coast = decodeCoast(asset, PROJECTION);
        performance.measure('coast.json décodé', { start: started });
        this.onCoast?.();
        // The ports lay their edge on the coast, the socles read the land it gives back (#436).
        this.maquettes.resize();
        this.pins.rebuild();
        this.relayThreads();
        this.standing.display(this.besideSites(this.piles));
        this.loadRaster();
        const held = this.ghost.spot;
        if (this.placing !== null && held !== null) this.onPlacingAim(this.placingSpotAt(held));
        this.hoverDirty = true;
        this.invalidate();
      })
      .catch(() => {
        this.coastRetryAt = performance.now() + COAST_RETRY_MS;
      })
      .finally(() => (this.coastLoading = false));
  }

  private raster: RegionRaster | null = null;
  private rasterLoading = false;
  /** Coast and raster are both here: the squad bar can say U's refusal before the gesture (#295). */
  private onDisbandGround: ((ground: DisbandGround) => void) | undefined;

  /** **The tag fills as the sequence feeds it** (#504): `callback` hears the riders of a carrier
   *  that its boarding has now brought aboard. `undefined` withdraws. */
  watchBoarded(
    callback: ((carrierId: string, riders: ReadonlyArray<string>) => void) | undefined,
  ): void {
    this.onBoarded = callback;
  }

  /**
   * Whoever says U's refusal asks for the raster (Mondiale only: Blitz has no squads, and the
   * 123 Ko would be for nothing). `undefined` withdraws; the callback fires once both files are here.
   */
  watchDisbandGround(callback: ((ground: DisbandGround) => void) | undefined): void {
    this.onDisbandGround = callback;
    if (callback === undefined || this.coast === null) return;
    const ground = this.disbandGround();
    if (ground === null) this.loadRaster();
    else callback(ground);
  }

  /**
   * Le raster des régions et des pays (`public/region-grid.json`, 123 Ko gzip), demandé après la
   * côte : le pays sous un point est ce que `disband` recoupe (#295). Tant qu'il manque (ou
   * après un échec), U reste offert et le serveur tranche.
   */
  private loadRaster(): void {
    if (this.raster !== null || this.rasterLoading || this.onDisbandGround === undefined) return;
    this.rasterLoading = true;
    fetch('/region-grid.json')
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status));
        return response.json();
      })
      .then((asset) => {
        const started = performance.now();
        this.raster = decodeRegionRaster(asset, PROJECTION);
        performance.measure('region-grid.json décodé', { start: started });
        const ground = this.disbandGround();
        if (ground !== null) this.onDisbandGround?.(ground);
      })
      .catch(() => {})
      .finally(() => (this.rasterLoading = false));
  }

  /** **La géographie de la couronne, comme le serveur la lit** (`disbandSpotsAt`) ; `null`
   *  tant que la côte ou le raster manquent. */
  disbandGround(): DisbandGround | null {
    const { coast, raster, routeGrid } = this;
    if (coast === null || raster === null) return null;
    return {
      landAt: (point) => groundOf(routeGrid, coast, point) === 'land',
      hostAt: (point) => regionOf(raster, coast, point)?.country ?? '',
      reached: (from, to, ashore) => reachedAshore(routeGrid, coast, from, to, ashore),
    };
  }

  /**
   * **Une coque accoste-t-elle ici ?** La même lecture que le serveur refuse avec
   * (`coastAtPoint`), sur la même grille et la même côte : ce que la visée offre au clic droit et
   * ce que la mutation accepte sortent d'une seule fonction (ADR 0015, `isLandingShore`). Un port
   * ne la lit pas : il se pose sur la côte de l'atlas (#221).
   */
  coastAt(lonLat: LonLat): boolean {
    if (this.coast === null) this.loadCoast();
    return isLandingShore(this.routeGrid, this.coast, lonLat);
  }

  /** Une route à pied aboutit-elle ici ? La cellule que le serveur lit (`isWalkableCell`). */
  walkableAt(lonLat: LonLat): boolean {
    return isWalkableCell(this.routeGrid, lonLat);
  }

  /** **L'eau ouverte de la grille avant la côte** : une coque n'y a pas de verdict, la côte est
   *  demandée tout de suite (#224). */
  coastPendingAt(lonLat: LonLat): boolean {
    if (this.coast !== null || !isOpenWaterCell(this.routeGrid, lonLat)) return false;
    this.loadCoast();
    return true;
  }

  /** Le sol que le dessin lit (piles, maquettes) : il ne réclame pas la côte, il l'attend. */
  landAt(lonLat: LonLat): boolean {
    return groundOf(this.routeGrid, this.coast, lonLat) === 'land';
  }

  /**
   * Terre, mer ou lac, comme le serveur le lit avec `groundAtPoint` (`groundOf`, #224) : la
   * grille, puis la côte de l'atlas une fois `coast.json` arrivé. Un geste qui tombe sur l'eau de
   * la grille avant elle la demande tout de suite, sans attendre le repos (`loadCoast`).
   */
  groundAt(lonLat: LonLat): Ground {
    const ground = groundOf(this.routeGrid, this.coast, lonLat);
    if (this.coast === null && ground === 'sea') this.loadCoast();
    return ground;
  }

  /**
   * **How a thread leaves or reaches a runway or a quay** (#129): a plane takes the axis of its
   * airfield in the sense it is going, a hull leaves seaward and arrives along the shore.
   */
  private endOf(
    medium: Medium,
    which: 'start' | 'end',
    at: Vector3,
    hint: readonly [number, number],
  ): readonly [number, number] | null {
    // Moored off its site (#269, #270), it goes on the way its sequence ends, or comes in by it.
    const moored = this.mooredEnds.get(endKey(at));
    if (moored !== undefined) {
      const length = Math.hypot(moored[0], moored[1]);
      const way = [moored[0] / length, moored[1] / length] as const;
      return which === 'start' || medium === 'air' ? way : [-way[0], -way[1]];
    }
    if (medium === 'air') {
      const axis = this.maquettes.runwayAt(at.x, at.z);
      if (axis === null) return null;
      return axis[0] * hint[0] + axis[1] * hint[1] >= 0 ? axis : [-axis[0], -axis[1]];
    }
    if (medium !== 'sea') return null;
    const seaward = this.seawardOf(
      this.frame.lonLatAt(at.x + this.frame.centerX, at.z + this.frame.centerY),
    );
    if (seaward === null) return null;
    if (which === 'start') return seaward;
    const shore: readonly [number, number] = [-seaward[1], seaward[0]];
    return shore[0] * hint[0] + shore[1] * hint[1] >= 0 ? shore : [-shore[0], -shore[1]];
  }

  /**
   * **The sea a port at a board point faces** (#436): the normal of `coast.json`'s line and the line
   * itself once it has landed; before it, or far from it, toward the water alone (`seawardOf`).
   */
  private seaFrontOf(x: number, z: number): SeaFront | null {
    const lonLat = this.frame.lonLatAt(x + this.frame.centerX, z + this.frame.centerY);
    const facing =
      this.coast === null ? null : coastFacing(this.coast, lonLat, PORT_COAST_KM, PORT_NEAR_KM);
    if (facing === null) {
      const seaward = this.seawardOf(lonLat);
      return seaward === null ? null : { seaward, line: null };
    }
    // The board is the sheet, moved: a direction on one is a direction on the other.
    const line = this.frame.projectLonLat(facing.lonLat);
    return { seaward: facing.seaward, line: [line.x, line.z] };
  }

  /** **Toward the water from a point on a shore**, a unit vector on the board — `null` inland, or
   *  out at sea: a pile there has no land side (`formationOf`). */
  private seawardOf(lonLat: LonLat): readonly [number, number] | null {
    const point = this.frame.projectLonLat(lonLat);
    // The pile is drawn at the troops' size: its blocks reach as far as that, and so does the probe.
    const reach = SHORE_REACH * pieceScale.size;
    let [x, z] = [0, 0];
    let wet = 0;
    for (let k = 0; k < SHORE_PROBES; k++) {
      const angle = (2 * Math.PI * k) / SHORE_PROBES;
      const [dx, dz] = [Math.sin(angle), Math.cos(angle)];
      const probe = this.frame.lonLatAt(
        point.x + dx * reach + this.frame.centerX,
        point.z + dz * reach + this.frame.centerY,
      );
      if (this.landAt(probe)) continue;
      wet++;
      x += dx;
      z += dz;
    }
    const length = Math.hypot(x, z);
    return wet === 0 || wet === SHORE_PROBES || length === 0 ? null : [x / length, z / length];
  }

  /**
   * How many board units one pixel holds at this distance. Marks, dashes and pawns use it
   * to keep their screen size: it is the only measure linking a drawn size to a perceived
   * one, and it beats an eyeballed factor.
   */
  private unitsPerPixel(distance: number): number {
    return (2 * Math.tan((this.camera.fov * Math.PI) / 360) * distance) / this.screenHeight;
  }

  private stepEndAt(t: number): number {
    const step = REPLAY_STEPS.find((each) => t < stepBounds(each).end);
    return step === undefined ? REPLAY_MS : stepBounds(step).end;
  }

  /** A journey that also turns the eye; at once when motion is not full. */
  private travel(
    arrival: Vector3,
    orientation: Vector3,
    distance: number,
    durationMs: number,
  ): void {
    if (this.ambience.motion !== 'full') {
      this.journey = null;
      this.controls.target.copy(arrival);
      this.camera.position.copy(arrival).addScaledVector(orientation, distance);
      this.hoverDirty = true;
      this.postponeRest();
      return;
    }
    this.journey = {
      departure: this.controls.target.clone(),
      arrival: arrival.clone(),
      fromOrientation: this.camera.position.clone().sub(this.controls.target).normalize(),
      orientation,
      departureDistance: this.camera.position.distanceTo(this.controls.target),
      arrivalDistance: distance,
      startMs: performance.now(),
      durationMs,
    };
  }

  /** The replay's clock runs to `until`; the frame shown follows the motion setting. */
  private advanceReplay(now: number): void {
    const replay = this.replay;
    if (replay === null) return;
    // Cut motion shows the account at once: the replay is over as soon as it begins.
    replay.t =
      this.ambience.motion === 'off'
        ? REPLAY_MS
        : Math.min(replay.until, Math.max(replay.t, replay.t + now - replay.clock));
    replay.clock = now;
    const frame = replayAt(replay.view, replay.t, this.ambience.motion);
    const ended = replay.t >= REPLAY_MS;
    if (frame.step !== replay.step || ended !== replay.ended) {
      replay.step = frame.step;
      replay.ended = ended;
      replay.onStep(frame.step, ended);
    }
    // Cut motion holds the wreck, as the combats on the map do (#324).
    replay.scene.final = this.ambience.motion === 'off';
    replay.scene.show(frame, now / 1000, this.ambience.motion !== 'full');
    // Frames are due while it plays, and while a hull burns at full motion; held, it is still.
    if (replay.t < replay.until || (this.ambience.motion === 'full' && replay.scene.smoking))
      this.invalidate();
  }

  /** A combat on the map is a replay's stage grown by the figurines' floor, like a pile of its
   *  longest piece (#324). */
  private readonly combatScaleAt = (at: Vector3, span: number, floorSpan: number): number =>
    REPLAY_STAGE * troopScale(this.camera.position.distanceTo(at), span, floorSpan);

  /** What the replay and the combats on the map cover: the board there would show the after. */
  private get veils(): ReadonlyArray<{ readonly center: Vector3; readonly reach: number }> {
    return this.replay === null ? this.combats.veils : [this.replay, ...this.combats.veils];
  }

  private veiled(at: Vector3, veils = this.veils): boolean {
    return veils.some((veil) => at.distanceTo(veil.center) < veil.reach);
  }

  /** What stands at the point would stand inside the replay — or a combat played on the map
   *  (#272), its return pawn (`walkHome`) included: piles, blocks, passing pawns. Its thread
   *  and the pins there are veiled before the pins are laid out (`loop`). */
  private clearReplayGround(): void {
    const veils = this.veils;
    const covered = (at: Vector3) => this.veiled(at, veils);
    // A pawn a combat hid shows again once its scene is gone; a replay's, when it is left.
    for (const pawn of this.replayHidden)
      if (!covered(pawn.position)) {
        pawn.visible = true;
        this.replayHidden.delete(pawn);
      }
    if (veils.length === 0) return;
    for (const object of veiledPiles(this.standing.group.children, veils, this.combats.batteries))
      object.visible = false;
    for (const object of this.camps.group.children)
      if (covered(object.position)) object.visible = false;
    for (const pawn of this.arcs.pawns)
      if (pawn.visible && covered(pawn.position)) {
        pawn.visible = false;
        this.replayHidden.add(pawn);
      }
  }

  /** A mast's label is DOM, not scene: it goes by its place on screen, inside the scene's reach. */
  private outsideReplay(
    projections: ReadonlyArray<LabelProjection>,
    distance: number,
  ): ReadonlyArray<LabelProjection> {
    const veils = this.veils.map((veil) => {
      const center = veil.center.clone().project(this.eye);
      return {
        x: ((center.x + 1) / 2) * this.screenWidth,
        y: ((1 - center.y) / 2) * this.screenHeight,
        radius: veil.reach / this.unitsPerPixel(distance),
      };
    });
    if (veils.length === 0) return projections;
    return projections.map((label) =>
      label.visible &&
      veils.some((veil) => Math.hypot(label.x - veil.x, label.y - veil.y) < veil.radius)
        ? { ...label, visible: false }
        : label,
    );
  }

  private postponeRest(): void {
    if (this.restTimer !== null) clearTimeout(this.restTimer);
    this.restTimer = setTimeout(() => {
      this.restTimer = null;
      if (this.pins.settle()) this.invalidate();
      for (const listener of this.firstRestListeners) listener();
      for (const listener of this.restListeners) listener();
    }, CAMERA_REST_MS);
  }

  /**
   * The first hand takes the camera, and we do not fight the player: a journey stops where it
   * is. The opening descent lands instead (#750), or the board would hang between the world and
   * the nation, at a distance nobody chose.
   */
  private yieldJourney(): void {
    const journey = this.journey;
    this.journey = null;
    if (journey?.descends !== true) return;
    this.controls.target.copy(journey.arrival);
    this.camera.position
      .copy(journey.arrival)
      .addScaledVector(journey.orientation, journey.arrivalDistance);
    this.hoverDirty = true;
    this.postponeRest();
  }

  private animateJourney(): void {
    if (this.journey === null) return;
    this.invalidate();
    const duration = this.journey.durationMs ?? JOURNEY_MS;
    const elapsed = performance.now() - this.journey.startMs;
    // A descent waits for its hour where it is, and a journey of no length is over at once.
    const share = elapsed >= duration ? 1 : Math.max(0, elapsed / duration);
    const eased = this.journey.ease?.(share) ?? share * share * (3 - 2 * share);

    this.controls.target.copy(this.journey.departure).lerp(this.journey.arrival, eased);
    const distance = this.journey.descends
      ? descentDistance(this.journey.departureDistance, this.journey.arrivalDistance, eased)
      : this.journey.departureDistance +
        (this.journey.arrivalDistance - this.journey.departureDistance) * eased;
    const orientation = this.journey.fromOrientation
      ? this.journey.fromOrientation.clone().lerp(this.journey.orientation, eased).normalize()
      : this.journey.orientation;
    this.camera.position.copy(this.controls.target).addScaledVector(orientation, distance);
    // A journey moves the camera without going through OrbitControls, so no `change` event
    // fires: the hover has to be invalidated by hand.
    this.hoverDirty = true;

    if (share === 1) {
      if (this.journey.maxDistanceAtEnd !== undefined) {
        this.controls.maxDistance = this.journey.maxDistanceAtEnd;
      }
      this.journey = null;
      this.postponeRest();
    }
  }

  private restoreDefaultZoom(): void {
    const currentDistance = this.camera.position.distanceTo(this.controls.target);
    // The orbit's clamp leaves a float of noise past the ceiling: not a distance to travel back.
    if (currentDistance <= DEFAULT_MAX_DISTANCE + 1e-3) {
      this.controls.maxDistance = DEFAULT_MAX_DISTANCE;
      return;
    }
    if (this.ambience.motion !== 'full') {
      const orientation = this.camera.position.clone().sub(this.controls.target).normalize();
      this.camera.position
        .copy(this.controls.target)
        .addScaledVector(orientation, DEFAULT_MAX_DISTANCE);
      this.controls.maxDistance = DEFAULT_MAX_DISTANCE;
      this.hoverDirty = true;
      this.postponeRest();
      return;
    }
    this.journey = {
      departure: this.controls.target.clone(),
      arrival: this.controls.target.clone(),
      orientation: this.camera.position.clone().sub(this.controls.target).normalize(),
      departureDistance: currentDistance,
      arrivalDistance: DEFAULT_MAX_DISTANCE,
      maxDistanceAtEnd: DEFAULT_MAX_DISTANCE,
      startMs: performance.now(),
    };
  }

  private updateHover(): void {
    this.ray.setFromCamera(this.pointer, this.syncEye());
    /** **The pointer's rest, (-2, -2), is off the screen but not off the board**: tilted and
     *  close, a ray cast outside the frame still lands on a country, and the dock would announce
     *  a hover nobody made — on a phone, from the first frame. */
    const onScreen = Math.abs(this.pointer.x) <= 1 && Math.abs(this.pointer.y) <= 1;
    /** **A finger has no hover** (#189): under it, the country is only read for a tap. Cast at
     *  every frame of a pinch, the ray through every coast cost the phone a second in nine. */
    const hit = onScreen && (!this.fingerOnBoard || this.regionTapped) ? this.landUnderRay() : null;
    const touched = hit?.country;
    const pointing =
      onScreen && !this.fingerOnBoard && this.gesture === null && this.placing === null;
    const pin = pointing ? this.pinUnder(this.pointer) : null;
    const under = pointing ? (this.pieceUnder()?.id ?? null) : null;
    const label = under === null ? null : this.standing.labelOfPile(under);
    this.pins.hover(pin?.kind === 'pin' ? pin.id : null);
    // Hovered, a cluster opens its sheet; another piece under the pointer closes it.
    if (pin?.kind === 'cluster') this.openCluster(pin);
    else if (pin !== null) this.closeCluster();
    if (label !== this.hoveredLabel) {
      this.hoveredLabel = label;
      this.onPieceHover?.(label);
    }

    // The piece stands in front of its region: the region is not what the pointer is on.
    if (!this.fingerOnBoard || this.regionTapped) {
      this.regionTapped = false;
      this.updateRegionHover(label === null && pin === null ? (hit?.point ?? null) : null);
    }

    const take = !this.fingerOnBoard && onScreen ? this.pieceToTake() : null;
    const piece =
      take !== null ||
      this.pileOfPin(pin) !== null ||
      (under !== null && this.movementToTake()?.labelId === under)
        ? PIECE_CURSOR
        : label !== null || pin !== null
          ? 'pointer'
          : null;
    const hoveredPile =
      this.held !== null || take === null || take.carried === true ? null : take.pileId;
    if (hoveredPile !== this.hoveredPile) {
      this.hoveredPile = hoveredPile;
      this.refreshRings();
    }
    if (piece !== this.hoveredPiece) {
      this.hoveredPiece = piece;
      this.refreshCursor();
    }
    if (this.held !== null) {
      const ground = onScreen && !this.fingerOnBoard ? this.sheetPoint() : null;
      this.standing.carryTo(ground ?? null);
      this.heldGround = ground ?? null;
    }

    const arc = this.fingerOnBoard || !onScreen ? null : this.arcs.hover(this.ray);
    if (arc !== this.hoveredArc) {
      this.hoveredArc = arc;
      this.onArcHover(arc);
    }

    /** The ghost follows over the water too, so the ray is given the sea back — the hover above
     *  only wanted the land. It has just walked the arcs, hence the second aim rather than the
     *  hit already in hand. */
    if (this.placing !== null) {
      const before = this.ghost.spot;
      this.ray.setFromCamera(this.pointer, this.syncEye());
      const board = onScreen ? this.sheetPoint() : null;
      this.ghost.aimAt(
        board === null ? null : board.x + this.frame.centerX,
        board === null ? null : board.z + this.frame.centerY,
      );
      const after = this.ghost.spot;
      if (after !== null && after !== before) {
        if (before === null) this.refreshCursor();
        this.onPlacingAim(this.placingSpotAt(after));
      }
    }

    this.hovered = touched ?? null;
    const adm0 =
      this.fingerOnBoard || label !== null || pin !== null
        ? null
        : (this.hovered?.userData.adm0 ?? null);
    if (adm0 !== this.hoveredCountry) {
      this.hoveredCountry = adm0;
      this.onCountryHover(adm0);
    }
  }

  /** Region hover only exists once the layer has faded in on screen, never at sea. */
  private updateRegionHover(point: Vector3 | null): void {
    let region: HoveredRegion | null = null;
    if (point !== null && this.regions.isActive) {
      region = this.regions.hover(point.x + this.frame.centerX, point.z + this.frame.centerY);
    } else {
      this.regions.clearHover();
    }
    // Compared by id, never by name: two countries own a "Córdoba", and a pointer sliding
    // from one to the other must announce the second.
    if ((region?.id ?? null) !== this.hoveredRegion) {
      this.hoveredRegion = region?.id ?? null;
      this.onRegionHover(region);
    }
  }

  private lightCountries(): void {
    for (const mesh of this.countries) {
      const isHovered = mesh === this.hovered && !this.fingerOnBoard;
      const isSelected = mesh.userData.adm0 === this.selection;
      /** **Its own ink, lit**: a warm glow added to France's blue turned it grey under the
       *  pointer, and Japan's purple brown — the lift keeps the family (palette des nations). */
      const lift = isSelected ? SELECTED_LIFT : isHovered ? HOVERED_LIFT : 0;
      mesh.material.emissive.copy(mesh.material.color).multiplyScalar(lift);
    }
  }

  /**
   * **La cible reste sur le monde, retenue sans à-coup** (#187) : passée le bord du plateau, elle
   * revient chaque tour d'une part de ce qui dépasse — un glisser au-delà sent une résistance, pas
   * un mur. L'œil suit la cible : ni la pente ni la distance ne bougent. Hors animations actives :
   * d'un coup, comme tout mouvement de caméra.
   */
  private holdTargetOnBoard(): void {
    const target = this.controls.target;
    const rate = this.ambience.motion !== 'full' ? 1 : BOARD_HOLD_RATE;
    const dx = boardHoldOf(target.x, this.frame.width / 2, rate);
    const dz = boardHoldOf(target.z, this.frame.height / 2, rate);
    if (dx === 0 && dz === 0) return;
    target.x += dx;
    target.z += dz;
    this.camera.position.x += dx;
    this.camera.position.z += dz;
  }

  private loop = (): void => {
    this.animation = requestAnimationFrame(this.loop);
    const start = performance.now();
    this.meter.beat(start);
    const drawn = this.renderer.info.render.frame;
    this.step();
    const { frame, calls, triangles } = this.renderer.info.render;
    if (frame !== drawn) this.meter.frame(performance.now() - start, calls, triangles);
  };

  /** **Ce que la carte coûte** (`?mesure`, `frame-meter.ts`) depuis la lecture d'avant. */
  frameReading(): FrameReading {
    return this.meter.read(performance.now());
  }

  private step(): void {
    this.animateJourney();
    // Held orbit (a pile carried, the lasso): the map must not slide under the hand.
    if (this.journey === null && !this.orbitHeld) this.holdTargetOnBoard();
    this.controls.maxPolarAngle = steepestTiltAt(
      this.camera.position.distanceTo(this.controls.target),
    );
    this.controls.update();
    this.syncEye();
    if (this.hoverDirty) {
      // Le survol change ce qui s'allume.
      this.invalidate();
      this.hoverDirty = false;
      this.updateHover();
    }
    // Le pion porté suit la main : à chaque image. Un fil qui coule ou un anneau qui bat n'en
    // demande qu'au pas de `flowPace`.
    if (
      this.ink.active ||
      this.parachutes.active ||
      this.airdrops.active ||
      this.masts.swapping ||
      this.maquettes.settling ||
      this.sequences.active ||
      this.walks.length > 0 ||
      this.combats.active ||
      this.razes.active ||
      this.pins.active ||
      this.moorings.active ||
      this.planks.length > 0 ||
      this.hullBoardings.active ||
      this.debarkations.length > 0 ||
      this.gangplanks.active ||
      this.hoists.active ||
      this.barges.active ||
      this.unloading.length > 0 ||
      this.standing.isCarrying ||
      (this.aimRibbon.isFlowing && this.ambience.motion !== 'off') ||
      this.veil.fading ||
      this.sweepMoving(performance.now())
    )
      this.invalidate();
    const now = performance.now();
    this.advanceReplay(now);
    if (this.journey !== null) {
      const { arrival, arrivalDistance } = this.journey;
      this.onReportsLift?.((point) =>
        stampStays(
          this.frame.projectLonLat(point, COUNTRY_THICKNESS).distanceTo(arrival),
          arrivalDistance,
        ),
      );
    }
    if (this.combats.advance(now, this.combatScaleAt)) this.demand.whole();
    this.razes.advance(now);
    if (this.held !== null && this.rest.due(now)) this.tellRest();
    if (this.ambience.advance(now)) this.demand.request();
    // Un fil affiché coule (tirets, pion qui marche), un anneau bat : une image complète au pas
    // du mouvement, 30 par seconde en actif, 10 en réduit. Onglet caché : rien que le remué.
    const flowing = this.arcs.isFlowing || this.standing.ringing || this.camps.ringing;
    const flowPace = flowPaceOf(this.ambience.motion, this.touch);
    const reason = this.demand.due(
      now,
      document.hidden ? Number.POSITIVE_INFINITY : flowing ? flowPace : HEARTBEAT_MS,
    );
    if (reason === null) return;
    // Close in too: a lamp that already casts does not draw what is out of frame or not shown
    // at this distance, and the first zoom compiled it (13 programs, a frame of 230 to 330 ms
    // at the cloud bench, opening at the default distance where the lamp casts).
    if (reason === 'heartbeat' && this.programsStale) this.warmPrograms();
    const whole = reason !== 'ambient';
    this.ambience.frame();
    // The sun crosses a few degrees a minute at most: the heartbeat is enough, no frame is ever
    // asked for the sky alone, and cut motion keeps it — nothing about it is an animation.
    const distance = this.camera.position.distanceTo(this.controls.target);
    setNearFloor(distance);
    const looked = this.controls.target;
    const instant = this.boardNow();
    const lookedAt = this.frame.lonLatAt(
      looked.x + this.frame.centerX,
      looked.z + this.frame.centerY,
    );
    // The moon lights the pieces and the sheet from where one looks; the band of night
    // (`NightSky`'s veil) tells who sleeps where, per pixel, at every distance (#198).
    const sun = sunLightAt(instant, lookedAt);
    const night = nightOfAltitude(sun.altitude);
    this.night.apply(instant, night);
    if (whole)
      this.night.veil(
        distance > REGIONS_GONE_DISTANCE || !this.fullDayInView(subsolarPoint(instant)),
      );
    // Only on whole frames: the shadow map is redrawn with them, and must fall from the same lamp.
    if (whole) this.lamp.shine(sun, night);
    this.lightCountries();

    // At zoom, the stroke hierarchy flips ink: country borders darken while regions appear
    // beneath. The coast is the one fat stroke, a ribbon with a pixel floor.
    const yaw = cameraYaw(this.camera.position, this.controls.target);
    this.eyeFrustum.setFromProjectionMatrix(
      this.eyeMatrix.multiplyMatrices(this.eye.projectionMatrix, this.eye.matrixWorldInverse),
    );
    this.arcs.animate(this.camera, this.unitsPerPixel(distance), yaw, this.eyeFrustum);
    this.ink.animate(now, this.unitsPerPixel(distance));
    this.combats.scaleInk(this.unitsPerPixel(distance), this.screenHeight);
    this.parachutes.animate(now, this.unitsPerPixel(distance));
    this.airdrops.animate(now);
    // Vingt-cinq kilomètres ne se lisent pas depuis l'orbite : le cercle de contact se retire
    // plutôt que de se poser en point sur le mât qu'il entoure.
    this.reach.animate(this.unitsPerPixel(distance));
    this.zones.animate(now, this.ambience.motion, this.unitsPerPixel(distance));
    this.ghost.orient(this.camera.position);
    this.tellThread();
    this.tellZoneLabels();
    this.sweepWave.animate(now);
    this.basins.animate(now);
    this.tellSweep(now);
    // The maquettes first: a garrison stands at its maquette's foot as drawn this frame.
    this.sequences.step(now);
    this.maquettes.orient(this.camera.position, this.replay, Date.now());
    const pilesMoved = this.standing.orient(this.camera.position);
    // A pile that never stands (a view gone, its pin far away) does not keep its recruits waiting.
    this.sorties = this.sorties.filter(
      (sortie) => !this.walkOutOf(sortie, now) && now - sortie.since < SORTIE_WAIT_MS,
    );
    this.deployments = this.deployments.filter(
      (deployment) => !this.deployOf(deployment, now) && now - deployment.since < SORTIE_WAIT_MS,
    );
    this.siteWays = this.siteWays.filter(
      (way) => !this.siteWayOf(way, now) && now - way.since < SORTIE_WAIT_MS,
    );
    for (const promotion of this.standing.takePromotions()) {
      // Promoted to the mole's post, it is hauled there: its lines wait for that (#500).
      if (this.sequences.motion === 'full') this.moorings.pending(promotion.id, now);
      this.hauls.push({ promotion, since: now });
    }
    this.hauls = this.hauls.filter(
      (haul) => !this.haulOf(haul, now) && now - haul.since < SORTIE_WAIT_MS,
    );
    this.airfields.purge(now);
    this.loadings = stillWaiting(this.loadings, now, (loading) => this.loadOf(loading, now));
    this.touring = stillWaiting(this.touring, now, (tour) => this.tourOf(tour, now));
    this.takings = this.takings.filter(
      (taking) => !this.takeOf(taking, now) && now - taking.since < SORTIE_WAIT_MS,
    );
    this.undock(now);
    // After every order of this frame has said where the hulls are bound: the hawsers follow.
    if (whole) {
      this.moorings.update(now, this.unitsPerPixel(distance));
      this.gangplanks.update(now, this.unitsPerPixel(distance), night);
      this.hoists.update(now, this.unitsPerPixel(distance), night);
      this.barges.update(now, night);
    }
    this.hullBoardings.step(now);
    this.clearUnloaded(now);
    this.boardings = this.boardings.filter((boarding) => {
      if (this.boardOf(boarding, now)) return false;
      if (now - boarding.since < SORTIE_WAIT_MS) return true;
      for (const id of boarding.boards ?? []) this.standing.unboard(id);
      this.feedPlane(boarding.cue);
      return false;
    });
    // A plank stays while its plane's door is open, and is taken in once its sequence is over.
    this.planks = this.planks.filter(({ mesh, plank, since, ms, lift }) => {
      const t = now - since;
      mesh.place(t < ms ? plank(t) : null, lift);
      if (t < ms) return true;
      mesh.dispose();
      return false;
    });
    this.landings = this.landings.filter(
      (landing) => !this.landOf(landing, now) && now - landing.since < SORTIE_WAIT_MS,
    );
    this.debarkations = this.debarkations.filter(
      (landing) =>
        !(landing.cue.ground === 'quay'
          ? this.landAtQuay(landing, now)
          : this.landOnBeach(landing, now)) && now - landing.since < SORTIE_WAIT_MS,
    );
    this.dispersions = this.dispersions.filter(
      (dispersion) => !this.disperseOf(dispersion, now) && now - dispersion.since < SORTIE_WAIT_MS,
    );
    this.inkDue = this.inkDue.filter(({ at, run }) => {
      if (now < at) return true;
      run();
      this.invalidate();
      return false;
    });
    // A walk ends with its copy — taken in hand, motion changed, out of the field —, unless its
    // pile went to its pin on the way: the pin walks on (décision de Pierre du 23/10).
    this.walks = this.walks.filter(
      ({ id, pileId, walk, since }) =>
        now - since < walk.ms &&
        this.sequences.motion === 'full' &&
        this.held?.pileId !== pileId &&
        (this.sequences.playsOn(this.standing, id) || this.standing.placeOf(id) === null),
    );
    this.pins.walk(
      this.walks.flatMap(({ pileId, alone, walk, since }) => {
        // A squad's pin walks with its first man.
        const pose = walk.at(now - since);
        const travel = (pose.root ?? pose.man_0)?.travel;
        return travel ? [{ id: pileId, alone, travel: new Vector3(...travel) }] : [];
      }),
    );
    const ribbon = aimRibbonOf({
      kept: this.aimKept,
      route: this.aimRoute,
      reading: this.standing.reading,
      verdict: this.verdict,
    });
    this.aimRibbon.show(ribbon.points, ribbon.tone);
    this.tourInk.animate(this.unitsPerPixel(distance), this.screenHeight);
    this.aimRibbon.animate(
      this.unitsPerPixel(distance),
      this.screenHeight,
      (now - this.lastFrame) / 1000,
      this.ambience.motion !== 'off',
    );
    this.lastFrame = now;
    this.veil.step(now);
    this.camps.orient(this.camera.position, yaw);
    this.masts.orient(this.camera.position, distance, this.screenHeight, this.camera.fov, night);
    this.pins.hold(this.held?.pileId ?? null, this.held === null ? null : this.heldGround);
    const veils = this.veils;
    this.pins.veil(veils.length === 0 ? null : (at) => this.veiled(at, veils));
    this.arcs.veil(
      veils.length === 0
        ? null
        : (from) => this.veiled(this.frame.projectLonLat(from, COUNTRY_THICKNESS), veils),
    );
    this.pins.layout(
      this.eye,
      this.screenWidth,
      this.screenHeight,
      this.arcs.headPositions,
      this.arcs.aheadPositions,
      this.camera.position,
    );
    const contactSpots = this.contactRings.layout(
      this.eye,
      this.screenWidth,
      this.screenHeight,
      this.unitsPerPixel(distance),
      this.replay !== null,
      night,
      (emit) => {
        this.standing.lights(emit);
        this.maquettes.lights(emit);
        this.pins.discs(emit, this.unitsPerPixel(distance));
      },
    );
    this.clearReplayGround();
    // A thread's frame moved no piece but a pawn on its road, or a pile that let its own go: the
    // shadows of the frame before stand.
    this.renderer.shadowMap.needsUpdate =
      whole && (reason !== 'flow' || this.arcs.marching || pilesMoved);
    const shadowed = this.lamp.follow(this.controls.target, distance);
    const pieces = [
      this.standing.group,
      this.maquettes.group,
      this.camps.group,
      this.arcs.group,
      this.airdrops.group,
    ];
    if (this.replay) pieces.push(this.replay.scene.object);
    pieces.push(this.combats.group, this.razes.group);
    if (shadowed && whole) for (const root of pieces) castShadows(root);
    if (whole) {
      // Warm by the same night as the halos, shadows or not: a piece must not keep a stale glow.
      // A shot lights the night (#332); cut motion holds the final pose, where nobody fires.
      const shot = this.replay?.scene.brightestFlash() ?? null;
      if (night > 0 || this.warmed > 0) {
        // The scenes swell with their own shots.
        for (const root of pieces)
          if (root !== this.combats.group && root !== this.razes.group)
            warmPieces(root, night, root === this.replay?.scene.object ? (shot?.strength ?? 0) : 0);
        this.combats.warm(night);
      }
      this.warmed = night;
      if (night > 0.004) {
        this.halos.begin();
        const lit = (at: Vector3, radius: number, near: number) => this.halos.add(at, radius, near);
        this.standing.lights(lit);
        this.maquettes.lights(lit);
        this.maquettes.runwayLights(lit);
        this.combats.lights(lit);
        this.razes.lights(lit);
        this.pins.lights(lit, this.unitsPerPixel(distance));
        this.masts.lights(lit);
        const flare = brightest([
          ...this.combats.flashes(),
          ...(this.replay && shot ? [{ ...shot, reach: this.replay.reach }] : []),
        ]);
        if (flare !== null) this.halos.flare(flare);
        this.halos.end(night);
      } else this.halos.hide();
    }
    this.regions.animate(distance, this.unitsPerPixel(distance));
    this.sea?.fade(distance);
    const borders = this.sheet.borders.material;
    borders.opacity =
      COUNTRY_BORDER_REST +
      (COUNTRY_BORDER_MAX - COUNTRY_BORDER_REST) *
        Math.min(
          1,
          Math.max(
            0,
            (REGIONS_GONE_DISTANCE - distance) / (REGIONS_GONE_DISTANCE - REGIONS_FULL_DISTANCE),
          ),
        );
    borders.dashSize = COUNTRY_DASH_PX * this.unitsPerPixel(distance);
    borders.gapSize = COUNTRY_GAP_PX * this.unitsPerPixel(distance);
    this.sheet.coast.material.linewidth = coastWidthPx(this.unitsPerPixel(distance));
    this.rivers.fade(distance);
    const detail = this.nearLevel === null ? 'far' : levelAt(this.detail, distance);
    if (detail !== this.detail) {
      this.detail = detail;
      showLevel(this.sheet, detail === 'near' ? this.nearLevel! : this.farLevel);
      this.regions.showLines(detail);
      this.rivers.show(detail);
    }

    this.renderer.render(this.scene, this.eye);
    // The ambience only steps shader uniforms: the labels stand where the last whole frame put them.
    if (!whole) return;
    const projections = this.labels.project(
      this.eye,
      this.screenWidth,
      this.screenHeight,
      this.arcs.headPositions,
      this.camera.position,
    );
    this.arcs.tell(projections);
    this.onLabels(this.outsideReplay(projections, distance));
    this.onContacts(contactSpots);
    this.onScale(this.unitsPerPixel(distance) * KM_PER_UNIT);
    this.onReportsFrame?.();
    // An arrow at the edge would lead out of a replay the veil does not let one leave.
    this.onEdges(
      this.replay === null
        ? projections
        : projections.map((projection) => ({ ...projection, atEdge: false })),
    );
    if (this.drawnListeners.size === 0) return;
    const told = [...this.drawnListeners];
    this.drawnListeners.clear();
    for (const listener of told) listener();
  }
}

/** The working point `nameSpots` projects each city and river spot with, every image. */
const NAME_POINT = new Vector3();
/** The working point for the rim of a sea's disc (`nameSpots`). */
const SEA_RIM = new Vector3();

/** Where the decor's names may go (`nameSpots`), in the layer's pixels. */
export type NameSpots = {
  readonly cities: ReadonlyArray<{
    readonly x: number;
    readonly y: number;
    readonly name: string;
    readonly capital: boolean;
  }>;
  readonly rivers: ReadonlyArray<{
    readonly name: string;
    readonly spots: ReadonlyArray<{
      readonly x: number;
      readonly y: number;
      readonly angle: number;
      readonly length: number;
    }>;
  }>;
  /** Each spot with the diameter on the screen of the disc that fits in the sea there. */
  readonly seas: ReadonlyArray<{
    readonly name: string;
    readonly spots: ReadonlyArray<{
      readonly x: number;
      readonly y: number;
      readonly diameter: number;
    }>;
  }>;
  readonly pins: readonly Rect[];
  /** The night where one looks, 0 to 1, as the pieces were last warmed by. */
  readonly night: number;
};

/** The screen's edge, eight points a side, in device coordinates (`fullDayInView`). */
const SCREEN_EDGE: ReadonlyArray<readonly [number, number]> = Array.from(
  { length: 8 },
  (_, k) => -1 + k / 4,
).flatMap((t) => [[t, -1] as const, [1, t] as const, [-t, 1] as const, [-1, -t] as const]);
const BOARD_PLANE = new Plane(new Vector3(0, 1, 0), 0);

const DESK_PIXEL_RATIO = 2;
/** **Au doigt, un pixel et demi par point** (#189) : un téléphone à 3 dessinait la carte en
 *  780×1688 avec MSAA ×4, 1,3 million de pixels à chaque image pour un écran qu'on tient à
 *  bout de bras. À 1,5, 44 % de pixels en moins ; les étiquettes, en HTML, restent nettes, le
 *  trait de côte et les courbes de niveau s'adoucissent à peine. @a-mesurer : le gain réel se lit
 *  au GPU d'un vrai téléphone, que le banc n'a pas. */
const TOUCH_PIXEL_RATIO = 1.5;
/** **Au doigt, une carte d'ombres de 1024** (#199, choix de Pierre du 21/10) : 24 Mo de moins
 *  (couleur et profondeur) pour une ombre portée un peu plus pâle et plus floue, sur un écran
 *  qu'on tient à bout de bras. @a-mesurer */
const TOUCH_SHADOW_MAP = 1024;
const FOG_NEAR = 460;
const FOG_FAR = 950;

/** Une marge au-dessus du plancher : la molette s'arrête rarement pile sur `minDistance`. */
const ZOOM_FLOOR_SLACK = 1.15;

type Journey = {
  readonly departure: Vector3;
  readonly arrival: Vector3;
  readonly orientation: Vector3;
  readonly departureDistance: number;
  readonly arrivalDistance: number;
  readonly maxDistanceAtEnd?: number;
  readonly startMs: number;
  /** The eye turns from this one to `orientation` on the way; it keeps `orientation` without. */
  readonly fromOrientation?: Vector3;
  readonly durationMs?: number;
  /** The share of the way at each share of the time; the usual smooth step without. */
  readonly ease?: (share: number) => number;
  /** The opening descent (`descend`): closer by ratio, and landed by the first hand. */
  readonly descends?: true;
};

type Replay = {
  readonly view: ReplayView;
  readonly scene: ReplayScene;
  /** Where the camera was before the first replay: where `stopReplay` takes it back. */
  readonly saved: { readonly target: Vector3; readonly position: Vector3 };
  readonly center: Vector3;
  readonly reach: number;
  /** Milliseconds into the replay, and the moment it runs to. */
  t: number;
  until: number;
  clock: number;
  step: ReplayStep | null;
  ended: boolean;
  readonly onStep: (step: ReplayStep, ended: boolean) => void;
};

/** The eye's elevation over a replay, and its least distance: the figurines full (`nearWeight`),
 *  nearer as its stage is drawn smaller. */
const REPLAY_ELEVATION = (40 * Math.PI) / 180;
const REPLAY_MIN_DISTANCE = 5 * DRAWN_SHARE;

/**
 * Frees one scene node's GPU resources. A material's texture is only released when the
 * material declares owning it: sprite maps come from a module-level cache shared with the
 * next engine, and disposing one here would blank the sprites on the following map.
 */
function disposeNode(node: Object3D): void {
  const holder = node as Partial<Mesh>;
  holder.geometry?.dispose();
  const material = holder.material;
  if (material === undefined) return;
  for (const single of Array.isArray(material) ? material : [material]) {
    if (single.userData.ownsMap === true) {
      (single as MeshStandardMaterial).map?.dispose();
    }
    single.dispose();
  }
}
