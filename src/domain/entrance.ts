import type { MapMotion } from './map-motion';

/**
 * **The entrance to the board, as one passage** (#750, #751, #752). A veil covers the page the
 * player leaves, holds while the board loads under it, lifts once the map is drawn, and the HUD
 * comes in last. Before it, four pieces each kept their own clock — the ceremony, a black loading
 * screen, a curtain that rose blind, a half-second camera jump — and none waited for the map.
 *
 * Everything here is counted in milliseconds: until the veil is lifted, from its start; after,
 * from the lift.
 */

/** How the player came: the lobby's launch, a seat resumed from the home page, or anything else
 *  that lands on the board's address (a reload, a link, a notification). */
export type EntranceKind = 'launch' | 'resume' | 'direct';

/** The camera's opening shot, played from the lift: `back` times farther than its framing, then
 *  down to it. */
export type Shot = {
  readonly back: number;
  readonly delayMs: number;
  readonly durationMs: number;
  readonly ease: (share: number) => number;
};

export type Entrance = {
  /** The veil is opaque: the page under it may change. */
  readonly coveredAtMs: number;
  /** The veil holds at least this long, however fast the board loads: its card is to be read. */
  readonly holdMs: number;
  /** The veil's fade. */
  readonly liftMs: number;
  readonly shot: Shot | null;
  /** When the HUD starts to come in, from the lift. */
  readonly hudAtMs: number;
};

/** The HUD's own entrance, last fade included (`entrance.css`, `data-entry`). */
export const HUD_ENTER_MS = 460;

/**
 * How long the HUD's entrance waits for the image that shows it before it is counted anyway: a
 * hidden tab draws none, and the passage is to end there too.
 * @a-mesurer a second, well over a slow image and short for a tab nobody looks at
 */
export const IMAGE_BOUND_MS = 1000;

/**
 * How long the veil waits for the board once it covers the page, before lifting on whatever there
 * is: no player is kept behind it by a map that will not come.
 * @a-mesurer a slow line's atlas (1.8 MB) and the engine's first image, with a margin
 */
export const READY_BOUND_MS = 12_000;

/**
 * How long a map on screen waits for its regions' colours and its near level before it calls
 * itself drawn: both are loaded ahead by the page the player comes from, and a direct arrival on
 * a slow line had rather see the far level than a veil.
 * @a-mesurer the near level's 1.8 MB on a line of some megabits; to adjust on the preprod
 */
export const DRESS_BOUND_MS = 2500;

/**
 * **A descent reads even when each instant comes closer by the same ratio**, not by the same
 * distance: halfway in time from 300 to 60 is 134, not 180. `eased` is the share of the way,
 * 0 to 1.
 */
export const descentDistance = (from: number, to: number, eased: number): number =>
  from * (to / from) ** eased;

/** The launch's descent: it leaves slowly, under a veil still fading, and lands softly. */
export const launchEase = (share: number): number => 1 - (1 - share ** 1.5) ** 3;

/** `cubic-bezier(.2, .8, .2, 1)`, the paper's ease-out (`--ease-out`), for what JavaScript plays. */
export function paperEase(share: number): number {
  if (share <= 0) return 0;
  if (share >= 1) return 1;
  const along = (t: number, p1: number, p2: number) =>
    3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t ** 2 * p2 + t ** 3;
  // The curve's x only grows with t: a bisection finds it, and never leaves [0, 1].
  let low = 0;
  let high = 1;
  for (let step = 0; step < 24; step++) {
    const middle = (low + high) / 2;
    if (along(middle, 0.2, 0.2) < share) low = middle;
    else high = middle;
  }
  return along((low + high) / 2, 0.8, 1);
}

/**
 * The launch keeps its ceremony (`EntranceVeil`): seal, flash, black, title. The title holds
 * until the map is ready, and then the camera comes down from the world to the nation.
 * @a-mesurer the mock-up's durations (interface review of 29/11); to validate on the preprod
 */
const LAUNCH: Entrance = {
  coveredAtMs: 1700,
  holdMs: 3400,
  liftMs: 700,
  shot: { back: 5, delayMs: 350, durationMs: 2200, ease: launchEase },
  hudAtMs: 350 + 2200 - 380,
};

/**
 * A resumed seat: the front page lifts, a card names the nation, and the map settles from a
 * quarter farther than its framing.
 * @a-mesurer the mock-up's durations (interface review of 29/11); to validate on the preprod
 */
const RESUME: Entrance = {
  coveredAtMs: 440,
  holdMs: 750,
  liftMs: 520,
  shot: { back: 1.25, delayMs: 0, durationMs: 1150, ease: paperEase },
  hudAtMs: 480,
};

/**
 * A direct arrival has nothing to leave: covered from the first image, lifted as soon as the map
 * is drawn, on a camera already in place.
 * @a-mesurer no mock-up for this one: the resume's lift, the HUD shortly after it starts
 */
const DIRECT: Entrance = { coveredAtMs: 0, holdMs: 0, liftMs: 520, shot: null, hudAtMs: 200 };

const ENTRANCES: Readonly<Record<EntranceKind, Entrance>> = {
  launch: LAUNCH,
  resume: RESUME,
  direct: DIRECT,
};

/**
 * The passage a player gets, by how they came and their motion setting. Reduced keeps the fades
 * and drops the shot; cut drops the fades too. The holds stay: they are reading time.
 */
export function entranceOf(kind: EntranceKind, motion: MapMotion): Entrance {
  const full = ENTRANCES[kind];
  if (motion === 'full') return full;
  if (motion === 'reduced') return { ...full, shot: null, hudAtMs: DIRECT.hudAtMs };
  return { ...full, shot: null, liftMs: 0, hudAtMs: 0 };
}

/** What an entrance cut short comes down to: no shot, and the HUD as on a direct arrival. */
export const withoutShot = (entrance: Entrance): Entrance =>
  entrance.shot === null
    ? entrance
    : { ...entrance, shot: null, hudAtMs: Math.min(entrance.hudAtMs, DIRECT.hudAtMs) };
