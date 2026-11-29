import { useSyncExternalStore } from 'react';
import {
  HUD_ENTER_MS,
  IMAGE_BOUND_MS,
  READY_BOUND_MS,
  entranceOf,
  withoutShot,
  type Entrance,
  type Shot,
} from '@/domain/entrance';
import { mapMotionNow } from './mapMotion';

/**
 * **The entrance to the board, kept above the pages** (#751): the veil that plays it lives at the
 * root, and the page that starts it is gone before it ends. One passage at a time, and it ends by
 * itself: every wait in it is bounded.
 */

/** What the veil shows while it holds, as the page that starts the passage knows it. */
export type EntranceCard =
  | {
      readonly kind: 'launch';
      readonly region: string;
      readonly pace: string;
      readonly players: number;
    }
  | {
      readonly kind: 'resume';
      /** The nation's flag as a CSS image, `null` without one. */
      readonly flag: string | null;
      readonly name: string;
      readonly seed: string;
      readonly sum: string | null;
    }
  | { readonly kind: 'direct' };

export type EntranceState = {
  readonly card: EntranceCard;
  /**
   * `covering` — the veil comes over the page the player leaves;
   * `held` — opaque, the board loads under it;
   * `lifting` — it fades over the drawn map;
   * `shown` — it is gone, the camera's shot and the HUD's entrance finish.
   */
  readonly phase: 'covering' | 'held' | 'lifting' | 'shown';
  readonly hud: 'held' | 'entering';
  /** What the camera plays from the lift; `null`, it stands on its framing. */
  readonly shot: Shot | null;
  readonly liftMs: number;
  /** « passer » was pressed: what is left of the ceremony and of the shot is dropped. */
  readonly skipped: boolean;
};

/**
 * What the passage waits for, apart from what `EntranceState` shows. Each is a fact a timer or a
 * caller states once: no clock is compared, so a timer that fires a hair early strands nobody.
 */
type Waits = {
  readonly plan: Entrance;
  covered: (() => void) | null;
  /** The card was shown long enough to be read. */
  read: boolean;
  drawn: boolean;
  /** The board has no shot to play: a Blitz, a camera that opened on its framing, a bound passed. */
  still: boolean;
  holds: number;
  hudIn: boolean;
};

let state: EntranceState | null = null;
let waits: Waits | null = null;
const timers = new Set<ReturnType<typeof setTimeout>>();
const subscribers = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
}

export const entranceNow = (): EntranceState | null => state;

export const useEntrance = (): EntranceState | null => useSyncExternalStore(subscribe, entranceNow);

const entering = (): boolean => state !== null;

/** Whether a passage is under way, for what only waits for its end: it renders twice, not at
 *  each phase. */
export const useEntering = (): boolean => useSyncExternalStore(subscribe, entering);

/** **The HUD reads the passage on the root** (#752), as it reads the motion setting: windows and
 *  docks are portals, and a class on the shell would not reach them. */
function set(next: EntranceState | null): void {
  state = next;
  if (next === null) delete document.documentElement.dataset.entry;
  else document.documentElement.dataset.entry = next.hud;
  for (const subscriber of subscribers) subscriber();
}

function after(ms: number, run: () => void): void {
  const timer = setTimeout(() => {
    timers.delete(timer);
    run();
  }, ms);
  timers.add(timer);
}

/**
 * Starts a passage, unless one is under way: the first holds until it ends. `onCovered` is told
 * once, when the veil hides the page — the moment to change it for the board.
 */
export function beginEntrance(card: EntranceCard, onCovered?: () => void): void {
  if (state !== null) return;
  const plan = entranceOf(card.kind, mapMotionNow());
  waits = {
    plan,
    covered: onCovered ?? null,
    read: plan.holdMs === 0,
    drawn: false,
    still: false,
    holds: 0,
    hudIn: false,
  };
  set({ card, phase: 'covering', hud: 'held', shot: null, liftMs: plan.liftMs, skipped: false });
  if (plan.coveredAtMs === 0) cover();
  else after(plan.coveredAtMs, cover);
  if (plan.holdMs > 0) {
    after(plan.holdMs, () => {
      if (waits === null) return;
      waits.read = true;
      liftWhenReady();
    });
  }
}

