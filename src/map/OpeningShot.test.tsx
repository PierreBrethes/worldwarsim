// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  beginEntrance,
  boardReady,
  dismissEntrance,
  skipEntrance,
  type EntranceCard,
} from '@/data/entrance';
import { paperEase } from '@/domain/entrance';
import type { MapEngine } from './engine';
import { OpeningShot } from './OpeningShot';

/** **The camera's shot as the entrance lifts** (#750), on the real store and a fake engine. */
const RESUME: EntranceCard = {
  kind: 'resume',
  flag: null,
  name: 'France',
  seed: 'Mondiale · jour 1 sur 7',
  sum: null,
};

function mounted() {
  const engine = { descend: vi.fn(), land: vi.fn() };
  render(<OpeningShot engine={engine as unknown as MapEngine} />);
  return engine;
}

/** The veil lifts on a drawn board: `still` when its camera was not held back. */
const lift = (still: boolean) =>
  act(() => {
    vi.advanceTimersByTime(750);
    boardReady(still);
  });

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});

afterEach(() => {
  cleanup();
  dismissEntrance();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('OpeningShot', () => {
  it('leaves the camera alone under the veil', () => {
    act(() => beginEntrance(RESUME, () => {}));
    const engine = mounted();
    act(() => vi.advanceTimersByTime(600));
    expect(engine.descend).not.toHaveBeenCalled();
    expect(engine.land).not.toHaveBeenCalled();
  });

  it('plays the planned descent once, as the veil lifts', () => {
    act(() => beginEntrance(RESUME, () => {}));
    const engine = mounted();
    lift(false);
    expect(engine.descend).toHaveBeenCalledTimes(1);
    expect(engine.descend).toHaveBeenCalledWith(1150, 0, paperEase);
    // The veil gone and the HUD coming in change nothing for the camera.
    act(() => vi.advanceTimersByTime(700));
    expect(engine.descend).toHaveBeenCalledTimes(1);
    expect(engine.land).not.toHaveBeenCalled();
  });

  it('puts the camera on its framing when the passage plans no shot', () => {
    act(() => beginEntrance(RESUME, () => {}));
    const engine = mounted();
    lift(true);
    expect(engine.land).toHaveBeenCalledTimes(1);
    expect(engine.descend).not.toHaveBeenCalled();
  });

  it('lands a descent in flight when the rest is skipped', () => {
    act(() => beginEntrance(RESUME, () => {}));
    const engine = mounted();
    lift(false);
    act(() => skipEntrance());
    expect(engine.land).toHaveBeenCalledTimes(1);
  });

  it('does nothing when no entrance plays', () => {
    const engine = mounted();
    act(() => vi.advanceTimersByTime(1000));
    expect(engine.descend).not.toHaveBeenCalled();
    expect(engine.land).not.toHaveBeenCalled();
  });
});
