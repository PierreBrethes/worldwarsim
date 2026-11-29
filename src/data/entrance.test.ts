// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HUD_ENTER_MS, IMAGE_BOUND_MS, READY_BOUND_MS, entranceOf } from '@/domain/entrance';
import { setMapMotionSetting } from './mapMotion';
import {
  beginEntrance,
  boardReady,
  dismissEntrance,
  entranceNow,
  handOnBoard,
  holdEntrance,
  plannedBack,
  skipEntrance,
  type EntranceCard,
} from './entrance';

const LAUNCH: EntranceCard = { kind: 'launch', region: 'le monde', pace: '7 jours', players: 4 };
const RESUME: EntranceCard = {
  kind: 'resume',
  flag: null,
  name: 'France',
  seed: 'Mondiale · jour 1 sur 7',
  sum: 'fin dans 6 j 23 h',
};
const DIRECT: EntranceCard = { kind: 'direct' };

let reduced = false;
const hud = () => document.documentElement.dataset.entry;

beforeEach(() => {
  vi.useFakeTimers();
  reduced = false;
  localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  // An image at once, so that the passages below keep the plan's own times.
  vi.stubGlobal('requestAnimationFrame', (frame: () => void) => (frame(), 0));
});

afterEach(() => {
  dismissEntrance();
  setMapMotionSetting('auto');
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a launch', () => {
  it('covers the lobby, asks for the board once covered, and holds its title until 3.4 s', () => {
    const toBoard = vi.fn();
    beginEntrance(LAUNCH, toBoard);
    expect(entranceNow()?.phase).toBe('covering');
    expect(hud()).toBe('held');

    vi.advanceTimersByTime(1699);
    expect(toBoard).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(toBoard).toHaveBeenCalledTimes(1);
    expect(entranceNow()?.phase).toBe('held');

    // The board is drawn early: the title still holds.
    boardReady(false);
    vi.advanceTimersByTime(1000);
    expect(entranceNow()?.phase).toBe('held');
    vi.advanceTimersByTime(700);
    expect(entranceNow()?.phase).toBe('lifting');
    expect(entranceNow()?.shot).toMatchObject({ back: 5, durationMs: 2200, delayMs: 350 });
  });

  it('holds past 3.4 s for a board that is not drawn yet, then lifts when it is', () => {
    beginEntrance(LAUNCH, () => {});
    vi.advanceTimersByTime(6000);
    expect(entranceNow()?.phase).toBe('held');
    boardReady(false);
    expect(entranceNow()?.phase).toBe('lifting');
  });

  it('brings the HUD in before the descent lands, then ends', () => {
    beginEntrance(LAUNCH, () => {});
    vi.advanceTimersByTime(3400);
    boardReady(false);
    const { liftMs, hudAtMs } = entranceOf('launch', 'full');

    vi.advanceTimersByTime(liftMs);
    expect(entranceNow()?.phase).toBe('shown');
    expect(hud()).toBe('held');

    vi.advanceTimersByTime(hudAtMs - liftMs);
    expect(hud()).toBe('entering');
    vi.advanceTimersByTime(HUD_ENTER_MS);
    expect(entranceNow()).toBeNull();
    expect(hud()).toBeUndefined();
  });

  it('plays no shot on a board that has none to play, and brings the HUD in with the lift', () => {
    beginEntrance(LAUNCH, () => {});
    vi.advanceTimersByTime(3400);
    boardReady(true);
    expect(entranceNow()?.shot).toBeNull();
    vi.advanceTimersByTime(entranceOf('direct', 'full').hudAtMs);
    expect(hud()).toBe('entering');
  });
});

describe('a resumed seat', () => {
  it('shows its card 0.75 s at least and settles from a quarter farther', () => {
    const toBoard = vi.fn();
    beginEntrance(RESUME, toBoard);
    vi.advanceTimersByTime(440);
    expect(toBoard).toHaveBeenCalledTimes(1);
    expect(plannedBack()).toBe(1.25);
    boardReady(false);
    expect(entranceNow()?.phase).toBe('held');
    vi.advanceTimersByTime(310);
    expect(entranceNow()?.phase).toBe('lifting');
    vi.advanceTimersByTime(480);
    expect(hud()).toBe('entering');
  });

  it('follows the motion setting: reduced keeps the fades and drops the shot', () => {
    reduced = true;
    beginEntrance(RESUME, () => {});
    expect(plannedBack()).toBe(1);
    vi.advanceTimersByTime(750);
    boardReady(false);
    expect(entranceNow()).toMatchObject({ phase: 'lifting', shot: null, liftMs: 520 });
  });

  it('cut motion takes the veil away at once', () => {
    setMapMotionSetting('off');
    beginEntrance(RESUME, () => {});
    vi.advanceTimersByTime(750);
    boardReady(false);
    expect(entranceNow()?.liftMs).toBe(0);
    vi.advanceTimersByTime(0);
    expect(entranceNow()?.phase).toBe('shown');
    expect(hud()).toBe('entering');
  });
});

describe('a direct arrival', () => {
  it('is covered from the start and lifts as soon as the board is drawn', () => {
    beginEntrance(DIRECT);
    expect(entranceNow()?.phase).toBe('held');
    expect(plannedBack()).toBe(1);
    boardReady(false);
    expect(entranceNow()).toMatchObject({ phase: 'lifting', shot: null });
  });

  it('gives way to nothing: a passage under way is not started again', () => {
    beginEntrance(RESUME, () => {});
    beginEntrance(DIRECT);
    expect(entranceNow()?.card.kind).toBe('resume');
  });
});

