import { afterEach, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { descentDistance } from '@/domain/entrance';
import { MapEngine } from './index';
import { StillPointer } from './still-pointer';

/**
 * **The board's opening** (#750): the camera is put on the nation before the board shows, held
 * back when a descent follows, and the descent comes down by ratio. A stub of the engine's
 * fields, as `journey-on-piece.test.ts` does: the methods are the real ones.
 */
type Stub = {
  openOn: MapEngine['openOn'];
  descend: MapEngine['descend'];
  land: MapEngine['land'];
  nudge: MapEngine['nudge'];
  journeyTo: MapEngine['journeyTo'];
  settlesIn: MapEngine['settlesIn'];
  whenDrawn: MapEngine['whenDrawn'];
  animateJourney: () => void;
  yieldJourney: () => void;
  journey: { arrivalDistance: number; startMs: number } | null;
  opening: { distance: number } | null;
  controls: { target: Vector3; minDistance: number; maxDistance: number };
  camera: PerspectiveCamera;
  invalidate: ReturnType<typeof vi.fn>;
  drawnListeners: Set<() => void>;
};

function engine(motion: 'full' | 'reduced' | 'off' = 'full'): Stub {
  const camera = new PerspectiveCamera(42, 1.6, 0.5, 3000);
  camera.position.set(30, 250, 300);
  return Object.assign(Object.create(MapEngine.prototype) as object, {
    camera,
    screenHeight: 800,
    controls: { target: new Vector3(), minDistance: 0.25, maxDistance: 300 },
    labels: { position: () => undefined },
    arcs: { headPositions: new Map() },
    maquettes: { drawnAt: () => null },
    frame: { projectLonLat: ([lon, lat]: readonly [number, number]) => new Vector3(lon, 0, -lat) },
    journey: null,
    opening: null,
    ambience: { motion },
    hoverDirty: false,
    stillPointer: new StillPointer(),
    drawnListeners: new Set<() => void>(),
    postponeRest: vi.fn(),
    invalidate: vi.fn(),
  }) as unknown as Stub;
}

const PARIS: readonly [number, number] = [2, 49];
const distanceOf = (map: Stub): number => map.camera.position.distanceTo(map.controls.target);
const ramp = (share: number): number => share;

afterEach(() => vi.restoreAllMocks());

describe('openOn', () => {
  it('puts the camera on the place at once, at its framing, with no journey', () => {
    const map = engine();
    map.openOn([], [PARIS], 0, 60);
    expect(map.journey).toBeNull();
    expect(map.controls.target.x).toBeCloseTo(2);
    expect(map.controls.target.z).toBeCloseTo(-49);
    expect(distanceOf(map)).toBeCloseTo(60);
    expect(map.opening).toBeNull();
  });

  it('says whether a descent is left to play', () => {
    expect(engine().openOn([], [PARIS], 0, 60)).toBe(false);
    expect(engine().openOn([], [PARIS], 0, 60, false, 1.25)).toBe(true);
    // Framed at the ceiling of the orbit already: there is nowhere to come down from.
    expect(engine().openOn([], [PARIS], 0, 300, false, 5)).toBe(false);
    expect(engine().openOn(['gone'], [], 0, 60, false, 5)).toBe(false);
  });

  it('holds the camera back for a descent, never past the ceiling of the orbit', () => {
    const near = engine();
    near.openOn([], [PARIS], 0, 60, false, 1.25);
    expect(distanceOf(near)).toBeCloseTo(75);
    expect(near.opening?.distance).toBeCloseTo(60);

    const world = engine();
    world.openOn([], [PARIS], 0, 100, false, 5);
    expect(distanceOf(world)).toBeCloseTo(300);
    expect(world.opening?.distance).toBeCloseTo(100);
  });

  it('leaves the camera where it is when nothing is on the board to frame', () => {
    const map = engine();
    map.openOn(['gone'], [], 0, 60, false, 5);
    expect(distanceOf(map)).toBeCloseTo(Math.hypot(30, 250, 300));
    expect(map.opening).toBeNull();
  });

  it('keeps the eye where it looked: the descent only comes closer', () => {
    const map = engine();
    const before = map.camera.position.clone().sub(map.controls.target).normalize();
    map.openOn([], [PARIS], 0, 60, false, 5);
    const after = map.camera.position.clone().sub(map.controls.target).normalize();
    expect(after.distanceTo(before)).toBeCloseTo(0);
  });
});

describe('descend', () => {
  it('comes down by ratio, after its delay, and lands on the framing', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const map = engine();
    map.openOn([], [PARIS], 0, 60, false, 5);
    map.descend(2000, 350, ramp);
    expect(map.settlesIn()).toBe(2350);

    now.mockReturnValue(1200);
    map.animateJourney();
    expect(distanceOf(map)).toBeCloseTo(300);

    now.mockReturnValue(1350 + 1000);
    map.animateJourney();
    expect(distanceOf(map)).toBeCloseTo(descentDistance(300, 60, 0.5));
    expect(map.controls.target.x).toBeCloseTo(2);

    now.mockReturnValue(1350 + 2000);
    map.animateJourney();
    expect(distanceOf(map)).toBeCloseTo(60);
    expect(map.journey).toBeNull();
  });

  it('asks the loop for its frames all along: it is longer than the settle window', () => {
    vi.spyOn(performance, 'now').mockReturnValue(0);
    const map = engine();
    map.openOn([], [PARIS], 0, 60, false, 5);
    map.descend(2200, 0, ramp);
    map.invalidate.mockClear();
    map.animateJourney();
    expect(map.invalidate).toHaveBeenCalled();
  });

  it.each(['reduced', 'off'] as const)('is at its framing at once when motion is %s', (motion) => {
    const map = engine(motion);
    map.openOn([], [PARIS], 0, 60, false, 5);
    map.descend(2200, 350, ramp);
    expect(map.journey).toBeNull();
    expect(distanceOf(map)).toBeCloseTo(60);
  });

  it('does nothing when the board opened on its framing', () => {
    const map = engine();
    map.openOn([], [PARIS], 0, 60);
    map.descend(2200, 0, ramp);
    expect(map.journey).toBeNull();
    expect(distanceOf(map)).toBeCloseTo(60);
  });
});

