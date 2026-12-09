/**
 * MindFlow - Field Executive fee preview
 *
 * Mirrors the server calculation: FE Conv = FE Conv Rate x Conv KMs, rounded
 * half up to 2 places; Total FE Fees = FE Fees + FE Conv. Amounts are decimal
 * strings as the API sends them, and the sums use integer hundredths so the
 * preview never drifts from the saved value.
 */

export interface FeFeesInput {
  feFee: string | null;
  feConvRate: string | null;
  convKms: string | null;
}

export interface FeFeesResult {
  feConv: string | null;
  totalFeFees: string | null;
}

const HUNDRED = BigInt(100);
const HALF = BigInt(50);

// "12", "12.3", "12.34", "12." and ".5"; never a sign, exponent or 3rd decimal.
const AMOUNT = /^(?:(\d+)(?:\.(\d{0,2}))?|\.(\d{1,2}))$/;

/** Empty or missing is "not set" (null); anything else that is not an amount throws. */
function toHundredths(name: string, value: string | null): bigint | null {
  if (value === null || value === '') return null;
  const match = AMOUNT.exec(value);
  if (!match) throw new Error(`Invalid ${name}: "${value}"`);
  const whole = match[1] ?? '0';
  const fraction = (match[2] ?? match[3] ?? '').padEnd(2, '0');
  return BigInt(whole) * HUNDRED + BigInt(fraction);
}

function format(hundredths: bigint): string {
  const cents = (hundredths % HUNDRED).toString().padStart(2, '0');
  return `${hundredths / HUNDRED}.${cents}`;
}

export function computeFeFees({ feFee, feConvRate, convKms }: FeFeesInput): FeFeesResult {
  const fee = toHundredths('feFee', feFee);
  const rate = toHundredths('feConvRate', feConvRate);
  const kms = toHundredths('convKms', convKms) ?? BigInt(0);

  if (rate === null) return { feConv: null, totalFeFees: null };

  const conv = (rate * kms + HALF) / HUNDRED;
  return { feConv: format(conv), totalFeFees: fee === null ? null : format(fee + conv) };
}