describe('what holds the veil', () => {
  it('waits for a part of the board that asked, then lifts', () => {
    beginEntrance(DIRECT);
    const release = holdEntrance();
    boardReady(false);
    expect(entranceNow()?.phase).toBe('held');
    release();
    expect(entranceNow()?.phase).toBe('lifting');
  });

  it('never keeps the player behind it: past its bound it lifts on what there is, without a shot', () => {
    beginEntrance(RESUME, () => {});
    holdEntrance();
    vi.advanceTimersByTime(440 + READY_BOUND_MS - 1);
    expect(entranceNow()?.phase).toBe('held');
    vi.advanceTimersByTime(1);
    expect(entranceNow()).toMatchObject({ phase: 'lifting', shot: null });
    expect(plannedBack()).toBe(1);
  });

  it('is gone at once when dismissed, HUD free', () => {
    const toBoard = vi.fn();
    beginEntrance(LAUNCH, toBoard);
    dismissEntrance();
    expect(entranceNow()).toBeNull();
    expect(hud()).toBeUndefined();
    vi.advanceTimersByTime(10_000);
    expect(toBoard).not.toHaveBeenCalled();
  });
});

describe('a hand on the board', () => {
  it('lands the shot and brings the HUD in', () => {
    beginEntrance(RESUME, () => {});
    vi.advanceTimersByTime(750);
    boardReady(false);
    vi.advanceTimersByTime(100);
    handOnBoard();
    expect(entranceNow()).toMatchObject({ shot: null, skipped: true });
    expect(hud()).toBe('entering');
  });

  it('skips nothing under the veil: a key pressed there is not « passer »', () => {
    beginEntrance(LAUNCH, () => {});
    vi.advanceTimersByTime(2000);
    handOnBoard();
    expect(entranceNow()).toMatchObject({ phase: 'held', skipped: false });
    expect(plannedBack()).toBe(5);
  });
});

describe('« passer »', () => {
  it('during the ceremony: covered at once, no hold, no shot', () => {
    const toBoard = vi.fn();
    beginEntrance(LAUNCH, toBoard);
    vi.advanceTimersByTime(400);
    skipEntrance();
    expect(toBoard).toHaveBeenCalledTimes(1);
    expect(entranceNow()).toMatchObject({ phase: 'held', skipped: true });
    expect(plannedBack()).toBe(1);
    boardReady(false);
    expect(entranceNow()).toMatchObject({ phase: 'lifting', shot: null });
    // The cover's own timer, still pending when skipped, asks for the board only once.
    vi.advanceTimersByTime(5000);
    expect(toBoard).toHaveBeenCalledTimes(1);
  });

  it('during the descent: the shot is dropped and the HUD comes in now', () => {
    beginEntrance(LAUNCH, () => {});
    vi.advanceTimersByTime(3400);
    boardReady(false);
    vi.advanceTimersByTime(900);
    expect(hud()).toBe('held');
    skipEntrance();
    expect(entranceNow()).toMatchObject({ shot: null, skipped: true });
    expect(hud()).toBe('entering');
    vi.advanceTimersByTime(HUD_ENTER_MS);
    expect(entranceNow()).toBeNull();
  });
});

/**
 * **The sheet draws the HUD's entrance from the first image that shows it** (#752), and a board
 * busy dressing its pieces holds that image back: counted from the moment it is written, the
 * entrance would be cut short and its pieces would jump into place.
 */
describe('the end of the HUD’s entrance', () => {
  let frames: Array<() => void> = [];
  const image = () => {
    const due = frames;
    frames = [];
    for (const frame of due) frame();
  };

  beforeEach(() => {
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (frame: () => void) => frames.push(frame));
  });

  const untilTheHudEnters = () => {
    beginEntrance(DIRECT);
    boardReady(true);
    vi.advanceTimersByTime(entranceOf('direct', 'full').hudAtMs);
    expect(hud()).toBe('entering');
  };

  it('is counted from the image that shows it, however late that image is', () => {
    untilTheHudEnters();
    vi.advanceTimersByTime(HUD_ENTER_MS + 300);
    expect(hud()).toBe('entering');

    // The image that holds the change, then the one after it: the first is now on screen.
    image();
    image();
    vi.advanceTimersByTime(HUD_ENTER_MS - 1);
    expect(hud()).toBe('entering');
    vi.advanceTimersByTime(1);
    expect(entranceNow()).toBeNull();
  });

  it('does not wait for an image that never comes: a hidden tab draws none', () => {
    untilTheHudEnters();
    vi.advanceTimersByTime(IMAGE_BOUND_MS + HUD_ENTER_MS);
    expect(entranceNow()).toBeNull();
  });

  it('owes nothing to the images of a passage dismissed meanwhile', () => {
    untilTheHudEnters();
    dismissEntrance();
    beginEntrance(DIRECT);
    image();
    image();
    vi.advanceTimersByTime(HUD_ENTER_MS);

    // The next passage counts its own entrance: its veil gone, its HUD is still coming in.
    boardReady(true);
    vi.advanceTimersByTime(entranceOf('direct', 'full').liftMs);
    expect(entranceNow()?.phase).toBe('shown');
    image();
    image();
    vi.advanceTimersByTime(HUD_ENTER_MS);
    expect(entranceNow()).toBeNull();
  });
});
