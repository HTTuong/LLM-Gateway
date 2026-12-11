import { describe, expect, it } from 'vitest';
import { columnPath, labelEvery, niceTicks } from './scale.js';

describe('niceTicks', () => {
  it('rounds the top up to a clean step', () => {
    expect(niceTicks(17)).toEqual([0, 5, 10, 15, 20]);
    expect(niceTicks(6215)).toEqual([0, 2000, 4000, 6000, 8000]);
    expect(niceTicks(0.00022)).toEqual([0, 0.0001, 0.0002, 0.0003]);
  });

  it('handles an empty or zero range', () => {
    expect(niceTicks(0)).toEqual([0, 1]);
  });
});

describe('labelEvery', () => {
  it('thins labels to fit the width', () => {
    expect(labelEvery(7, 700)).toBe(1);
    expect(labelEvery(90, 560)).toBe(9);
  });
});

describe('columnPath', () => {
  it('rounds only the data end', () => {
    expect(columnPath(0, 10, 20, 50, true)).toBe('M0,60 V14 Q0,10 4,10 H16 Q20,10 20,14 V60 Z');
    expect(columnPath(0, 10, 20, 50, false)).toBe('M0,60 V10  H20  V60 Z');
  });
});
