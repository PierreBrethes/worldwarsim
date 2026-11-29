import { describe, expect, it } from 'vitest';
import {
  HUD_ENTER_MS,
  descentDistance,
  entranceOf,
  launchEase,
  paperEase,
  type EntranceKind,
} from './entrance';

describe('descentDistance', () => {
  it('starts where the camera is and lands on its framing', () => {
    expect(descentDistance(300, 60, 0)).toBe(300);
    expect(descentDistance(300, 60, 1)).toBeCloseTo(60, 9);
  });

  it('halves the way in ratio, not in metres: the zoom reads even', () => {
    // 300 → 60 is five times closer; halfway is √5 times closer, not 180.
    expect(descentDistance(300, 60, 0.5)).toBeCloseTo(300 / Math.sqrt(5), 9);
  });

  it('stands still when there is nothing to descend', () => {
    expect(descentDistance(60, 60, 0.3)).toBe(60);
  });
});

describe('the curves', () => {
  it.each([
    ['launchEase', launchEase],
    ['paperEase', paperEase],
  ] as const)('%s runs from 0 to 1 without going back', (_name, ease) => {
    expect(ease(0)).toBeCloseTo(0, 6);
    expect(ease(1)).toBeCloseTo(1, 6);
    let last = 0;
    for (let share = 0.02; share <= 1; share += 0.02) {
      const eased = ease(share);
      expect(eased).toBeGreaterThanOrEqual(last);
      last = eased;
    }
  });

  it('launchEase leaves slowly and lands softly, as the mock-up plays it', () => {
    expect(launchEase(0.1)).toBeLessThan(0.1);
    expect(launchEase(0.5)).toBeCloseTo(1 - (1 - 0.5 ** 1.5) ** 3, 9);
    expect(launchEase(0.9)).toBeGreaterThan(0.99);
  });

  it('paperEase is the token `cubic-bezier(.2, .8, .2, 1)`', () => {
    // Solved by hand: x(t) = 0.5 at t ≈ 0.7245, where y ≈ 0.946.
    expect(paperEase(0.5)).toBeCloseTo(0.946, 2);
  });
});

describe('entranceOf', () => {
  it('a launch holds its title 3.4 s, then descends 2.2 s and brings the HUD in before landing', () => {
    const launch = entranceOf('launch', 'full');
    expect(launch.coveredAtMs).toBe(1700);
    expect(launch.holdMs).toBe(3400);
    expect(launch.liftMs).toBe(700);
    expect(launch.shot).toMatchObject({ back: 5, delayMs: 350, durationMs: 2200 });
    expect(launch.hudAtMs).toBe(350 + 2200 - 380);
  });

  it('a resume shows its card 0.75 s at least, then settles from a quarter farther', () => {
    const resume = entranceOf('resume', 'full');
    expect(resume.coveredAtMs).toBe(440);
    expect(resume.holdMs).toBe(750);
    expect(resume.liftMs).toBe(520);
    expect(resume.shot).toMatchObject({ back: 1.25, delayMs: 0, durationMs: 1150 });
    expect(resume.hudAtMs).toBe(480);
  });

  it('a direct arrival is covered from the first image and plays no shot', () => {
    const direct = entranceOf('direct', 'full');
    expect(direct.coveredAtMs).toBe(0);
    expect(direct.holdMs).toBe(0);
    expect(direct.shot).toBeNull();
    expect(direct.hudAtMs).toBeLessThan(direct.liftMs);
  });

  it.each(['launch', 'resume', 'direct'] as const)(
    'reduced motion keeps the fades of a %s and drops its shot',
    (kind: EntranceKind) => {
      const full = entranceOf(kind, 'full');
      const reduced = entranceOf(kind, 'reduced');
      expect(reduced.shot).toBeNull();
      expect(reduced.liftMs).toBe(full.liftMs);
      expect(reduced.holdMs).toBe(full.holdMs);
      expect(reduced.hudAtMs).toBe(entranceOf('direct', 'full').hudAtMs);
    },
  );

  it.each(['launch', 'resume', 'direct'] as const)(
    'cut motion removes the veil of a %s at once, HUD with it',
    (kind: EntranceKind) => {
      const off = entranceOf(kind, 'off');
      expect(off.shot).toBeNull();
      expect(off.liftMs).toBe(0);
      expect(off.hudAtMs).toBe(0);
      expect(off.holdMs).toBe(entranceOf(kind, 'full').holdMs);
    },
  );

  it('the HUD takes less than half a second to come in', () => {
    expect(HUD_ENTER_MS).toBeGreaterThanOrEqual(440);
    expect(HUD_ENTER_MS).toBeLessThanOrEqual(500);
  });
});
