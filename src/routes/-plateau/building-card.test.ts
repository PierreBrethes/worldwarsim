import { describe, expect, it } from 'vitest';
import type { BuildingKey } from '@/domain/ids';
import type { PlayerView } from '@/domain/player-view';
import type { Seated } from '@/domain/troops';
import { buildingClickOf, opensBuildingSheet } from './building-card';

const viewOf = (
  key: BuildingKey,
  mode: PlayerView['mode'] = 'mondiale',
  defeated = false,
): PlayerView =>
  ({
    mode,
    loadedAt: 0,
    me: {
      defeated,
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

describe('buildingClickOf', () => {
  const troop = (id: string, role = 'infantry') => ({ id, role }) as unknown as Seated;
  const lone = [troop('t1')];
  const pair = [troop('t1'), troop('t2')];

  it('opens the sheet of an HQ that holds a garrison, with its door on the sheet', () => {
    expect(buildingClickOf(false, viewOf('hq'), 'b1', 0, [], lone)?.garrison).toEqual({
      units: 1,
      door: 'lift',
    });
    expect(buildingClickOf(false, viewOf('hq'), 'b1', 0, [], pair)?.garrison).toEqual({
      units: 2,
      door: 'panel',
    });
  });

  it('carries no garrison line for an empty building', () => {
    expect(buildingClickOf(false, viewOf('hq'), 'b1', 0, [], [])?.garrison).toBeNull();
  });

  it('closes an open site window, whatever else is open', () => {
    expect(
      buildingClickOf(false, viewOf('mine'), 'b1', 0, ['site', 'research'], [])?.windows,
    ).toEqual(['research']);
  });

  it('does not depend on another map sheet being open (camp, crate)', () => {
    // The routing reads the view, the windows and the pile: a camp card is not an input.
    expect(buildingClickOf(false, viewOf('mine'), 'b1', 0, [], [])).not.toBeNull();
  });

  it('leaves the phone and the Blitz to the classic path', () => {
    expect(buildingClickOf(true, viewOf('hq'), 'b1', 0, [], lone)).toBeNull();
    expect(buildingClickOf(false, viewOf('hq', 'blitz'), 'b1', 0, [], lone)).toBeNull();
  });

  it('shows a defeated player the sheet but no garrison door', () => {
    const click = buildingClickOf(false, viewOf('hq', 'mondiale', true), 'b1', 0, [], lone);
    expect(click).not.toBeNull();
    expect(click?.garrison).toBeNull();
  });
});
