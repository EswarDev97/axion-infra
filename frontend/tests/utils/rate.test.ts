import { describe, it, expect } from 'vitest';
import { RATE_MAX, validateRate } from '@/utils/rate';

describe('validateRate', () => {
  it.each(['0', '300', '5.5', '12.34', '99999999.99', '00300'])('accepts %s', (value) => {
    expect(validateRate('Rate per Case', value)).toBeNull();
  });

  it('treats a blank value as not set', () => {
    expect(validateRate('Rate per Case', '')).toBeNull();
  });

  it.each(['-1', '-0.5', '1.234', '100000000', '99999999.991', '1e3', 'abc', '.', '5.'])(
    'rejects %s with a message naming the field and the limits',
    (value) => {
      const message = validateRate('Conv Rate', value);
      expect(message).toContain('Conv Rate');
      expect(message).toContain(RATE_MAX);
      expect(message).toContain('2 decimal');
    }
  );
});
