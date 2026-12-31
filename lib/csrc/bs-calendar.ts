// Bikram Sambat <-> Gregorian conversion, ported unchanged from the CSRC app (data covers BS 2000-2090).

export type BsDate = { year: number; month: number; date: number };

const BS_MONTH_DAYS: Record<number, number[]> = {2000:[30,32,31,32,31,30,30,30,29,30,29,31],2001:[31,31,32,31,31,31,30,29,30,29,30,30],2002:[31,31,32,32,31,30,30,29,30,29,30,30],2003:[31,32,31,32,31,30,30,30,29,29,30,31],2004:[30,32,31,32,31,30,30,30,29,30,29,31],2005:[31,31,32,31,31,31,30,29,30,29,30,30],2006:[31,31,32,32,31,30,30,29,30,29,30,30],2007:[31,32,31,32,31,30,30,30,29,29,30,31],2008:[31,31,31,32,31,31,29,30,30,29,29,31],2009:[31,31,32,31,31,31,30,29,30,29,30,30],2010:[31,31,32,32,31,30,30,29,30,29,30,30],2011:[31,32,31,32,31,30,30,30,29,29,30,31],2012:[31,31,31,32,31,31,29,30,30,29,30,30],2013:[31,31,32,31,31,31,30,29,30,29,30,30],2014:[31,31,32,32,31,30,30,29,30,29,30,30],2015:[31,32,31,32,31,30,30,30,29,29,30,31],2016:[31,31,31,32,31,31,29,30,30,29,30,30],2017:[31,31,32,31,31,31,30,29,30,29,30,30],2018:[31,32,31,32,31,30,30,29,30,29,30,30],2019:[31,32,31,32,31,30,30,30,29,30,29,31],2020:[31,31,31,32,31,31,30,29,30,29,30,30],2021:[31,31,32,31,31,31,30,29,30,29,30,30],2022:[31,32,31,32,31,30,30,30,29,29,30,30],2023:[31,32,31,32,31,30,30,30,29,30,29,31],2024:[31,31,31,32,31,31,30,29,30,29,30,30],2025:[31,31,32,31,31,31,30,29,30,29,30,30],2026:[31,32,31,32,31,30,30,30,29,29,30,31],2027:[30,32,31,32,31,30,30,30,29,30,29,31],2028:[31,31,32,31,31,31,30,29,30,29,30,30],2029:[31,31,32,31,32,30,30,29,30,29,30,30],2030:[31,32,31,32,31,30,30,30,29,29,30,31],2031:[30,32,31,32,31,30,30,30,29,30,29,31],2032:[31,31,32,31,31,31,30,29,30,29,30,30],2033:[31,31,32,32,31,30,30,29,30,29,30,30],2034:[31,32,31,32,31,30,30,30,29,29,30,31],2035:[30,32,31,32,31,31,29,30,30,29,29,31],2036:[31,31,32,31,31,31,30,29,30,29,30,30],2037:[31,31,32,32,31,30,30,29,30,29,30,30],2038:[31,32,31,32,31,30,30,30,29,29,30,31],2039:[31,31,31,32,31,31,29,30,30,29,30,30],2040:[31,31,32,31,31,31,30,29,30,29,30,30],2041:[31,31,32,32,31,30,30,29,30,29,30,30],2042:[31,32,31,32,31,30,30,30,29,29,30,31],2043:[31,31,31,32,31,31,29,30,30,29,30,30],2044:[31,31,32,31,31,31,30,29,30,29,30,30],2045:[31,32,31,32,31,30,30,29,30,29,30,30],2046:[31,32,31,32,31,30,30,30,29,29,30,31],2047:[31,31,31,32,31,31,30,29,30,29,30,30],2048:[31,31,32,31,31,31,30,29,30,29,30,30],2049:[31,32,31,32,31,30,30,30,29,29,30,30],2050:[31,32,31,32,31,30,30,30,29,30,29,31],2051:[31,31,31,32,31,31,30,29,30,29,30,30],2052:[31,31,32,31,31,31,30,29,30,29,30,30],2053:[31,32,31,32,31,30,30,30,29,29,30,30],2054:[31,32,31,32,31,30,30,30,29,30,29,31],2055:[31,31,32,31,31,31,30,29,30,29,30,30],2056:[31,31,32,31,32,30,30,29,30,29,30,30],2057:[31,32,31,32,31,30,30,30,29,29,30,31],2058:[30,32,31,32,31,30,30,30,29,30,29,31],2059:[31,31,32,31,31,31,30,29,30,29,30,30],2060:[31,31,32,32,31,30,30,29,30,29,30,30],2061:[31,32,31,32,31,30,30,30,29,29,30,31],2062:[30,32,31,32,31,31,29,30,29,30,29,31],2063:[31,31,32,31,31,31,30,29,30,29,30,30],2064:[31,31,32,32,31,30,30,29,30,29,30,30],2065:[31,32,31,32,31,30,30,30,29,29,30,31],2066:[31,31,31,32,31,31,29,30,30,29,29,31],2067:[31,31,32,31,31,31,30,29,30,29,30,30],2068:[31,31,32,32,31,30,30,29,30,29,30,30],2069:[31,32,31,32,31,30,30,30,29,29,30,31],2070:[31,31,31,32,31,31,29,30,30,29,30,30],2071:[31,31,32,31,31,31,30,29,30,29,30,30],2072:[31,32,31,32,31,30,30,29,30,29,30,30],2073:[31,32,31,32,31,30,30,30,29,29,30,31],2074:[31,31,31,32,31,31,30,29,30,29,30,30],2075:[31,31,32,31,31,31,30,29,30,29,30,30],2076:[31,32,31,32,31,30,30,30,29,29,30,30],2077:[31,32,31,32,31,30,30,30,29,30,29,31],2078:[31,31,31,32,31,31,30,29,30,29,30,30],2079:[31,31,32,31,31,31,30,29,30,29,30,30],2080:[31,32,31,32,31,30,30,30,29,29,30,30],2081:[31,32,31,32,31,30,30,30,29,30,29,31],2082:[31,31,32,31,31,31,30,29,30,29,30,30],2083:[31,31,32,31,31,31,30,29,30,29,30,30],2084:[31,32,31,32,31,30,30,30,29,29,30,31],2085:[30,32,31,32,31,30,30,30,29,30,29,31],2086:[31,31,32,31,31,31,30,29,30,29,30,30],2087:[31,31,32,31,31,31,30,30,29,30,30,30],2088:[30,31,32,32,30,31,30,30,29,30,30,30],2089:[30,32,31,32,31,30,30,30,29,30,30,30],2090:[30,32,31,32,31,30,30,30,29,30,30,30]};

