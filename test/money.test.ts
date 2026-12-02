import { describe, expect, it } from 'vitest';
import { formatMoney, toCents } from '../src/money.ts';

describe('toCents', () => {
  it.each([
    ['10', 1000],
    ['19.99', 1999],
    ['0.29', 29],
    ['10.5', 1050],
    [19.99, 1999],
    [1.005, null],
    ['  25  ', 2500],
    ['1e3', null],
    ['-5', null],
    ['10.123', null],
    ['', null],
    ['abc', null],
  ])('%j becomes %j', (input, expected) => {
    expect(toCents(input)).toBe(expected);
  });
});

describe('formatMoney', () => {
  it('formats cents with the currency symbol', () => {
    expect(formatMoney(1999, 'usd')).toBe('$19.99');
    expect(formatMoney(250000, 'usd')).toBe('$2,500.00');
  });
});
