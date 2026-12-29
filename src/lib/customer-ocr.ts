/**
 * Picks customer details out of text that OCR read from a screenshot or photo (GST portal
 * "Search Taxpayer" page, GST certificate, visiting card, WhatsApp message…).
 *
 * Plain rules, no AI. Reliable for numbers, careful with words:
 *   GSTIN     15-character shape + the official check digit; common OCR mix-ups (O/0, S/5, I/1, B/8…)
 *             are fixed by position, at most 2 per GSTIN
 *   state     from the GSTIN's first 2 digits, else a state name in the text
 *   phone     Indian mobile (10 digits from 6–9, optional +91/0), else a labelled landline
 *   email, PIN code
 *   name      only when labelled ("Trade Name", "Legal Name", "Name:", "M/s.") – otherwise typed by hand
 *   address   a labelled address ("Principal Place of Business", "Address:") or the lines around the
 *             PIN code; split into street / city / state / PIN
 * Everything found only fills the form; the person checks it and saves. Safe in the browser.
 */
import { gstinProblem } from "@/lib/billing/gstin";
import { INDIAN_STATES, stateName } from "@/lib/billing/states";

export interface OcrCustomerValues {
  name: string;
  gstin: string;
  address: string;
  city: string;
  stateCode: string | null;
  pincode: string;
  phone: string;
  email: string;
}

export interface OcrCustomerResult {
  values: OcrCustomerValues;
  /** How many fields were filled. */
  found: number;
  /** Things the person should look at closely. */
  warnings: string[];
}

// ---------- GSTIN ----------

/** Expected kind of character at each GSTIN position: D digit, L letter, X either, Z the letter Z. */
const GSTIN_SHAPE = "DDLLLLLDDDDLXZX";
const AS_DIGIT: Record<string, string> = { O: "0", D: "0", Q: "0", I: "1", L: "1", T: "1", Z: "2", A: "4", S: "5", G: "6", B: "8" };
const AS_LETTER: Record<string, string> = { "0": "O", "1": "I", "2": "Z", "4": "A", "5": "S", "6": "G", "8": "B" };

/** Fix OCR mix-ups by position. Returns the fixed text and how many characters were changed. */
function fixGstin(candidate: string): { gstin: string; fixes: number } {
  let fixes = 0;
  let gstin = "";
  for (let i = 0; i < 15; i++) {
    const ch = candidate[i];
    const kind = GSTIN_SHAPE[i];
    let out = ch;
    if (kind === "D" && !/\d/.test(ch)) out = AS_DIGIT[ch] ?? ch;
    else if (kind === "L" && !/[A-Z]/.test(ch)) out = AS_LETTER[ch] ?? ch;
    else if (kind === "Z" && ch !== "Z") out = ch === "2" || ch === "7" ? "Z" : ch;
    if (out !== ch) fixes++;
    gstin += out;
  }
  return { gstin, fixes };
}

function findGstin(lines: string[]): { gstin: string; valid: boolean } | null {
  // Lines that mention GST first, so a GSTIN-looking code elsewhere doesn't win.
  const ordered = [...lines.filter((l) => /GST/i.test(l)), ...lines.filter((l) => !/GST/i.test(l))];
  let nearMiss: string | null = null;
  for (const line of ordered) {
    // Drop the label itself, or "GSTIN" would become part of the 15 characters.
    const compact = line
      .toUpperCase()
      .replace(/GSTIN|GST\s*NO|GST|UIN/g, " ")
      .replace(/[^A-Z0-9]/g, "");
    for (let i = 0; i + 15 <= compact.length; i++) {
      const { gstin, fixes } = fixGstin(compact.slice(i, i + 15));
      if (fixes > 2) continue;
      const problem = gstinProblem(gstin);
      if (problem === null) return { gstin, valid: true };
      // Right shape but wrong check digit, on a line that says GST: probably one misread character.
      if (problem === "checksum" && !nearMiss && /GST/i.test(line)) nearMiss = gstin;
    }
    // OCR sometimes adds one stray character ("1111" read as "1T111"). Try leaving out each one,
    // but only on a GST line and only if the check digit then passes.
    if (/GST/i.test(line)) {
      for (let i = 0; i + 16 <= compact.length; i++) {
        const window = compact.slice(i, i + 16);
        for (let skip = 1; skip < 15; skip++) {
          const { gstin, fixes } = fixGstin(window.slice(0, skip) + window.slice(skip + 1));
          if (fixes <= 2 && gstinProblem(gstin) === null) return { gstin, valid: true };
        }
      }
    }
  }
  return nearMiss ? { gstin: nearMiss, valid: false } : null;
}

// ---------- labels ----------

