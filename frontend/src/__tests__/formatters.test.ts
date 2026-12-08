import { describe, expect, it } from 'vitest';
import { formatCairoTime, formatEgp } from '../utils/formatters';

describe('formatters', () => {
  it('formats EGP currency to two decimal places', () => {
    expect(formatEgp('125.5')).toBe('125.50 EGP');
    expect(formatEgp(42)).toBe('42.00 EGP');
  });

  it('formats ISO UTC timestamp in Africa/Cairo timezone', () => {
    const out = formatCairoTime('2026-12-07T13:20:00Z');
    expect(out).toContain('(Cairo)');
  });
});