const BS_MONTH_NAMES = ["Baisakh","Jestha","Asar","Shrawan","Bhadra","Aswin","Kartik","Mangsir","Poush","Magh","Falgun","Chaitra"];
const BS_MONTH_SHORT = ["Bai","Jes","Asa","Shr","Bhd","Asw","Kar","Man","Pou","Mag","Fal","Cha"];

const EPOCH_YEAR = 2000;
const EPOCH_AD = { year: 1943, month: 3, date: 13 }; // month is 0-indexed (April)
const MIN_YEAR = 2000, MAX_YEAR = 2089; // 2090 kept only as a boundary row

function daysInBsMonth(year: number, monthIdx: number /* 0-11 */) {
  const row = BS_MONTH_DAYS[year];
  if (!row) return null;
  return row[monthIdx];
}

function daysInBsYear(year: number) {
  const row = BS_MONTH_DAYS[year];
  if (!row) return null;
  return row.reduce((a, b) => a + b, 0);
}

// Days passed since epoch (BS 2000-01-01) for a given BS date (1-indexed month/date)
function bsToDaysPassed(year: number, month: number, date: number) {
  if (year < MIN_YEAR || year > MAX_YEAR) return null;
  let days = 0;
  for (let y = EPOCH_YEAR; y < year; y++) {
    const d = daysInBsYear(y);
    if (d == null) return null;
    days += d;
  }
  for (let m = 0; m < month - 1; m++) {
    const d = daysInBsMonth(year, m);
    if (d == null) return null;
    days += d;
  }
  days += date;
  return days; // 1 == BS 2000-01-01
}

