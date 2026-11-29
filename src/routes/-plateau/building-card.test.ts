import { describe, expect, it } from 'vitest';
import type { BuildingKey } from '@/domain/ids';
import type { PlayerView } from '@/domain/player-view';
import { opensBuildingSheet } from './building-card';

const viewOf = (key: BuildingKey, mode: PlayerView['mode'] = 'mondiale'): PlayerView =>
  ({
    mode,
    loadedAt: 0,
    me: {
      defeated: false,
      hqLevel: 3,
      buildings: [
        {
          id: 'b1',
          key,
          name: key,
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
      resources: Object.fromEntries(
        ['steel', 'coal', 'food', 'oil', 'ammunition'].map((key) => [
          key,
          { stock: 1000, ratePerHour: 0, cap: 1000 },
        ]),
      ),
    },
  }) as unknown as PlayerView;

describe('opensBuildingSheet', () => {
  it.each(['hq', 'farm', 'mine', 'oilWell', 'arsenal', 'warehouse', 'listening'] as const)(
    'opens the sheet of a %s at the desk in Mondiale',
    (key) => {
      expect(opensBuildingSheet(false, viewOf(key), 'b1', 0)).toBe(true);
    },
  );

  it.each(['barracks', 'port', 'airfield', 'researchCenter'] as const)(
    'keeps the selection, the band or the tree of a %s',
    (key) => {
      expect(opensBuildingSheet(false, viewOf(key), 'b1', 0)).toBe(false);
    },
  );

  it('leaves the phone and the Blitz as they are', () => {
    expect(opensBuildingSheet(true, viewOf('mine'), 'b1', 0)).toBe(false);
    expect(opensBuildingSheet(false, viewOf('mine', 'blitz'), 'b1', 0)).toBe(false);
  });

  it('opens nothing for a building the view does not serve', () => {
    expect(opensBuildingSheet(false, viewOf('mine'), 'ghost', 0)).toBe(false);
  });
});
