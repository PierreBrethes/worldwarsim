import { describe, expect, it } from 'vitest';
import { pieceStands } from '@/map/engine/figurines/figurine';
import {
  DISPATCH_VIEW_DISTANCE,
  HOME_VIEW_DISTANCE,
  HOME_PX_PER_UNIT,
  homeViewDistanceOf,
} from './view-distance';

describe('where the camera stands', () => {
  it('brings the player home to where his pieces stand whole, troops and sites alike', () => {
    expect(pieceStands(HOME_VIEW_DISTANCE, 'socle')).toBe(1);
  });

  it('keeps a dispatch place wider than a piece: it is a scene between regions', () => {
    expect(DISPATCH_VIEW_DISTANCE).toBeGreaterThan(HOME_VIEW_DISTANCE);
  });

  it('brings the player home to one scale on the screen, whatever its height', () => {
    // 1440 x 900 and 1280 x 800 (maquette capitale-depart, le cran): the camera stands nearer
    // on the smaller screen, so that the same pixels hold the sites and the piles apart.
    expect(homeViewDistanceOf(900)).toBeCloseTo(900 / HOME_PX_PER_UNIT);
    expect(homeViewDistanceOf(800)).toBeLessThan(homeViewDistanceOf(900));
    expect(homeViewDistanceOf(900)).toBeLessThan(HOME_VIEW_DISTANCE);
  });

  it('never stands farther than where the pieces stand, on a screen that holds them already', () => {
    expect(homeViewDistanceOf(4000)).toBe(HOME_VIEW_DISTANCE);
    expect(pieceStands(homeViewDistanceOf(800), 'socle')).toBe(1);
    expect(pieceStands(homeViewDistanceOf(4000), 'socle')).toBe(1);
  });
});
