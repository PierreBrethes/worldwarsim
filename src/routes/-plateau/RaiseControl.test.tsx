// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { Building, PlayerView } from '@/domain/player-view';
import type { LonLat } from '@/domain/geo';
import { fr } from '@/i18n/fr';
import { RaiseControl } from './RaiseControl';

vi.mock('convex/react', () => ({ useMutation: () => () => Promise.resolve() }));
vi.mock('../../../convex/_generated/api', () => ({
  api: { constructions: { start: 'start' } },
}));
afterEach(cleanup);

const building = (key: 'farm' | 'mine', point: LonLat): Building =>
  ({
    id: `${key}-1`,
    key,
    name: key,
    regionId: 'r1',
    point,
    level: 1,
    nextLevelCost: { steel: 20 },
    nextLevelMinutes: 30,
    cappedByHq: false,
  }) as unknown as Building;

const entry = (key: 'farm' | 'mine', point: LonLat) => ({
  id: `c-${key}`,
  name: key,
  key,
  outpostId: null,
  regionId: 'r1',
  regionName: 'Moselle',
  point,
  level: 2,
  specialty: null,
  respecialize: false,
});

it('ranks a queued raise by its point, not by its region (#673)', () => {
  const farm = building('farm', [6.6, 49.04]);
  const mine = building('mine', [6.9, 49.2]);
  const view = {
    mode: 'mondiale',
    loadedAt: 0,
    me: {
      defeated: false,
      hqLevel: 3,
      buildings: [farm, mine],
      construction: null,
      constructionQueue: [entry('farm', farm.point), entry('mine', mine.point)],
      outposts: [],
      resources: { steel: { stock: 1000, ratePerHour: 0, cap: 1000 } },
    },
  } as unknown as PlayerView;
  render(
    <RaiseControl
      building={mine}
      view={view}
      seat={{ token: 't', seasonId: 's' } as never}
      now={0}
    />,
  );
  expect(screen.getByText(fr.works.queued(2))).toBeTruthy();
});
