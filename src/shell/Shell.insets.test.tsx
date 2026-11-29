// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
afterEach(() => vi.restoreAllMocks());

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
