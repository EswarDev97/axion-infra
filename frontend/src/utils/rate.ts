/**
 * MindFlow - Rate input validation
 *
 * Rates (Employee Rate per Case / Conv Rate, Client Commercials) are stored as
 * NUMERIC(10,2): 0 to 99999999.99 with at most 2 decimal places. They travel as
 * decimal strings, so the check is on the text rather than on a float.
 */

export const RATE_MAX = '99999999.99';

const WHOLE_DIGITS_MAX = 8;
const RATE_PATTERN = /^(\d+)(?:\.(\d{1,2}))?$/;

/** A blank value is "not set" and valid; anything else must be a valid rate. */
export function validateRate(label: string, value: string): string | null {
  if (value === '') return null;
  const match = RATE_PATTERN.exec(value);
  const whole = match?.[1]?.replace(/^0+(?=\d)/, '') ?? '';
  if (!match || whole.length > WHOLE_DIGITS_MAX) {
    return `${label} must be 0 to ${RATE_MAX} with at most 2 decimal places`;
  }
  return null;
}