const LABELS = {
  tradeName: /^(?:trade\s*name)(?:\s*of\s*(?:the\s*)?business)?/i,
  legalName: /^(?:legal\s*name(?:\s*of\s*(?:the\s*)?business)?|name\s*of\s*(?:the\s*)?(?:business|firm|company|customer|party)|(?:customer|party|company|firm|business)\s*name|name)\b/i,
  address: /^(?:(?:address\s*of\s*)?principal\s*place\s*of\s*business|(?:registered|billing|office|business|shop)?\s*address)\b/i,
  city: /^(?:city|town|district)\b/i,
  state: /^state\b(?!\s*(?:jurisdiction|code))/i,
  pin: /^(?:pin\s*code|pincode|pin|postal\s*code)\b/i,
  phone: /^(?:mobile|mob|phone|ph|contact|tel|cell)\b/i,
  email: /^e-?mail\b/i,
  other: /^(?:gstin|gst|uin|pan|effective\s*date|date\s*of|constitution|taxpayer|status|administrative|nature|jurisdiction|website|web)\b/i,
};
const ANY_LABEL = Object.values(LABELS);

/** "Label: value" on one line, or the label alone with the value on the next line. */
function labelled(lines: string[], label: RegExp): { value: string; line: number } | null {
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(label);
    if (!m) continue;
    const rest = lines[i].slice(m[0].length).replace(/^[\s:.\-–=>]+/, "").trim();
    if (rest) return { value: rest, line: i };
    const next = lines[i + 1];
    if (next && !ANY_LABEL.some((l) => l.test(next))) return { value: next, line: i + 1 };
  }
  return null;
}

// ---------- states, PIN, city ----------

const norm = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/\s+/g, " ").trim();
// Longest names first, so "Andhra Pradesh" is tried before shorter names that could match inside others.
const STATES_BY_LENGTH = [...INDIAN_STATES].sort((a, b) => b.name.length - a.name.length);

function stateIn(text: string): string | null {
  const t = ` ${norm(text).replace(/[^a-z ]/g, " ")} `;
  for (const s of STATES_BY_LENGTH) {
    if (s.code === "97") continue; // "Other Territory"
    if (t.includes(` ${norm(s.name)} `)) return s.code;
  }
  return null;
}

const isStateName = (s: string) => STATES_BY_LENGTH.some((st) => norm(st.name) === norm(s));
const PIN = /(?<!\d)([1-9]\d{2})\s?(\d{3})(?!\d)/;
const MOBILE = /(?<![\d+])(?:\+?\s?91[\s-]?|0)?([6-9]\d{4})[\s-]?(\d{5})(?!\d)/;
const LANDLINE = /(?<!\d)(0\d{2,4})[\s-](\d{6,8})(?!\d)/;

/** "SURAT" → "Surat"; mixed case is kept as typed. */
function tidyCase(s: string): string {
  return s === s.toUpperCase() ? s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : s;
}

const ADDRESS_WORDS =
  /\b(?:road|rd|street|st|marg|lane|nagar|society|soc|complex|floor|flr|plot|shop|office|near|nr|opp|opposite|park|tower|building|bldg|apartment|apt|flat|sector|area|estate|gidc|highway|bazar|bazaar|market|colony|vihar|house|block|chowk|cross|main|plaza|mall|bungalows?|banglows?|residency|heights|industrial|village|taluka|ta\.|dist\.?)\b/i;

/**
 * Split "12, Station Road, Near Clock Tower, SURAT, Surat, Gujarat, 395003" into
 * street, city, state and PIN. Works from the end, where those parts usually are.
 */
function splitAddress(raw: string, takeCity: boolean): { street: string; city: string; stateCode: string | null; pincode: string } {
  let pincode = "";
  let stateCode: string | null = null;
  let city = "";
  let text = raw.replace(/\s+/g, " ").trim();

  const pin = text.match(new RegExp(PIN.source + "(?!.*" + PIN.source + ")"));
  if (pin) {
    pincode = pin[1] + pin[2];
    text = (text.slice(0, pin.index) + " " + text.slice(pin.index! + pin[0].length)).trim();
  }
  const parts = text
    .split(/\s*[,\n]\s*/)
    .map((p) => p.replace(/^[\s\-–.:]+|[\s\-–.:]+$/g, "").replace(/\s*-\s*$/, ""))
    .filter(Boolean);

  // From the end: state name(s), then the city (alone on its part, letters only).
  while (parts.length > 0 && isStateName(parts[parts.length - 1])) {
    stateCode ??= stateIn(parts.pop()!);
  }
  const last = parts[parts.length - 1];
  if (takeCity && last && parts.length > 1 && /^[A-Za-z][A-Za-z .]{1,40}$/.test(last) && !ADDRESS_WORDS.test(last)) {
    city = tidyCase(parts.pop()!.trim());
    // The GST portal repeats the district: "SURAT, Surat"
    while (parts.length > 1 && norm(parts[parts.length - 1]) === norm(city)) parts.pop();
  }
  // "Surat Gujarat" or "Surat - Gujarat" left in one part
  if (!city && last) {
    const m = last.match(/^(.*?)[\s\-–]+([A-Za-z ]+)$/);
    if (m && isStateName(m[2])) {
      stateCode ??= stateIn(m[2]);
      parts[parts.length - 1] = m[1];
    }
  }
  return { street: parts.join(", "), city, stateCode, pincode };
}

// ---------- main ----------

