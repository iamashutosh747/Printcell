// Reading PFI lines from plain text: the text inside a PDF, or rows pasted from the PDF or Excel.
// No outside service. Pure functions, so they can be unit tested.

export type TextLine = { item_code: string | null; description: string; quantity: number; unit: string | null; unit_price: number | null };
export type TextPfi = {
  supplier_name: string | null;
  invoice_no: string | null;
  invoice_date: string | null;
  currency: string | null;
  printed_total_qty: number | null;
  lines: TextLine[];
};

const UNITS = ["sqm", "sq.m", "sq m", "m2", "kg", "kgs", "mt", "mts", "ton", "tons", "pcs", "pc", "nos", "no", "set", "sets", "roll", "rolls",
  "ream", "reams", "rm", "box", "boxes", "pkt", "pkts", "packet", "packets", "sheet", "sheets", "sht", "ltr", "ltrs", "litre", "litres", "l", "can", "cans",
  "drum", "drums", "pail", "pails", "carton", "cartons", "ctn", "ctns", "bag", "bags", "unit", "units", "mtr", "mtrs", "meter", "meters", "lm"];
const UNIT_RE = new RegExp(`^(${UNITS.map((u) => u.replace(".", "\\.")).join("|")})\\.?$`, "i");
const SKIP_RE = /\b(sub\s*-?total|grand\s*total|total|freight|insurance|shipping|handling|discount|vat|gst|igst|cgst|sgst|tax|amount in words|bank|beneficiary|swift|iban|account|terms|payment|delivery|port of|packing charges|advance|balance|round(ed)? off|say\s+(us|usd|inr|eur))\b/i;
const CURRENCY_RE = /\b(USD|US\$|INR|NPR|EUR|CNY|RMB|JPY|GBP)\b/i;

/** "1,234.50" -> 1234.5; anything else -> null. */
export function toNumber(s: string): number | null {
  const t = s.trim().replace(/^(usd|us\$|inr|npr|eur|rs\.?|\$|₹)\s*/i, "").replace(/,/g, "");
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

/** Splits a row into cells: tabs (Excel) or runs of 2+ spaces (PDF text). */
export function cells(row: string): string[] {
  const parts = row.includes("\t") ? row.split("\t") : row.split(/\s{2,}/);
  return parts.map((c) => c.trim()).filter(Boolean);
}

/** A quantity with its unit in one cell, e.g. "1,200 SQM" or "36 PKT". */
function qtyWithUnit(cell: string): { qty: number; unit: string } | null {
  const m = cell.match(/^([\d,]+(?:\.\d+)?)\s*([a-z.]+\d?)$/i);
  if (!m) return null;
  const q = toNumber(m[1]);
  return q !== null && UNIT_RE.test(m[2]) ? { qty: q, unit: m[2].replace(/\.$/, "").toUpperCase() } : null;
}

const hasLetters = (s: string) => /[a-z]{2,}/i.test(s);

/**
 * Reads one row as a product line, or null when it isn't one.
 * Expects the common layout: [S.No] [Item code] Description ... Quantity [Unit] [Rate] [Amount].
 */
export function parseRow(row: string): TextLine | null {
  if (SKIP_RE.test(row)) return null;
  return parseCells(row) ?? parseTokens(row);
}

const CODE_RE = /^(?=.*\d)[A-Z0-9]+(?:[-/.][A-Z0-9]+)+$|^(?=.*\d)(?=.*[A-Z])[A-Z0-9]{5,}$/;

/**
 * Reads a row whose columns are only one space apart (common in PDF text), word by word:
 * [S.No] [Item code] Description Quantity [Unit] [Rate] [Amount], where only numbers follow the quantity and unit.
 */
function parseTokens(row: string): TextLine | null {
  const t = row.split(/\s+/).filter(Boolean);
  const num = (i: number) => (i >= 0 && i < t.length ? toNumber(t[i]) : null);
  const numbersFrom = (i: number) => t.slice(i).every((x) => toNumber(x) !== null) && t.length - i <= 2;
  let qi = -1, unit: string | null = null;
  // A number followed by a unit, with only rate and amount after it.
  for (let i = t.length - 2; i >= 1; i--) {
    if (num(i) !== null && UNIT_RE.test(t[i + 1]) && numbersFrom(i + 2)) { qi = i; unit = t[i + 1].replace(/\.$/, "").toUpperCase(); break; }
  }
  // Or three numbers at the end where quantity x rate = amount.
  if (qi < 0 && t.length >= 4) {
    const [q, r, a] = [num(t.length - 3), num(t.length - 2), num(t.length - 1)];
    if (q !== null && r !== null && a !== null && Math.abs(q * r - a) <= Math.max(1, a * 0.01)) qi = t.length - 3;
  }
  if (qi < 0) return null;
  const quantity = num(qi)!;
  if (!(quantity > 0)) return null;
  const after = t.slice(qi + (unit ? 2 : 1)).map(toNumber).filter((n): n is number => n !== null);
  const unit_price = after.length >= 1 ? after[0] : null;
  let start = 0;
  if (/^\d{1,3}[.)]?$/.test(t[0])) start = 1;
  let item_code: string | null = null;
  if (start < qi - 1 && CODE_RE.test(t[start])) item_code = t[start++];
  const description = t.slice(start, qi).join(" ").replace(/\s*\|\s*$/, "");
  if (!hasLetters(description) || description.length < 4) return null;
  return { item_code, description, quantity, unit, unit_price };
}

