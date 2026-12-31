// Matching lines read from a supplier's proforma invoice (PFI) to our stock products.
// Pure functions, so they can be unit tested without a database.

export type MatchProduct = { product_code: string; product_name: string; unit: string | null };
export type Candidate = MatchProduct & { score: number };
export type MapEntry = { supplier_item_code: string; product_code: string; factor: number };

export type LineMatch = {
  product_code: string | null;  // pre-selected product, null when nothing is close enough
  factor: number;               // our stock units per PFI unit
  how: "remembered" | "code" | "name" | "none";
  candidates: Candidate[];      // best guesses by name, best first
};

/**
 * Lower case, units and punctuation dropped, sizes split into their numbers:
 * "945MM X 700MM X .27" and "700 x 945 x 0.27 mm" both give the numbers 945, 700 and 0.27.
 */
export function normalize(s: string | null | undefined): string {
  return String(s ?? "")
    .toLowerCase()
    .replace(/(\d),(\d{3})\b/g, "$1$2")                 // 1,030 -> 1030
    .replace(/(^|[^\d])\.(\d)/g, "$10.$2")              // .27 -> 0.27
    .replace(/(\d)\s*(mm|mtrs?|cm|gsm|kgs?)\b/g, "$1 $2")
    .replace(/\b(mm|mtrs?|cm)\b/g, " ")
    .replace(/(\d)\s*[x×*]\s*(?=\d)/g, "$1 ")          // 945x700 -> 945 700
    .replace(/\b(\d+(?:\.\d+)?)([a-z]+)\b/g, "$1 $2")      // 40sht -> 40 sht, 25ltrs -> 25 ltrs (but d50 stays d50)
    .replace(/[^a-z0-9.]+/g, " ")
    .replace(/(^|\s)\.+|\.+(?=\s|$)/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** Key a supplier is remembered by: its name, normalised. */
export function supplierKey(name: string | null | undefined): string {
  return normalize(name) || "unknown";
}

/** Key a supplier's item is remembered by: its item code, or its description when it has none. */
export function itemKey(code: string | null | undefined, description: string | null | undefined): string {
  const c = normalize(code);
  return c ? `code:${c}` : `desc:${normalize(description)}`;
}

const STOP = new Set(["the", "and", "of", "for", "with", "per", "pcs", "nos", "no", "kg", "kgs", "box", "roll", "rolls"]);

const SAME: Record<string, string> = {
  sheet: "sht", sheets: "sht", shts: "sht", l: "ltr", ltrs: "ltr", lt: "ltr", litre: "ltr", litres: "ltr", liter: "ltr", liters: "ltr",
  plates: "plate", blankets: "blanket", developers: "developer",
};

function tokens(s: string): string[] {
  return normalize(s)
    .split(" ")
    .map((t) => SAME[t] ?? t)
    .filter((t) => t && !STOP.has(t))
    .map((t) => (/^\d+(\.\d+)?$/.test(t) ? String(Number(t)) : t)); // 0.30 -> 0.3, 070 -> 70
}

const isNumberish = (t: string) => /\d/.test(t);

/**
 * How alike a PFI description and a product name are, 0..1.
 * Token overlap (Dice), where tokens holding digits (sizes, gsm, thickness, shade codes) weigh double,
 * because they are what tells one plate or paper size from the next.
 */
export function similarity(a: string, b: string): number {
  const ta = tokens(a), tb = tokens(b);
  if (!ta.length || !tb.length) return 0;
  const w = (t: string) => (isNumberish(t) ? 2 : 1);
  const setB = new Set(tb);
  const setA = new Set(ta);
  let shared = 0;
  for (const t of setA) if (setB.has(t)) shared += w(t);
  // Partial credit for a word that starts the other (e.g. "blanket" / "blankets").
  for (const t of setA) {
    if (setB.has(t) || isNumberish(t) || t.length < 4) continue;
    for (const u of setB) if (!setA.has(u) && u.length >= 4 && (u.startsWith(t) || t.startsWith(u))) { shared += 0.8; break; }
  }
  const total = [...setA].reduce((n, t) => n + w(t), 0) + [...setB].reduce((n, t) => n + w(t), 0);
  return Math.min(1, (2 * shared) / total);
}

/** Best name matches for a description, best first. */
export function rankProducts(description: string, products: MatchProduct[], limit = 5): Candidate[] {
  return products
    .map((p) => ({ ...p, score: similarity(description, p.product_name) }))
    .filter((c) => c.score > 0.15)
    .sort((x, y) => y.score - x.score || x.product_name.localeCompare(y.product_name))
    .slice(0, limit);
}

/** Pre-selects a product only when the best name match is good and clearly ahead of the next one. */
export const AUTO_PICK = 0.6;
const AUTO_MARGIN = 0.08;

export function matchLine(
  line: { item_code: string | null; description: string },
  products: MatchProduct[],
  remembered: Map<string, MapEntry>,
): LineMatch {
  const candidates = rankProducts(`${line.description} ${line.item_code ?? ""}`, products);
  const known = remembered.get(itemKey(line.item_code, line.description));
  if (known && products.some((p) => p.product_code === known.product_code)) {
    return { product_code: known.product_code, factor: known.factor, how: "remembered", candidates };
  }
  const code = normalize(line.item_code);
  const byCode = code ? products.find((p) => normalize(p.product_code) === code) : undefined;
  if (byCode) return { product_code: byCode.product_code, factor: 1, how: "code", candidates };
  const [best, next] = candidates;
  if (best && best.score >= AUTO_PICK && (!next || best.score - next.score >= AUTO_MARGIN)) {
    return { product_code: best.product_code, factor: 1, how: "name", candidates };
  }
  return { product_code: null, factor: 1, how: "none", candidates };
}

/** Checks a line's lots add up to its quantity in our units. Returns what is still to allot (0 = balanced). */
export function lotBalance(total: number, lots: { qty: number }[]): number {
  const want = round(total);
  const got = round(lots.reduce((n, l) => n + (Number.isFinite(l.qty) ? l.qty : 0), 0));
  return round(want - got);
}

export function round(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}