function daysPassedToBs(daysPassed: number): BsDate | null {
  let year = EPOCH_YEAR;
  let remaining = daysPassed;
  while (true) {
    const yearDays = daysInBsYear(year);
    if (yearDays == null) return null;
    if (remaining <= yearDays) break;
    remaining -= yearDays;
    year++;
    if (year > MAX_YEAR + 1) return null;
  }
  let month = 1;
  while (true) {
    const monthDays = daysInBsMonth(year, month - 1);
    if (monthDays == null) return null;
    if (remaining <= monthDays) break;
    remaining -= monthDays;
    month++;
  }
  return { year, month, date: remaining };
}

function adDaysPassed(y: number, m: number, d: number) {
  // m is 0-indexed (JS Date convention). BS 2000-01-01 (daysPassed=1) = AD 1943-04-14.
  const diffMs = Date.UTC(y, m, d) - Date.UTC(EPOCH_AD.year, EPOCH_AD.month, EPOCH_AD.date);
  return Math.round(diffMs / 86400000);
}

function daysPassedToAd(daysPassed: number) {
  const d = new Date(Date.UTC(EPOCH_AD.year, EPOCH_AD.month, EPOCH_AD.date + daysPassed));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth(), date: d.getUTCDate() };
}

/** Convert an AD Date (or yyyy-mm-dd string) to {year, month(1-12), date} in BS. */
export function adToBs(input: Date | string) {
  const d = (input instanceof Date) ? input : parseIsoDate(input);
  if (!d) return null;
  const passed = adDaysPassed(d.getFullYear(), d.getMonth(), d.getDate());
  return daysPassedToBs(passed);
}

/** Convert a BS {year, month(1-12), date} to a JS Date (local midnight). */
export function bsToAd(year: number, month: number, date: number) {
  const passed = bsToDaysPassed(year, month, date);
  if (passed == null) return null;
  const ad = daysPassedToAd(passed);
  return new Date(ad.year, ad.month, ad.date);
}

export function bsLastDayOfMonth(year: number, month: number) {
  return daysInBsMonth(year, month - 1);
}

export function parseIsoDate(s: string | Date | null | undefined): Date | null {
  if (!s) return null;
  if (s instanceof Date) return s;
  const [y, m, d] = String(s).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export function fmtIso(d: Date) {
  const yy = d.getFullYear(), mm = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/** Human-readable BS string, e.g. "12 Kartik 2082" */
export function bsLabel(bs: BsDate | null) {
  if (!bs) return '—';
  return `${bs.date} ${BS_MONTH_NAMES[bs.month - 1]} ${bs.year}`;
}

export function bsLabelShort(bs: BsDate | null) {
  if (!bs) return '—';
  return `${bs.date} ${BS_MONTH_SHORT[bs.month - 1]} ${bs.year}`;
}

/** Nepal's fiscal year (Shrawan 1 - Ashar end) that a given AD date falls in. Returns the starting BS year. */
export function fiscalYearOf(adDate: Date) {
  const bs = adToBs(adDate);
  if (!bs) return null;
  return bs.month >= 4 ? bs.year : bs.year - 1;
}

/** The 12 BS months (Shrawan..Ashar) of a fiscal year, each with AD start/end. */
export function fiscalYearMonths(fy: number) {
  const seq: { y: number; m: number }[] = [];
  for (let m = 4; m <= 12; m++) seq.push({ y: fy, m });
  for (let m = 1; m <= 3; m++) seq.push({ y: fy + 1, m });
  return seq.map(s => {
    const start = bsToAd(s.y, s.m, 1);
    const lastDay = bsLastDayOfMonth(s.y, s.m);
    const end = lastDay ? bsToAd(s.y, s.m, lastDay) : null;
    return { year: s.y, month: s.m, label: BS_MONTH_SHORT[s.m - 1], start: start!, end: end! };
  }).filter(m => m.start && m.end);
}
