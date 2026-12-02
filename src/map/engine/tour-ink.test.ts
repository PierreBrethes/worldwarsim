import { describe, expect, it } from 'vitest';
import { flowedPhase, inkedLoops, strokesOf, TOUR_DRIFT_PX_S, type TourLoop } from './tour-ink';

const base = [2, 48] as const;
const lille = [3, 50] as const;
const brussels = [4, 50] as const;

describe('strokesOf', () => {
  it('flows a running loop whole, from the loading point back to it, the way the truck goes', () => {
    expect(
      strokesOf({
        base,
        stops: [
          { at: lille, skipped: false },
          { at: brussels, skipped: false },
        ],
        tracing: false,
      }),
    ).toEqual([{ points: [base, lille, brussels, base], ink: 'flowing' }]);
  });

  /** **Un dépôt plein sauté** : la boucle passe en pointillé pâle et posé par lui, le reste défile. */
  it('fades the way through a full depot this round skips', () => {
    expect(
      strokesOf({
        base,
        stops: [
          { at: lille, skipped: true },
          { at: brussels, skipped: false },
        ],
        tracing: false,
      }),
    ).toEqual([
      { points: [base, lille, brussels], ink: 'faint' },
      { points: [brussels, base], ink: 'flowing' },
    ]);
  });

  it('lays a loop still being traced without flowing', () => {
    expect(strokesOf({ base, stops: [{ at: lille, skipped: false }], tracing: true })).toEqual([
      { points: [base, lille, base], ink: 'still' },
    ]);
  });
});

describe('flowedPhase', () => {
  it('drifts the dashes forward by a speed on screen, whatever the pitch', () => {
    expect(flowedPhase(0, 1, TOUR_DRIFT_PX_S * 2)).toBeCloseTo(0.5);
    expect(flowedPhase(0, 1, TOUR_DRIFT_PX_S * 4)).toBeCloseTo(0.25);
  });

  it('wraps around the pitch', () => {
    expect(flowedPhase(0.9, 1, TOUR_DRIFT_PX_S * 5)).toBeCloseTo(0.1);
  });

  it('holds still on a pitch not yet measured', () => {
    expect(flowedPhase(0.3, 1, 0)).toBe(0.3);
  });
});

describe('inkedLoops', () => {
  const running: TourLoop = {
    troopId: 't1',
    base,
    stops: [{ at: lille, skipped: false }],
    tracing: false,
  };
  const tracing: TourLoop = { base, stops: [{ at: brussels, skipped: false }], tracing: true };

  it('keeps every loop while the layer is on', () => {
    expect(inkedLoops([running, tracing], true)).toEqual([running, tracing]);
  });

  it('drops the loops laid down once the layer is off, but never one being traced', () => {
    expect(inkedLoops([running, tracing], false)).toEqual([tracing]);
  });

  it('keeps the loop of the selected transport once the layer is off, and no other', () => {
    const other: TourLoop = { ...running, troopId: 't2' };
    expect(inkedLoops([running, other, tracing], false, ['t1'])).toEqual([running, tracing]);
    expect(inkedLoops([running, other], false, ['t3'])).toEqual([]);
  });
});
