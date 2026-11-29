// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { beginEntrance, boardReady, dismissEntrance, entranceNow } from '@/data/entrance';
import { HUD_ENTER_MS } from '@/domain/entrance';
import { usePublishedEdges } from './Shell';

/**
 * **Ce que la colonne couvre de la carte** (#256) : la carte « à faire » dépliée se tient hors de
 * la boîte de la colonne, et couvre pourtant la carte autant qu'elle.
 */
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    disconnect() {}
  },
);
afterEach(() => {
  dismissEntrance();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const box = (left: number, right: number, top = 0, bottom = 900) => {
  const el = document.createElement('div');
  el.getBoundingClientRect = () =>
    ({ left, right, top, bottom, width: right - left, height: bottom - top }) as DOMRect;
  return el;
};

const insetsWith = (
  card: HTMLElement | null,
  chips: HTMLElement | null = null,
  strip: HTMLElement | null = null,
  band: HTMLElement = box(0, 1440, 0, 60),
) =>
  renderHook(() =>
    usePublishedEdges(
      { current: box(0, 1440) },
      { current: band },
      { current: box(0, 75, 700, 900) },
      null,
      false,
      card,
      chips,
      strip,
    ),
  ).result.current;

describe('the board insets', () => {
  it('count the column alone while the « à faire » card is folded', () => {
    expect(insetsWith(null)).toMatchObject({ left: 75, right: 75 });
  });

  it('count the unfolded card on the left, and leave the right at the column width', () => {
    expect(insetsWith(box(90, 390, 500, 900))).toMatchObject({ left: 390, right: 75 });
  });

  it('say the card covers the left only from its top down, the column above it (#669)', () => {
    expect(insetsWith(box(90, 390, 500, 900))).toMatchObject({
      leftBelow: { from: 500, width: 390, above: 75 },
    });
    expect(insetsWith(null).leftBelow).toBeUndefined();
  });

  it('cover the map up to the top of the « à faire » chips, which stand above the stock band (#713)', () => {
    expect(insetsWith(null, box(85, 900, 760, 790))).toMatchObject({ bottom: 140, left: 75 });
    expect(insetsWith(null)).toMatchObject({ bottom: 0 });
  });

  it('cover the map under the place strip, and publish it as the board top for the sheets (#721)', () => {
    expect(insetsWith(null, null, box(20, 1420, 72, 118))).toMatchObject({ top: 118 });
    expect(insetsWith(null)).toMatchObject({ top: 60 });
    expect(document.documentElement.style.getPropertyValue('--board-top')).toBe('60px');
    insetsWith(null, null, box(20, 1420, 72, 118));
    expect(document.documentElement.style.getPropertyValue('--board-top')).toBe('118px');
    expect(document.documentElement.style.getPropertyValue('--band-bottom')).toBe('60px');
  });

  it('count the bar stuck to the top and the unfolded march sheet as one band (#733)', () => {
    // The measured box holds the bar and its sheet: 58 px of bar, 160 px of sheet under it.
    const stuck = box(0, 1440, 0, 58);
    const unfolded = box(0, 1440, 0, 218);
    expect(insetsWith(null, null, null, stuck)).toMatchObject({ top: 58 });
    expect(insetsWith(null, null, null, unfolded)).toMatchObject({ top: 218 });
    expect(document.documentElement.style.getPropertyValue('--board-top')).toBe('218px');
    expect(document.documentElement.style.getPropertyValue('--band-bottom')).toBe('218px');
    // The place strip hangs under the sheet, and the sheets and windows under the strip.
    insetsWith(null, null, box(20, 1420, 226, 272), unfolded);
    expect(document.documentElement.style.getPropertyValue('--band-bottom')).toBe('218px');
    expect(document.documentElement.style.getPropertyValue('--board-top')).toBe('272px');
  });
});

/**
 * **The HUD slides in, and a sliding box lies** (#752): read mid-slide, the band would publish a
 * board top seventy pixels too high, and nothing would read it again. The edges are left as they
 * were measured under the veil, and read once more when the entrance is over.
 */
describe('the board insets while the HUD comes in', () => {
  it('are not read from a sliding box, and are read again once the entrance is over', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    let bottom = 60;
    const band = document.createElement('div');
    band.getBoundingClientRect = () =>
      ({ left: 0, right: 1440, top: bottom - 60, bottom, width: 1440, height: 60 }) as DOMRect;
    beginEntrance({ kind: 'direct' });
    const { result } = renderHook(() =>
      usePublishedEdges(
        { current: box(0, 1440) },
        { current: band },
        { current: box(0, 75, 700, 900) },
        null,
        false,
      ),
    );
    // Held under the veil, the pieces are in place: measured as ever.
    expect(result.current.top).toBe(60);

    act(() => boardReady(true));
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(document.documentElement.dataset.entry).toBe('entering');
    bottom = 20;
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(result.current.top).toBe(60);
    expect(document.documentElement.style.getPropertyValue('--board-top')).toBe('60px');

    // The slide over, the band has grown a line meanwhile: that is read.
    bottom = 84;
    act(() => {
      vi.advanceTimersByTime(520 + HUD_ENTER_MS);
    });
    expect(entranceNow()).toBeNull();
    expect(result.current.top).toBe(84);
    expect(document.documentElement.style.getPropertyValue('--board-top')).toBe('84px');
  });
});
