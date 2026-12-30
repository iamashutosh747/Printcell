// Nepali (Bikram Sambat) fiscal calendar helpers.
// The fiscal year starts on 1 Shrawan (BS month 4) and ends on the last day of Asar (BS month 3).

export const FISCAL_MONTHS = [
  "Shrawan", "Bhadra", "Asoj", "Kartik", "Mangsir", "Poush",
  "Magh", "Falgun", "Chaitra", "Baisakh", "Jestha", "Asar",
] as const;

/** Name of a fiscal month, 1 = Shrawan ... 12 = Asar (wraps for values outside 1..12). */
export function fiscalMonthName(fm: number): string {
  return FISCAL_MONTHS.at((((fm - 1) % 12) + 12) % 12)!;
}

/** Calendar BS month (Baisakh = 1) to fiscal month (Shrawan = 1). */
export function toFiscalMonth(bsMonth: number): number {
  return ((bsMonth - 4 + 12) % 12) + 1;
}

/** "2083-84" for a fiscal year starting in BS 2083. */
export function fiscalYearLabel(startYear: number): string {
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

/** BS year the fiscal year starts in: "2083-84" -> 2083. */
export function fiscalYearStart(label: string): number {
  const n = parseInt(label, 10);
  if (!Number.isFinite(n)) throw new Error(`Bad fiscal year label: ${label}`);
  return n;
}

/** Fiscal year a BS date falls in. */
export function fiscalYearOf(bsYear: number, bsMonth: number): string {
  return fiscalYearLabel(bsMonth >= 4 ? bsYear : bsYear - 1);
}

/** Parse a "dd/mm/yyyy" BS date (V_Miti). Returns null when malformed. */
export function parseMiti(v: unknown): { year: number; month: number; day: number } | null {
  const m = String(v ?? "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const day = Number(m[1]), month = Number(m[2]), year = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 32) return null;
  return { year, month, day };
}

/** A month as one number, so months can be added across fiscal years. */
export function monthIndex(fiscalYear: string, fiscalMonth: number): number {
  return fiscalYearStart(fiscalYear) * 12 + (fiscalMonth - 1);
}

export function fromMonthIndex(idx: number): { fiscalYear: string; fiscalMonth: number } {
  return { fiscalYear: fiscalYearLabel(Math.floor(idx / 12)), fiscalMonth: (idx % 12) + 1 };
}

/** "Mangsir 2083" style label for a month index. */
export function monthIndexLabel(idx: number): string {
  const { fiscalYear, fiscalMonth } = fromMonthIndex(idx);
  const start = fiscalYearStart(fiscalYear);
  const bsYear = fiscalMonth <= 9 ? start : start + 1; // Baisakh onwards is the next BS year
  return `${fiscalMonthName(fiscalMonth)} ${bsYear}`;
}
