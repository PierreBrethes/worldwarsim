// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { PlayerView } from '@/domain/player-view';
import type { Asset } from '@/domain/nation-assets';
import { NationWindow } from './NationWindow';

vi.stubGlobal('matchMedia', () => ({
  matches: false,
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

afterEach(cleanup);

const sheetOf = (nation: string, asset: Asset | null, me: Record<string, unknown> = {}) =>
  render(
    <NationWindow
      view={
        {
          mode: 'mondiale',
          arcs: [],
          press: { editions: [], own: [] },
          me: {
            nation,
            asset,
            buildings: [],
            regions: [],
            chains: [],
            extraction: [],
            troops: [],
            outposts: [],
            armyPresent: {},
            armyInTransit: {},
            founderAbsence: null,
            restWindow: '22h00 – 05h00',
            hqLevel: 0,
            upkeep: [],
            ...me,
          },
        } as unknown as PlayerView
      }
      onClose={() => {}}
      onLocate={() => {}}
      rank={0}
      inFront
      onBringForward={() => {}}
    />,
  );

it('titles the asset section only for a nation that holds one', () => {
  sheetOf('germany', 'blitzkrieg');
  expect(screen.getByText('atout national')).toBeTruthy();
  expect(screen.getByText('Guerre éclair')).toBeTruthy();
  cleanup();
  sheetOf('france', null);
  expect(screen.queryByText('atout national')).toBeNull();
});

/** **Le QG tombé se dit au recensement** (ADR 0048 §3, #739) : l'heure de la relève et ce qu'il en
 *  reste, puis la pose offerte. */
it('counts down to the raise of a fallen headquarters, then offers it', () => {
  const HOUR = 3_600_000;
  const regions = [{ id: 'FRA-1', name: 'Rhône', site: { outpostId: null }, linked: true }];
  sheetOf('france', null, { hqFellAt: Date.now() - 3 * HOUR, regions });
  expect(screen.getByText(/relève à .*, dans (8 h 5\d|9 h 00)/i)).toBeTruthy();
  cleanup();

  sheetOf('france', null, { hqFellAt: Date.now() - 13 * HOUR, regions });
  expect(screen.getByText(/relevez-le/i)).toBeTruthy();
});
