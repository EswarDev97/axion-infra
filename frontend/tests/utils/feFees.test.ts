/**
 * FE fee preview calculation unit tests.
 * Amounts are decimal strings, as the API sends them; rounding is half up to 2 places.
 */

import { describe, it, expect } from 'vitest';
import { computeFeFees } from '@/app/(app)/dashboard/payments/feFees';
import type { Employee } from '@/services/hr/types';

// Fails type-checking until Employee carries both rate fields.
export const executiveRates: Pick<Employee, 'ratePerCase' | 'convRate'> = {
  ratePerCase: '300',
  convRate: '5',
};

describe('computeFeFees', () => {
  it.each([
    { feFee: '300', feConvRate: '5', convKms: '20', feConv: '100.00', totalFeFees: '400.00' },
    { feFee: '0', feConvRate: '5.55', convKms: '0.10', feConv: '0.56', totalFeFees: '0.56' },
    { feFee: '300', feConvRate: null, convKms: '20', feConv: null, totalFeFees: null },
    { feFee: null, feConvRate: '5', convKms: '20', feConv: '100.00', totalFeFees: null },
    { feFee: '300', feConvRate: '5', convKms: '', feConv: '0.00', totalFeFees: '300.00' },
    { feFee: '300', feConvRate: '0', convKms: '20', feConv: '0.00', totalFeFees: '300.00' },
  ])(
    'fee $feFee, rate $feConvRate, kms "$convKms" gives conv $feConv and total $totalFeFees',
    ({ feFee, feConvRate, convKms, feConv, totalFeFees }) => {
      expect(computeFeFees({ feFee, feConvRate, convKms })).toEqual({ feConv, totalFeFees });
    }
  );

  it('counts missing KMs as zero', () => {
    expect(computeFeFees({ feFee: '300', feConvRate: '5', convKms: null })).toEqual({
      feConv: '0.00',
      totalFeFees: '300.00',
    });
  });

  it('treats an empty fee as not set', () => {
    expect(computeFeFees({ feFee: '', feConvRate: '5', convKms: '20' })).toEqual({
      feConv: '100.00',
      totalFeFees: null,
    });
  });

  it.each([
    ['1.', '1.00'],
    ['.5', '0.50'],
    ['12.34', '12.34'],
  ])('accepts "%s" as a number', (feFee, expected) => {
    expect(computeFeFees({ feFee, feConvRate: '0', convKms: '0' }).totalFeFees).toBe(expected);
  });

  it('rounds half up at the second decimal', () => {
    expect(computeFeFees({ feFee: '0', feConvRate: '0.05', convKms: '0.10' }).feConv).toBe('0.01');
    expect(computeFeFees({ feFee: '0', feConvRate: '0.04', convKms: '0.10' }).feConv).toBe('0.00');
  });

  const fields = ['feFee', 'feConvRate', 'convKms'] as const;
  const invalid = ['abc', '-1', '1.234', '.'];
  it.each(fields.flatMap((field) => invalid.map((value) => ({ field, value }))))(
    'throws naming $field for "$value"',
    ({ field, value }) => {
      const input = { feFee: '300', feConvRate: '5', convKms: '20', [field]: value };
      expect(() => computeFeFees(input)).toThrow(field);
    }
  );
});
