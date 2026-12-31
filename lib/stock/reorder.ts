// Reorder plan: seasonal weighted moving average forecast, projected stock with pipeline,
// need month, order-by month and suggested quantity. Pure functions, no database access.

export type ReorderSettings = {
  leadTimeMonths: number;
  safetyMonths: number;
  coverMonths: number;
  moq: number;
  /** More months of cover than this counts as overstock. */
  overstockMonths: number;
};

export type ReorderInput = {
  stock: number;
  /** Net sales by month index (see monthIndex in bs.ts), covering last year and this year. */
  sales: Map<number, number>;
  /** Open pipeline quantity by expected month index. */
  pipeline: Map<number, number>;
  /** Month index of the current (incomplete) month. */
  currentMonth: number;
  /** Net sales already made in the current month. */
  soldThisMonth: number;
  settings: ReorderSettings;
};

export type ReorderStatus = "Order now" | "Order soon" | "OK" | "Overstock" | "Occasional" | "No movement";

export type ReorderPlan = {
  seasonality: number[];          // index 0 = fiscal month 1 (Shrawan)
  baseRate: number;               // deseasonalised monthly sales
  months: { month: number; forecast: number; pipeline: number; closing: number }[];
  avgForecast: number;
  safetyStock: number;
  monthsOfCover: number | null;
  needMonth: number | null;
  orderByMonth: number | null;
  suggestedQty: number;
  status: ReorderStatus;
};

export const HORIZON = 12;
export const SHOWN_MONTHS = 6;
// Last 6 complete months, most recent first. Six months (not three) because many items sell
// in lumps, and a three-month window drops them to zero between orders.
const WEIGHTS = [6, 5, 4, 3, 2, 1];
const S_MIN = 0.5;
const S_MAX = 2;
const MIN_SELLING_MONTHS = 6;
const MIN_STEADY_MONTHS = 2;

const fiscalSlot = (monthIdx: number) => ((monthIdx % 12) + 12) % 12;

/**
 * Seasonality index per fiscal month from the 12 months of the previous fiscal year:
 * that month's sales over the year's monthly average, clamped to [0.5, 2].
 * Products that sold in fewer than 6 months last year get a flat 1.0.
 */
export function seasonality(sales: Map<number, number>, lastYearStart: number): number[] {
  const ly = Array.from({ length: 12 }, (_, i) => Math.max(0, sales.get(lastYearStart + i) ?? 0));
  const sellingMonths = ly.filter((q) => q > 0).length;
  const avg = ly.reduce((a, b) => a + b, 0) / 12;
  if (sellingMonths < MIN_SELLING_MONTHS || avg <= 0) return Array(12).fill(1);
  return ly.map((q) => Math.min(S_MAX, Math.max(S_MIN, q / avg)));
}

export function planReorder(input: ReorderInput): ReorderPlan {
  const { stock, sales, pipeline, currentMonth, soldThisMonth, settings } = input;
  const currentFyStart = currentMonth - fiscalSlot(currentMonth);
  const S = seasonality(sales, currentFyStart - 12);

  // Base rate: last 6 complete months, each deseasonalised, weighted 6 / 5 / 4 / 3 / 2 / 1.
  let num = 0;
  WEIGHTS.forEach((w, i) => {
    const m = currentMonth - 1 - i;
    num += (w * Math.max(0, sales.get(m) ?? 0)) / S.at(fiscalSlot(m))!;
  });
  const baseRate = num / WEIGHTS.reduce((a, b) => a + b, 0);

  // Forecast and projected closing stock, month by month.
  const months: ReorderPlan["months"] = [];
  let closing = stock;
  for (let k = 0; k < HORIZON; k++) {
    const month = currentMonth + k;
    let forecast = baseRate * S.at(fiscalSlot(month))!;
    if (k === 0) forecast = Math.max(0, forecast - Math.max(0, soldThisMonth)); // part of this month is already sold
    const pipe = pipeline.get(month) ?? 0;
    closing = closing - forecast + pipe;
    months.push({ month, forecast, pipeline: pipe, closing });
  }

  const shown = months.slice(0, SHOWN_MONTHS);
  const avgForecast = shown.reduce((a, m) => a + baseRate * S.at(fiscalSlot(m.month))!, 0) / shown.length;
  const safetyStock = settings.safetyMonths * avgForecast;
  const monthsOfCover = avgForecast > 0 ? stock / avgForecast : null;

  let needIdx = -1;
  if (avgForecast > 0) needIdx = months.findIndex((m) => m.closing < safetyStock);
  const needMonth = needIdx >= 0 ? months.at(needIdx)!.month : null;
  const orderByMonth = needMonth === null ? null : needMonth - Math.round(settings.leadTimeMonths);

  let suggestedQty = 0;
  if (needIdx >= 0) {
    const before = needIdx === 0 ? stock : months.at(needIdx - 1)!.closing;
    let cover = 0;
    for (let k = needIdx; k < needIdx + Math.max(1, Math.round(settings.coverMonths)); k++) {
      cover += baseRate * S.at(fiscalSlot(currentMonth + k))!;
    }
    const raw = Math.max(0, cover + safetyStock - Math.max(0, before));
    const moq = settings.moq > 0 ? settings.moq : 1;
    suggestedQty = raw > 0 ? Math.ceil(raw / moq - 1e-9) * moq : 0;
  }

  // Sold nothing in the last 6 complete months (and nothing forecast): no movement.
  let recent = 0;
  let sellingMonths = 0;
  for (let i = 1; i <= 6; i++) {
    const q = Math.max(0, sales.get(currentMonth - i) ?? 0);
    recent += q;
    if (q > 0) sellingMonths++;
  }

  let status: ReorderStatus;
  if (avgForecast <= 0 || recent <= 0) status = "No movement";
  // Sold in only one of the last 6 months: a one-off order, not a steady rate to plan on.
  else if (sellingMonths < MIN_STEADY_MONTHS) status = "Occasional";
  else if (orderByMonth !== null && orderByMonth <= currentMonth) status = "Order now";
  else if (orderByMonth !== null && orderByMonth <= currentMonth + 1) status = "Order soon";
  else if (monthsOfCover !== null && monthsOfCover > settings.overstockMonths) status = "Overstock";
  else status = "OK";

  return { seasonality: S, baseRate, months, avgForecast, safetyStock, monthsOfCover, needMonth, orderByMonth, suggestedQty, status };
}
