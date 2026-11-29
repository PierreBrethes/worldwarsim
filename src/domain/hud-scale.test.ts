import { describe, expect, it } from 'vitest';
import { defaultHudScaleOf } from './hud-scale';

const desk = (width: number) => ({ width, narrow: false, coarse: false });

describe('defaultHudScaleOf', () => {
  it('opens at 120 % where the top band holds at that zoom', () => {
    expect(defaultHudScaleOf(desk(1500))).toBe(120);
    expect(defaultHudScaleOf(desk(2560))).toBe(120);
  });

  it('steps down as the window narrows', () => {
    expect(defaultHudScaleOf(desk(1499))).toBe(110);
    expect(defaultHudScaleOf(desk(1400))).toBe(110);
    expect(defaultHudScaleOf(desk(1399))).toBe(100);
    expect(defaultHudScaleOf(desk(1024))).toBe(100);
  });

  it('leaves the finger and the narrow layout where they were', () => {
    expect(defaultHudScaleOf({ width: 390, narrow: true, coarse: true })).toBe(120);
    expect(defaultHudScaleOf({ width: 1024, narrow: false, coarse: true })).toBe(120);
    expect(defaultHudScaleOf({ width: 700, narrow: true, coarse: false })).toBe(120);
  });
});
