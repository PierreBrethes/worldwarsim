import { describe, expect, it } from 'vitest';
import { FrameMeter, PAUSE_MS, STALL_MS } from './frame-meter';

describe('the frame meter', () => {
  it('counts drawn frames, their mean and worst script time, and the last frame’s load', () => {
    const meter = new FrameMeter(0);
    meter.beat(0);
    meter.frame(4, 90, 600_000);
    meter.beat(16);
    meter.frame(8, 100, 610_000);
    const reading = meter.read(1000);
    expect(reading).toMatchObject({
      seconds: 1,
      drawn: 2,
      meanMs: 6,
      worstMs: 8,
      calls: 100,
      triangles: 610_000,
    });
  });

  it('calls a stall a wait longer than two refreshes between two turns, drawn or not', () => {
    const meter = new FrameMeter(0);
    meter.beat(0);
    meter.beat(16);
    meter.beat(16 + STALL_MS + 1);
    meter.beat(16 + STALL_MS + 17);
    const reading = meter.read(1000);
    expect(reading.stalls).toBe(1);
    expect(reading.longestGapMs).toBe(STALL_MS + 1);
  });

  it('starts afresh at each reading, and a hidden tab’s pause does not count as a stall', () => {
    const meter = new FrameMeter(0);
    meter.beat(0);
    meter.frame(5, 1, 1);
    meter.read(1000);
    meter.beat(PAUSE_MS + 1);
    const reading = meter.read(6000);
    expect(reading).toMatchObject({ seconds: 5, drawn: 0, meanMs: 0, stalls: 0, longestGapMs: 0 });
  });
});