describe('the first hand on the board', () => {
  it('lands a descent on its framing instead of leaving it in the air', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(0);
    const map = engine();
    map.openOn([], [PARIS], 0, 60, false, 5);
    map.descend(2200, 0, ramp);
    now.mockReturnValue(700);
    map.animateJourney();
    expect(distanceOf(map)).toBeGreaterThan(100);
    map.yieldJourney();
    expect(map.journey).toBeNull();
    expect(distanceOf(map)).toBeCloseTo(60);
  });

  it('still stops an ordinary journey where it is', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(0);
    const map = engine();
    map.openOn([], [PARIS], 0, 60);
    map.journeyTo([], [[40, 49]], 0);
    now.mockReturnValue(250);
    map.animateJourney();
    const halfway = map.controls.target.x;
    expect(halfway).toBeGreaterThan(2);
    expect(halfway).toBeLessThan(40);
    map.yieldJourney();
    expect(map.journey).toBeNull();
    expect(map.controls.target.x).toBeCloseTo(halfway);
  });
});

describe('a nudge of the map during the descent', () => {
  it('lands the camera on its framing, then shifts the map', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(0);
    const map = engine();
    map.openOn([], [PARIS], 0, 60, false, 5);
    map.descend(2200, 0, ramp);
    now.mockReturnValue(700);
    map.animateJourney();
    expect(distanceOf(map)).toBeGreaterThan(100);

    map.nudge(0, 40);

    expect(map.journey).toBeNull();
    expect(distanceOf(map)).toBeCloseTo(60);
    expect(map.controls.target.distanceTo(new Vector3(2, 0, -49))).toBeGreaterThan(0.1);
  });
});

describe('land', () => {
  it('cuts a descent short', () => {
    vi.spyOn(performance, 'now').mockReturnValue(0);
    const map = engine();
    map.openOn([], [PARIS], 0, 60, false, 5);
    map.descend(2200, 350, ramp);
    map.land();
    expect(map.journey).toBeNull();
    expect(distanceOf(map)).toBeCloseTo(60);
  });

  it('brings the camera to its framing when the descent was never played', () => {
    const map = engine();
    map.openOn([], [PARIS], 0, 60, false, 5);
    map.land();
    expect(distanceOf(map)).toBeCloseTo(60);
    expect(map.opening).toBeNull();
  });

  it('leaves an ordinary journey alone', () => {
    vi.spyOn(performance, 'now').mockReturnValue(0);
    const map = engine();
    map.openOn([], [PARIS], 0, 60);
    map.journeyTo([], [[40, 49]], 0);
    map.land();
    expect(map.journey).not.toBeNull();
  });
});

describe('a pointer left alone after the opening', () => {
  const pointing = () => {
    const aimPointer = vi.fn();
    const map = Object.assign(engine(), {
      gesture: null,
      placing: null,
      held: null,
      fingerOnBoard: false,
      placingFinger: null,
      pointerScreen: { x: 0, y: 0 },
      lastPointer: { clientX: 0, clientY: 0 },
      restLabel: null,
      aimPointer,
      pointerMoved: vi.fn(),
    }) as unknown as Stub & {
      pointerMove: (event: { pointerType: string; clientX: number; clientY: number }) => void;
    };
    return { map, aimPointer };
  };
  const at = (clientX: number, clientY: number, pointerType = 'mouse') => ({
    pointerType,
    clientX,
    clientY,
  });

  it('aims at nothing until the mouse really moves', () => {
    const { map, aimPointer } = pointing();
    map.openOn([], [PARIS], 0, 60);
    // The browser tells the place of a still pointer again when the page changes under it.
    map.pointerMove(at(640, 520));
    map.pointerMove(at(640, 520));
    expect(aimPointer).not.toHaveBeenCalled();
    map.pointerMove(at(644, 520));
    expect(aimPointer).toHaveBeenCalledTimes(1);
  });

  it('never holds a finger', () => {
    const { map, aimPointer } = pointing();
    map.openOn([], [PARIS], 0, 60);
    map.pointerMove(at(200, 300, 'touch'));
    expect(aimPointer).toHaveBeenCalledTimes(1);
  });
});

describe('whenDrawn', () => {
  it('asks for an image and keeps its listener until told off', () => {
    const map = engine();
    const told = vi.fn();
    const off = map.whenDrawn(told);
    expect(map.invalidate).toHaveBeenCalled();
    expect(map.drawnListeners.has(told)).toBe(true);
    off();
    expect(map.drawnListeners.size).toBe(0);
  });
});
