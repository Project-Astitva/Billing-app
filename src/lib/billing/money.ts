/**
 * Money helpers. ALL money in this app is an integer number of paise:
 *   ₹11,000.00  →  1100000
 * Integers never get the 0.1 + 0.2 = 0.30000000000000004 problem that floats have.
 */

/** Largest value a Postgres INTEGER column can hold (≈ ₹2.14 crore in paise). */
export const MAX_PAISE = 2_147_483_647;

/**
 * Turn a decimal written as text (or a number) into a whole number, scaled by 10^scale,
 * WITHOUT using floating-point maths.
 *   parseScaled("1.5", 3)   → 1500     (quantity in thousandths)
 *   parseScaled("18", 2)    → 1800     (percent in hundredths, "basis points")
 *   parseScaled("11000", 2) → 1100000  (rupees → paise)
 * Throws if the text has more decimal places than `scale`, is negative, or isn't a number.
 */
export function parseScaled(value: string | number, scale: number, label = "value"): number {
  if (typeof value === "number" && !Number.isFinite(value)) {
    throw new RangeError(`${label} must be a finite number`);
  }
  const text = String(value).trim().replace(/,/g, "");
  const match = /^(\d+)(?:\.(\d*))?$/.exec(text);
  if (!match) {
    throw new RangeError(`${label} must be a non-negative number, got "${value}"`);
  }
  const whole = match[1];
  const fraction = (match[2] ?? "").replace(/0+$/, ""); // "1.500" → "1.5"
  if (fraction.length > scale) {
    throw new RangeError(`${label} can have at most ${scale} decimal places, got "${value}"`);
  }
  const scaled = Number(whole + fraction.padEnd(scale, "0"));
  if (!Number.isSafeInteger(scaled)) {
    throw new RangeError(`${label} is too large`);
  }
  return scaled;
}

/** "11,000.50" or "₹ 11000.5" → 1100050 paise. */
export function rupeesToPaise(rupees: string | number): number {
  const cleaned = typeof rupees === "string" ? rupees.replace(/[₹\s]/g, "") : rupees;
  return parseScaled(cleaned, 2, "Amount");
}

/** Group digits the Indian way: 1234567 → "12,34,567". */
function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest},${last3}`;
}

/**
 * Format paise as Indian rupees: 10000000 → "₹1,00,000.00".
 * Negative values (e.g. a round-off of −40) → "-₹0.40".
 */
export function formatINR(paise: number, options: { symbol?: boolean } = {}): string {
  assertPaise(paise, { allowNegative: true });
  const symbol = options.symbol === false ? "" : "₹";
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const fraction = String(abs % 100).padStart(2, "0");
  return `${sign}${symbol}${groupIndian(String(rupees))}.${fraction}`;
}

/** Throw if `paise` is not a whole number that fits in the database column. */
export function assertPaise(paise: number, options: { allowNegative?: boolean } = {}): void {
  if (!Number.isSafeInteger(paise)) {
    throw new RangeError(`Money must be a whole number of paise, got ${paise}`);
  }
  if (!options.allowNegative && paise < 0) {
    throw new RangeError(`Money cannot be negative, got ${paise}`);
  }
  if (Math.abs(paise) > MAX_PAISE) {
    throw new RangeError(`Amount is too large (max ${formatINR(MAX_PAISE)})`);
  }
}
