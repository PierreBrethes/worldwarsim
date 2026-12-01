// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { ConvexProvider, type ConvexReactClient } from 'convex/react';
import { useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fr } from '@/i18n/fr';
import { RESOURCES } from '@/domain/ids';
import type { PlayerView } from '@/domain/player-view';
import type { Seat } from '@/data/session';
import { PersonalBoard } from './PersonalBoard';

/**
 * **What the band takes at the foot of the table** (`--mat-rise`, #763). The bubble of a first step
 * stands on a tile, above the band, and counts in it; it leaves while a window stands in front
 * (#607). Still measured after it had left the page, its box read zero: the band was told to reach
 * the top of the screen, the « à faire » chips flew off it and no window had any height left.
 */
const client = {
  watchQuery: () => ({
    localQueryResult: () => undefined,
    onUpdate: () => () => {},
    journal: () => undefined,
  }),
  mutation: () => Promise.resolve(),
} as unknown as ConvexReactClient;

const BOARD_TOP = 700;
const BUBBLE_TOP = 664;
const box = (top: number, height: number) =>
  ({ left: 0, right: 0, width: 0, top, bottom: top + height, height }) as DOMRect;

beforeEach(() => {
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('hover') || query.includes('pointer'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  // jsdom has no layout: the boxes are the test's, and what left the page has none, as in a browser.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (!this.isConnected) return box(0, 0);
    if (this.classList.contains('first-step-cue')) return box(BUBBLE_TOP, 28);
    if (this.getAttribute('aria-label') === fr.personalBoard.header) return box(BOARD_TOP, 80);
    return box(0, 0);
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const SEAT = { token: 't', seasonId: 's' } as unknown as Seat;
const stock = { stock: 500, ratePerHour: 0, cap: 1000 };
const view = {
  loadedAt: 0,
  mode: 'mondiale',
  captures: [],
  arcs: [],
  boardRead: null,
  surveyedInstallations: [],
  buildCatalog: new Proxy({}, { get: () => ({ minutes: 1, cost: { steel: 10 }, lockedBy: null }) }),
  me: {
    nation: 'france',
    defeated: false,
    troops: [],
    stationedCargo: [],
    construction: null,
    constructionQueue: [],
    recruiting: [],
    regions: [{ id: 'FR-NOR', name: 'Nord', linked: true }],
    buildings: [],
    foundation: [],
    extraction: [],
    evacuated: [],
    outposts: [],
    chains: [],
    hqLevel: 0,
    upkeep: {},
    research: { researched: [], running: null, queue: [] },
    resources: Object.fromEntries(RESOURCES.map((key) => [key, stock])),
  },
} as unknown as PlayerView;

/** What the browser's observers do between a commit and its effects: ask for a measure, here by a
 *  resize, and keep what was published at that instant. */
function AtCommit({ seen }: { seen: string[] | null }) {
  useLayoutEffect(() => {
    if (seen === null) return;
    window.dispatchEvent(new Event('resize'));
    seen.push(document.documentElement.style.getPropertyValue('--mat-rise'));
  });
  return null;
}

const board = (front: boolean, seen: string[] | null = null) => (
  <ConvexProvider client={client}>
    <PersonalBoard
      view={view}
      seat={SEAT}
      open={false}
      onOpen={() => {}}
      research={false}
      onResearch={() => {}}
      front={front}
      focused={null}
      site={null}
      onDeselectSite={() => {}}
      onOpenSiteSheet={() => {}}
      onHoldTile={() => {}}
      onPlaceTile={() => false}
      maquetteAt={null}
      placing={null}
      cue={{ rack: 'tiles', text: 'Cliquez la tuile du QG, puis votre sol', tile: 'hq' }}
    />
    <AtCommit seen={seen} />
  </ConvexProvider>
);

const rise = () => Number.parseFloat(document.documentElement.style.getPropertyValue('--mat-rise'));
const bubbles = () => document.querySelectorAll('.first-step-cue').length;

describe('the rise of the personal board', () => {
  it('follows the bubble of a first step as a window comes in front of the band and leaves', () => {
    const { rerender } = render(board(true));
    expect(bubbles()).toBe(1);
    const withBubble = rise();

    // A window in front: the bubble leaves, and the observers ask for a measure.
    rerender(board(false));
    expect(bubbles()).toBe(0);
    window.dispatchEvent(new Event('resize'));
    expect(rise()).toBe(withBubble - (BOARD_TOP - BUBBLE_TOP));

    // The window closed: the bubble is back, and counts again without anything else moving.
    rerender(board(true));
    expect(bubbles()).toBe(1);
    expect(rise()).toBe(withBubble);
  });

  it('never measures a bubble that left the page, even before the effects of its leaving run', () => {
    const { rerender } = render(board(true));
    const withBubble = rise();
    const seen: string[] = [];
    rerender(board(false, seen));
    expect(seen.map(Number.parseFloat)).toEqual([withBubble - (BOARD_TOP - BUBBLE_TOP)]);
  });
});