export function parseCustomerText(text: string): OcrCustomerResult {
  const warnings: string[] = [];
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/[|_]/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);

  // GSTIN and the state it gives
  const gst = findGstin(lines);
  const gstin = gst?.gstin ?? "";
  if (gst && !gst.valid) warnings.push(`The GSTIN read as ${gst.gstin} doesn't pass the GSTIN check. Compare it with the screenshot.`);

  // Email
  const emailMatch = text.match(/[A-Z0-9._%+-]+\s?@\s?[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/i);
  const email = emailMatch ? emailMatch[0].replace(/\s/g, "").toLowerCase() : "";

  // Phone: a labelled line first, then any mobile number
  let phone = "";
  const phoneLines = [...lines.filter((l) => LABELS.phone.test(l) || /\b(?:mob|ph|tel|cell|call)\b/i.test(l)), ...lines];
  for (const line of phoneLines) {
    const m = line.match(MOBILE);
    if (m) {
      phone = `${m[1]} ${m[2]}`;
      break;
    }
  }
  if (!phone) {
    for (const line of lines.filter((l) => LABELS.phone.test(l) || /\b(?:ph|tel)\b/i.test(l))) {
      const m = line.match(LANDLINE);
      if (m) {
        phone = `${m[1]} ${m[2]}`;
        break;
      }
    }
  }

  // Name: labelled only (trade name is how most customers are known)
  const trade = labelled(lines, LABELS.tradeName)?.value ?? "";
  const legal = labelled(lines, LABELS.legalName)?.value ?? "";
  let name = trade || legal;
  if (!name) {
    const ms = lines.find((l) => /^m\s*\/\s*s\.?\s+/i.test(l));
    if (ms) name = ms.replace(/^m\s*\/\s*s\.?\s+/i, "");
  }
  name = name.replace(/[.,;:]+$/, "").trim();
  if (trade && legal && norm(trade) !== norm(legal)) warnings.push(`The legal name is "${legal}". The trade name was used.`);

  // Address: labelled, else the lines around the PIN code
  let address = "";
  let city = "";
  let pincode = "";
  let stateFromText: string | null = null;
  const labelledAddress = labelled(lines, LABELS.address);
  let addressText = "";
  if (labelledAddress) {
    const more: string[] = [labelledAddress.value];
    // The address can continue on the next lines, until another label or a PIN code line ends it.
    for (let i = labelledAddress.line + 1; i < lines.length && more.length < 4; i++) {
      if (PIN.test(more[more.length - 1]) || ANY_LABEL.some((l) => l.test(lines[i]))) break;
      more.push(lines[i]);
    }
    addressText = more.join(", ");
  } else {
    const withoutPhones = (l: string) => l.replace(new RegExp(MOBILE.source, "g"), " ").replace(new RegExp(LANDLINE.source, "g"), " ");
    const pinLine = lines.findIndex((l) => !LABELS.other.test(l) && PIN.test(withoutPhones(l)) && (/[a-z]/i.test(l) || LABELS.pin.test(l)));
    if (pinLine >= 0) {
      const parts = [withoutPhones(lines[pinLine])];
      // Up to 2 lines above, if they look like an address
      for (let i = pinLine - 1; i >= Math.max(0, pinLine - 2); i--) {
        if (ANY_LABEL.some((l) => l.test(lines[i])) || !(ADDRESS_WORDS.test(lines[i]) || /,\s*$/.test(lines[i]))) break;
        parts.unshift(lines[i]);
      }
      addressText = parts.join(", ").replace(LABELS.pin, "");
    }
  }
  const labelledCity = labelled(lines, LABELS.city)?.value;
  const cityOk = !!labelledCity && /^[A-Za-z][A-Za-z .]{1,40}$/.test(labelledCity);
  if (addressText) {
    // With a labelled city, the last part of the address is not the city.
    const split = splitAddress(addressText.replace(/,\s*,/g, ","), !cityOk);
    address = split.street;
    city = split.city;
    pincode = split.pincode;
    stateFromText = split.stateCode;
  }

  // Labelled values win over guesses
  const labelledPin = labelled(lines, LABELS.pin)?.value.match(PIN);
  if (labelledPin) pincode = labelledPin[1] + labelledPin[2];
  if (cityOk) city = tidyCase(labelledCity!.trim());
  const labelledState = labelled(lines, LABELS.state)?.value;
  stateFromText = (labelledState && stateIn(labelledState)) || stateFromText || stateIn(lines.join(" "));

  // State: a valid GSTIN decides
  let stateCode = stateFromText;
  if (gst?.valid) {
    const fromGstin = gst.gstin.slice(0, 2);
    if (stateFromText && stateFromText !== fromGstin) {
      warnings.push(`The address looks like ${stateName(stateFromText)}, but the GSTIN is from ${stateName(fromGstin)}. The state is set from the GSTIN.`);
    }
    stateCode = fromGstin;
  }

  const values: OcrCustomerValues = {
    name: name.slice(0, 200),
    gstin,
    address: address.slice(0, 500),
    city: city.slice(0, 100),
    stateCode,
    pincode,
    phone,
    email,
  };
  const found = Object.values(values).filter(Boolean).length;
  return { values, found, warnings };
}
