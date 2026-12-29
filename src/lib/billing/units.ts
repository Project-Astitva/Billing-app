/**
 * The unit of a bill line or item: NOS, HRS, PCS, MONTH, SQ.FT … It must contain a letter, so a
 * number typed in the Unit box by mistake ("2") is caught instead of printing as "2 2 × ₹20,000".
 */
export function unitProblem(unit: string): string | null {
  return /[A-Za-z]/.test(unit) ? null : "Unit should be a word like NOS, HRS or PCS – the number goes in Quantity";
}
