// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beginEntrance, dismissEntrance, entranceNow, type EntranceCard } from '@/data/entrance';
import type { MapEngine } from './engine';
import { useBoardOpening } from './useBoardOpening';

/**
 * **The board's opening, on the map's side** (#750): the camera is put, not sent, until the board
 * is shown, and the entrance is told at the first whole image of a dressed map. The store is the
 * real one; the engine is a fake that says what it was asked.
 */
const RESUME: EntranceCard = {
  kind: 'resume',
  flag: null,
  name: 'France',
  seed: 'Mondiale · jour 1 sur 7',
  sum: null,
};
const PARIS = { ids: [], places: [[2, 49]] as const, distance: 60 };

function fakeEngine(heldBack = true) {
  let drawn: (() => void) | null = null;
  const off = vi.fn(() => {
    drawn = null;
  });
  return {
    engine: {
      openOn: vi.fn((..._asked: Array<unknown>) => heldBack),
      whenDrawn: vi.fn((listener: () => void) => {
        drawn = listener;
        return off;
      }),
    },
    draw: () => drawn?.(),
    off,
  };
}

type Given = { dressed: boolean; covered: boolean; still: boolean };
const mount = (engine: unknown, given: Partial<Given> = {}) =>
  renderHook((props: Given) => useBoardOpening(engine as MapEngine, props), {
    initialProps: { dressed: false, covered: false, still: false, ...given },
  });

/** A resumed seat, its card read: the veil only waits for the board. */
function resumed(): void {
  beginEntrance(RESUME, () => {});
  vi.advanceTimersByTime(750);
}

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

describe('a focus before the board is shown', () => {
  it('puts the camera, held back by what the entrance plans', () => {
    resumed();
    const { engine } = fakeEngine();
    const { result } = mount(engine);
    expect(result.current(PARIS)).toBe(true);
    expect(engine.openOn).toHaveBeenCalledWith([], [[2, 49]], 0, 60, undefined, 1.25);
  });

  it('puts it on its framing when no entrance plays', () => {
    const { engine } = fakeEngine(false);
    const { result } = mount(engine);
    expect(result.current(PARIS)).toBe(true);
    expect(engine.openOn.mock.calls[0]?.[5]).toBe(1);
  });

  it('never holds a Blitz back: its frame is the whole board already', () => {
    resumed();
    const { engine } = fakeEngine(false);
    const { result } = mount(engine, { still: true });
    result.current(PARIS);
    expect(engine.openOn.mock.calls[0]?.[5]).toBe(1);
  });

  it('is nobody’s to put without an engine', () => {
    const { result } = mount(null);
    expect(result.current(PARIS)).toBe(false);
  });
});

describe('the first whole image of a dressed map', () => {
  it('is not waited for before the map is dressed', () => {
    const { engine } = fakeEngine();
    mount(engine);
    expect(engine.whenDrawn).not.toHaveBeenCalled();
  });

  it('tells the entrance, which plays the descent the camera was held back for', () => {
    resumed();
    const { engine, draw } = fakeEngine(true);
    const { result, rerender } = mount(engine);
    result.current(PARIS);
    rerender({ dressed: true, covered: false, still: false });
    expect(entranceNow()?.phase).toBe('held');
    draw();
    expect(entranceNow()).toMatchObject({ phase: 'lifting', shot: { back: 1.25 } });
  });

  it('says there is nothing to play when the camera opened on its framing', () => {
    resumed();
    const { engine, draw } = fakeEngine(false);
    const { result, rerender } = mount(engine);
    result.current(PARIS);
    rerender({ dressed: true, covered: false, still: false });
    draw();
    expect(entranceNow()).toMatchObject({ phase: 'lifting', shot: null });
  });

  it('says so too when no focus ever came', () => {
    resumed();
    const { engine, draw } = fakeEngine(true);
    mount(engine, { dressed: true });
    draw();
    expect(entranceNow()).toMatchObject({ phase: 'lifting', shot: null });
  });

  it('is not waited for under a sheet that covers the map: no image is drawn there', () => {
    resumed();
    const { engine } = fakeEngine(false);
    mount(engine, { dressed: true, covered: true });
    expect(engine.whenDrawn).not.toHaveBeenCalled();
    expect(entranceNow()?.phase).toBe('lifting');
  });

  it('stops listening when the map goes', () => {
    const { engine, off } = fakeEngine();
    const { unmount } = mount(engine, { dressed: true });
    unmount();
    expect(off).toHaveBeenCalled();
  });
});

describe('a focus once the board is shown', () => {
  const shownBoard = () => {
    const fake = fakeEngine(false);
    const hook = mount(fake.engine, { dressed: true });
    fake.draw();
    return { ...fake, ...hook };
  };

  it('is a journey again: the hook leaves it to the caller', () => {
    const { engine, result } = shownBoard();
    expect(result.current(PARIS)).toBe(false);
    expect(engine.openOn).not.toHaveBeenCalled();
  });

  it('asks for no other image when a sheet comes and goes', () => {
    const { engine, rerender } = shownBoard();
    rerender({ dressed: true, covered: true, still: false });
    rerender({ dressed: true, covered: false, still: false });
    expect(engine.whenDrawn).toHaveBeenCalledTimes(1);
  });

  it('is still put while a veil holds over a board that is ready', () => {
    const { engine, result } = shownBoard();
    beginEntrance(RESUME, () => {});
    vi.advanceTimersByTime(440);
    expect(entranceNow()?.phase).toBe('held');
    expect(result.current(PARIS)).toBe(true);
    expect(engine.openOn).toHaveBeenCalledTimes(1);
  });
});

describe('the map while the entrance plays', () => {
  const map = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'WorldMap.tsx'), 'utf-8');

  it('puts the camera before it sends it', () => {
    const effect = map.slice(map.indexOf('if (focus === null) return;')).slice(0, 900);
    const put = effect.indexOf('if (putCamera(focus)) return;');
    expect(put).toBeGreaterThan(-1);
    expect(put).toBeLessThan(effect.indexOf('journeyTo('));
  });

  it('gives neither the absence tour nor a moment an engine to start on', () => {
    expect(map).toContain('useAbsenceTour(entering ? null : readyEngine,');
    expect(map).toContain('useMomentScene(entering ? null : readyEngine,');
  });

  it('lands the shot at the first hand on the board', () => {
    const wiring = map.slice(map.indexOf('readyEngine.onHandOnBoard = () => {')).slice(0, 200);
    expect(wiring).toContain('handOnBoard();');
  });
});