function parseCells(row: string): TextLine | null {
  const c = cells(row);
  if (c.length < 2) return null;
  // The description is the longest cell with words in it.
  let di = -1;
  for (let i = 0; i < c.length; i++) if (hasLetters(c[i]) && !UNIT_RE.test(c[i]) && !qtyWithUnit(c[i]) && (di < 0 || c[i].length > c[di].length)) di = i;
  if (di < 0 || c[di].length < 4) return null;
  // Quantity: the first number after the description (with its unit, if the unit is in the same cell or the next).
  let quantity: number | null = null, unit: string | null = null, qi = -1;
  for (let i = di + 1; i < c.length; i++) {
    const both = qtyWithUnit(c[i]);
    if (both) { quantity = both.qty; unit = both.unit; qi = i; break; }
    const n = toNumber(c[i]);
    if (n !== null) {
      quantity = n; qi = i;
      if (c[i + 1] && UNIT_RE.test(c[i + 1])) unit = c[i + 1].replace(/\.$/, "").toUpperCase();
      else if (c[i - 1] && i - 1 !== di && UNIT_RE.test(c[i - 1])) unit = c[i - 1].replace(/\.$/, "").toUpperCase();
      break;
    }
  }
  if (quantity === null || !(quantity > 0)) return null;
  // Rate: the next number after the quantity, when an amount follows it that matches quantity x rate (or there is just one more number).
  const after = c.slice(qi + 1).map(toNumber).filter((n): n is number => n !== null);
  let unit_price: number | null = null;
  if (after.length >= 2 && Math.abs(after[0] * quantity - after[1]) <= Math.max(1, after[1] * 0.01)) unit_price = after[0];
  else if (after.length === 1) unit_price = after[0];
  // Item code: a cell before the description that looks like a code (not a plain serial number).
  const code = c.slice(0, di).reverse().find((x) => /^[A-Z0-9][A-Z0-9\-/.]{2,}$/i.test(x) && !/^\d{1,3}\.?$/.test(x)) ?? null;
  return { item_code: code, description: c[di].replace(/^\d{1,3}[.)]\s+/, ""), quantity, unit, unit_price };
}

/** Reads every product line from rows of text. A row of words only, right after a line, continues its description. */
export function parseLines(text: string): TextLine[] {
  const out: TextLine[] = [];
  let last: TextLine | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const row = raw.replace(/ /g, " ").trimEnd();
    if (!row.trim()) { last = null; continue; }
    const line = parseRow(row);
    if (line) { out.push(line); last = line; continue; }
    const c = cells(row);
    if (last && c.length === 1 && hasLetters(c[0]) && c[0].length < 80 && !SKIP_RE.test(row) && !/:/.test(row)) {
      last.description = `${last.description} ${c[0]}`;
    } else last = null;
  }
  return out;
}

/** Reads the header (supplier, PFI number, date, currency, printed total) and lines from a PFI's text. */
export function parseText(text: string): TextPfi {
  const rows = text.split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
  const invoice_no = text.match(/\b(?:proforma\s+invoice|pro-forma\s+invoice|p\.?\s?f\.?\s?i\.?|p\.?\s?i\.?|invoice)\s*(?:no\.?|number|#)\s*[:.\-]?\s*([A-Z0-9][A-Z0-9\-/._]*)/i)?.[1] ?? null;
  const date = parseDate(text.match(/\bdate[d]?\s*[:.\-]?\s*([0-9]{1,4}[\-/. ][0-9A-Za-z]{1,9}[\-/. ,]+[0-9]{2,4})/i)?.[1] ?? "");
  // "Total Qty 2040 KG", or a "Total 5,140 19,380.00" row with the quantity before the amount.
  const qtyRow = rows.find((r) => /\btotal\s*(qty|quantity)\b/i.test(r));
  const plainRow = rows.find((r) => /^total\b/i.test(r));
  const nums = (r: string) => r.split(/\s+/).map((x) => toNumber(x)).filter((n): n is number => n !== null);
  const totalNums = qtyRow ? nums(qtyRow) : plainRow && nums(plainRow).length >= 2 ? nums(plainRow) : [];
  // The supplier usually heads the first page: the first row with words that isn't a document title.
  const supplier = rows.find((r) => hasLetters(r) && !/proforma|invoice|quotation|^to\b|^date|^page/i.test(r) && r.length <= 80) ?? null;
  return {
    supplier_name: supplier,
    invoice_no,
    invoice_date: date,
    currency: (text.match(CURRENCY_RE)?.[1] ?? null)?.toUpperCase().replace("US$", "USD") ?? null,
    printed_total_qty: totalNums[0] ?? null,
    lines: parseLines(text),
  };
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "20/11/2026", "2026-11-20", "20-Nov-2026", "Nov 20, 2026" -> "2026-11-20"; else null. Day-first for numeric dates. */
export function parseDate(s: string): string | null {
  const t = s.trim().toLowerCase();
  let y: number, m: number, d: number;
  let r = t.match(/^(\d{4})[\-/.](\d{1,2})[\-/.](\d{1,2})$/);
  if (r) [y, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
  else if ((r = t.match(/^(\d{1,2})[\-/.](\d{1,2})[\-/.](\d{2,4})$/))) [d, m, y] = [Number(r[1]), Number(r[2]), Number(r[3])];
  else if ((r = t.match(/^(\d{1,2})[\-/. ]([a-z]{3})[a-z]*[\-/., ]+(\d{2,4})$/))) [d, m, y] = [Number(r[1]), MONTHS.indexOf(r[2]) + 1, Number(r[3])];
  else if ((r = t.match(/^([a-z]{3})[a-z]*[ \-/.]+(\d{1,2}),?[ \-/.]+(\d{2,4})$/))) [m, d, y] = [MONTHS.indexOf(r[1]) + 1, Number(r[2]), Number(r[3])];
  else return null;
  if (y < 100) y += 2000;
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100)) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
