import { describe, expect, it } from 'vitest';
import { normalizeInput, sha256 } from './hash.js';

describe('normalizeInput', () => {
  it('collapses whitespace and trims', () => {
    expect(normalizeInput('  Hello\t\t world  \r\n\r\n\r\n\r\nBye ')).toBe('Hello world\n\nBye');
  });

  it('applies NFKC so visually equal inputs hash the same', () => {
    expect(normalizeInput('ＡBC')).toBe('ABC');
  });

  it('keeps case', () => {
    expect(normalizeInput('URGENT')).toBe('URGENT');
  });
});

describe('sha256', () => {
  it('is stable', () => {
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
