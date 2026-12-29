/**
 * Indian states / union territories with their GST state codes.
 * The code is the first 2 digits of a GSTIN and is used for "Place of Supply".
 */
export const INDIAN_STATES = [
  { code: "01", name: "Jammu and Kashmir" },
  { code: "02", name: "Himachal Pradesh" },
  { code: "03", name: "Punjab" },
  { code: "04", name: "Chandigarh" },
  { code: "05", name: "Uttarakhand" },
  { code: "06", name: "Haryana" },
  { code: "07", name: "Delhi" },
  { code: "08", name: "Rajasthan" },
  { code: "09", name: "Uttar Pradesh" },
  { code: "10", name: "Bihar" },
  { code: "11", name: "Sikkim" },
  { code: "12", name: "Arunachal Pradesh" },
  { code: "13", name: "Nagaland" },
  { code: "14", name: "Manipur" },
  { code: "15", name: "Mizoram" },
  { code: "16", name: "Tripura" },
  { code: "17", name: "Meghalaya" },
  { code: "18", name: "Assam" },
  { code: "19", name: "West Bengal" },
  { code: "20", name: "Jharkhand" },
  { code: "21", name: "Odisha" },
  { code: "22", name: "Chhattisgarh" },
  { code: "23", name: "Madhya Pradesh" },
  { code: "24", name: "Gujarat" },
  { code: "26", name: "Dadra and Nagar Haveli and Daman and Diu" },
  { code: "27", name: "Maharashtra" },
  { code: "29", name: "Karnataka" },
  { code: "30", name: "Goa" },
  { code: "31", name: "Lakshadweep" },
  { code: "32", name: "Kerala" },
  { code: "33", name: "Tamil Nadu" },
  { code: "34", name: "Puducherry" },
  { code: "35", name: "Andaman and Nicobar Islands" },
  { code: "36", name: "Telangana" },
  { code: "37", name: "Andhra Pradesh" },
  { code: "38", name: "Ladakh" },
  { code: "97", name: "Other Territory" },
] as const;

export type StateCode = (typeof INDIAN_STATES)[number]["code"];

const BY_CODE = new Map<string, string>(INDIAN_STATES.map((s) => [s.code, s.name]));

export function isValidStateCode(code: string): code is StateCode {
  return BY_CODE.has(code);
}

export function stateName(code: string): string | undefined {
  return BY_CODE.get(code);
}

/** "Gujarat (24)" – the way the bill shows Place of Supply. */
export function placeOfSupplyLabel(code: string): string {
  const name = stateName(code);
  if (!name) throw new RangeError(`Unknown state code "${code}"`);
  return `${name} (${code})`;
}

/** Short names people type for a state, e.g. "MH" or "UP". */
const STATE_ALIASES: Record<string, string> = {
  jk: "01", jandk: "01", hp: "02", pb: "03", ch: "04", uk: "05", hr: "06", dl: "07", newdelhi: "07",
  rj: "08", up: "09", br: "10", sk: "11", ar: "12", nl: "13", mn: "14", mz: "15", tr: "16", ml: "17",
  as: "18", wb: "19", jh: "20", od: "21", or: "21", orissa: "21", cg: "22", mp: "23", gj: "24",
  dnh: "26", dd: "26", damananddiu: "26", mh: "27", ka: "29", ga: "30", ld: "31", kl: "32", tn: "33",
  py: "34", pondicherry: "34", an: "35", ts: "36", tg: "36", ap: "37", la: "38",
};

const squash = (text: string) => text.toLowerCase().replace(/&/g, "and").replace(/[^a-z]/g, "");

/**
 * The state someone typed, as its code: "Gujarat", "gujarat", "24", "Gujarat (24)", "MH", "Maha"
 * (a unique start of a name). null when it isn't clear which state is meant.
 */
export function findStateCode(text: string): StateCode | null {
  const raw = text.trim();
  const code = /^\D*?\(?(\d{1,2})\)?\s*$/.exec(raw)?.[1]?.padStart(2, "0");
  if (code && isValidStateCode(code)) return code;

  const key = squash(raw);
  if (!key) return null;
  const exact = INDIAN_STATES.find((s) => squash(s.name) === key);
  if (exact) return exact.code;
  const alias = STATE_ALIASES[key];
  if (alias && isValidStateCode(alias)) return alias;
  if (key.length < 3) return null;
  const starts = INDIAN_STATES.filter((s) => squash(s.name).startsWith(key));
  return starts.length === 1 ? starts[0].code : null;
}