function cover(): void {
  if (state?.phase !== 'covering' || waits === null) return;
  set({ ...state, phase: 'held' });
  const tell = waits.covered;
  waits.covered = null;
  tell?.();
  after(READY_BOUND_MS, () => {
    if (waits === null) return;
    waits.drawn = true;
    waits.still = true;
    waits.holds = 0;
    liftWhenReady();
  });
  liftWhenReady();
}

/** How far back the board is to open for the shot to come: 1, on its framing, when none will. */
export function plannedBack(): number {
  if (state === null || waits === null || state.skipped || waits.still) return 1;
  if (state.phase !== 'covering' && state.phase !== 'held') return 1;
  return waits.plan.shot?.back ?? 1;
}

/** The map is drawn under the veil; `motionless` when it has no descent to play. */
export function boardReady(motionless: boolean): void {
  if (waits === null) return;
  waits.drawn = true;
  waits.still ||= motionless;
  liftWhenReady();
}

/** A part of the board asks the veil to wait for it; the function it gets back releases it. */
export function holdEntrance(): () => void {
  const asked = waits;
  if (asked === null || (state?.phase !== 'covering' && state?.phase !== 'held')) return () => {};
  asked.holds += 1;
  let released = false;
  return () => {
    // A release that comes after its passage (a cleanup, a bound passed) frees nothing of the next.
    if (released || waits !== asked) return;
    released = true;
    asked.holds = Math.max(0, asked.holds - 1);
    liftWhenReady();
  };
}

function liftWhenReady(): void {
  if (state?.phase !== 'held' || waits === null) return;
  if (!waits.drawn || !waits.read || waits.holds > 0) return;
  const played = waits.still || state.skipped ? withoutShot(waits.plan) : waits.plan;
  set({ ...state, phase: 'lifting', shot: played.shot });
  after(played.liftMs, () => {
    if (state?.phase !== 'lifting') return;
    set({ ...state, phase: 'shown' });
    endWhenDone();
  });
  after(played.hudAtMs, enterHud);
}

function enterHud(): void {
  if (state === null || state.hud === 'entering') return;
  set({ ...state, hud: 'entering' });
  afterImage(() =>
    after(HUD_ENTER_MS, () => {
      if (waits === null) return;
      waits.hudIn = true;
      endWhenDone();
    }),
  );
}

/**
 * The sheet plays the HUD's entrance from the first image that shows it, and a board busy
 * dressing its pieces holds that image back: counted from here, the entrance would be cut short
 * and its pieces would jump into place. Two frames say the image is on screen; the bound says so
 * where none is drawn.
 */
function afterImage(run: () => void): void {
  const asked = waits;
  let told = false;
  const tell = () => {
    if (told || waits !== asked) return;
    told = true;
    run();
  };
  requestAnimationFrame(() => requestAnimationFrame(tell));
  after(IMAGE_BOUND_MS, tell);
}

function endWhenDone(): void {
  if (state?.phase === 'shown' && waits?.hudIn === true) dismissEntrance();
}

/** « passer »: before the lift, what is left of the ceremony goes and the board opens on its
 *  framing; after it, the shot lands and the HUD comes in now. */
export function skipEntrance(): void {
  if (state === null || waits === null || state.skipped) return;
  if (state.phase === 'covering' || state.phase === 'held') {
    waits.read = true;
    set({ ...state, skipped: true });
    cover();
    liftWhenReady();
    return;
  }
  set({ ...state, skipped: true, shot: null });
  enterHud();
}

/** The player's hand is on the board: the shot lands and the HUD comes in. Under the veil it
 *  skips nothing — a key pressed there is not « passer ». */
export function handOnBoard(): void {
  if (state?.phase === 'lifting' || state?.phase === 'shown') skipEntrance();
}

/** The passage is over, or the board will not come (an error, a stale seat, another page). */
export function dismissEntrance(): void {
  for (const timer of timers) clearTimeout(timer);
  timers.clear();
  waits = null;
  if (state !== null) set(null);
}
