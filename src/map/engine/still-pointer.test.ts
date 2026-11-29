import { describe, expect, it } from 'vitest';
import { StillPointer } from './still-pointer';

describe('StillPointer', () => {
  it('lets every move through until the board opens', () => {
    const still = new StillPointer();
    expect(still.holds(10, 10)).toBe(false);
    expect(still.holds(10, 10)).toBe(false);
  });

  it('holds a pointer that only repeats its place after the opening', () => {
    const still = new StillPointer();
    still.arm();
    // The browser tells the place again when the page changes under a pointer left alone.
    expect(still.holds(640, 520)).toBe(true);
    expect(still.holds(640, 520)).toBe(true);
  });

  it('lets go as soon as the pointer moves, for good', () => {
    const still = new StillPointer();
    still.arm();
    expect(still.holds(640, 520)).toBe(true);
    expect(still.holds(641, 520)).toBe(false);
    expect(still.holds(641, 520)).toBe(false);
  });

  it('lets go at a press', () => {
    const still = new StillPointer();
    still.arm();
    expect(still.holds(640, 520)).toBe(true);
    still.release();
    expect(still.holds(640, 520)).toBe(false);
  });
});
