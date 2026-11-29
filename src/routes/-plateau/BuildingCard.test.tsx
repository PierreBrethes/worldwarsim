// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { fireEvent } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { PlayerView } from '@/domain/player-view';
import { fr } from '@/i18n/fr';
import { BuildingCard } from './BuildingCard';

vi.mock('convex/react', () => ({ useMutation: () => () => Promise.resolve() }));
vi.mock('../../../convex/_generated/api', () => ({
  api: { constructions: { start: 'start' } },
}));
vi.stubGlobal('matchMedia', (query: string) => ({
  matches: false,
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
afterEach(cleanup);

const viewOf = (defeated: boolean): PlayerView =>
  ({
    mode: 'mondiale',
    loadedAt: 0,
    me: {
      defeated,
      hqLevel: 3,
      buildings: [
        {
          id: 'hq-1',
          key: 'hq',
          name: 'Quartier général',
          regionId: 'r1',
          point: [0, 0],
          level: 1,
          nextLevelCost: { steel: 20 },
          nextLevelMinutes: 30,
          cappedByHq: false,
        },
      ],
      construction: null,
      constructionQueue: [],
      outposts: [],
      extraction: [],
      chains: [],
      regions: [{ id: 'r1', name: 'Moselle', linked: true }],
      upkeep: { listeningSilent: false },
      unlinkedShare: 0,
      resources: { steel: { stock: 1000, ratePerHour: 0, cap: 1000 } },
    },
  }) as unknown as PlayerView;

const card = (defeated: boolean, garrison?: { units: number; onOpen: () => void }) =>
  render(
    <BuildingCard
      view={viewOf(defeated)}
      seat={{ token: 't', seasonId: 's' } as never}
      buildingId="hq-1"
      at={{ x: 10, y: 10 }}
      garrison={garrison ?? null}
      onClose={() => {}}
    />,
  );

it('says the next level and offers to raise it', () => {
  card(false);
  expect(screen.getByText(fr.buildingSheet.title('Quartier général', 1))).toBeTruthy();
  expect(screen.getAllByText(fr.buildingSheet.next(2), { exact: false })[0]).toBeTruthy();
  expect(screen.getByRole('button', { name: fr.upgrade.action })).toBeTruthy();
});

it('reads without a button for a defeated player', () => {
  card(true);
  expect(screen.getByText(fr.buildingSheet.title('Quartier général', 1))).toBeTruthy();
  expect(screen.queryByRole('button', { name: fr.upgrade.action })).toBeNull();
});

it('carries the garrison line, the door of the pile', () => {
  const onOpen = vi.fn();
  card(false, { units: 3, onOpen });
  fireEvent.click(screen.getByRole('button', { name: fr.buildingSheet.garrison(3) }));
  expect(onOpen).toHaveBeenCalledOnce();
});

it('has no garrison line without a garrison', () => {
  card(false);
  expect(screen.queryByText(fr.buildingSheet.garrison(1), { exact: false })).toBeNull();
});
