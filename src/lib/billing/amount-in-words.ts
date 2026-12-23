/**
 * Amount in words, Indian numbering (thousand → lakh → crore).
 *   1298000 paise → "Twelve Thousand Nine Hundred and Eighty Rupees Only"
 *   1234567850   → "One Crore Twenty Three Lakh Forty Five Thousand Six Hundred and Seventy Eight Rupees and Fifty Paise Only"
 */

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
  "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

/** 0–99 */
function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  const unit = n % 10;
  return unit ? `${TENS[Math.floor(n / 10)]} ${ONES[unit]}` : TENS[Math.floor(n / 10)];
}

/** 0–999. "and" goes between hundreds and the rest: "Nine Hundred and Eighty". */
function threeDigits(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (hundreds) parts.push(`${ONES[hundreds]} Hundred`);
  if (rest) parts.push(hundreds ? `and ${twoDigits(rest)}` : twoDigits(rest));
  return parts.join(" ");
}

/** Any non-negative whole number in Indian words. 0 → "Zero". */
export function numberToIndianWords(n: number): string {
  if (!Number.isSafeInteger(n) || n < 0) {
    throw new RangeError(`Expected a non-negative whole number, got ${n}`);
  }
  if (n === 0) return "Zero";

  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1000);
  const rest = n % 1000;

  const parts: string[] = [];
  // Above 99 crore we keep saying "crore": 150,00,00,000 → "One Hundred and Fifty Crore".
  if (crore) parts.push(`${numberToIndianWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));
  return parts.join(" ");
}

/** Paise → words for the "Amount in Words" line on the bill. */
export function amountInWords(paise: number): string {
  if (!Number.isSafeInteger(paise) || paise < 0) {
    throw new RangeError(`Amount must be a non-negative whole number of paise, got ${paise}`);
  }
  const rupees = Math.floor(paise / 100);
  const p = paise % 100;

  const rupeeText = `${numberToIndianWords(rupees)} ${rupees === 1 ? "Rupee" : "Rupees"}`;
  const paiseText = `${twoDigits(p)} ${p === 1 ? "Paisa" : "Paise"}`;

  if (p === 0) return `${rupeeText} Only`;
  if (rupees === 0) return `${paiseText} Only`;
  return `${rupeeText} and ${paiseText} Only`;
}
