import { cache } from "react";
import { db } from "./db";
import { fiscalYearLabel, fiscalYearStart, monthIndex } from "./bs";
import { planReorder, type ReorderPlan, type ReorderSettings } from "./reorder";

export const UNCLASSIFIED = "Unclassified";
export const NO_SUB_GROUP = "No sub group";

export type Filters = { group?: string; sub?: string; q?: string; customer?: string };

export function readFilters(sp: Record<string, string | string[] | undefined>): Filters {
  const one = (k: string) => {
    const v = sp[k];
    const s = (Array.isArray(v) ? v[0] : v)?.trim();
    return s ? s : undefined;
  };
  return { group: one("group"), sub: one("sub"), q: one("q"), customer: one("customer") };
}

export type Context = {
  currentFy: string | null;
  previousFy: string | null;
  currentMonth: number | null;     // month index of the latest movement
  asOfMiti: string | null;
  asOfDate: string | null;
};

/** Cached per request: the layout and the page both need it. */
export const getContext = cache(async (): Promise<Context> => {
  const sql = db();
  const [row] = await sql`
    select t.fiscal_year, t.bs_year, t.bs_month, t.bs_day, t.fiscal_month, t.v_date::text as v_date
    from stock_txn t join stock_v_current_fy c on t.fiscal_year = c.fiscal_year
    where t.fiscal_month > 0
    order by t.bs_year desc, t.bs_month desc, t.bs_day desc, t.v_date desc nulls last
    limit 1`;
  if (!row) {
    const [fy] = await sql`select fiscal_year from stock_v_current_fy`;
    const cur = fy?.fiscal_year ?? null;
    return { currentFy: cur, previousFy: cur ? fiscalYearLabel(fiscalYearStart(cur) - 1) : null, currentMonth: cur ? monthIndex(cur, 1) : null, asOfMiti: null, asOfDate: null };
  }
  const cur = row.fiscal_year as string;
  return {
    currentFy: cur,
    previousFy: fiscalYearLabel(fiscalYearStart(cur) - 1),
    currentMonth: monthIndex(cur, Number(row.fiscal_month)),
    asOfMiti: `${row.bs_day}/${String(row.bs_month).padStart(2, "0")}/${row.bs_year}`,
    asOfDate: row.v_date,
  };
});

/**
 * The Groups the reports cover (stock_app_setting "report_groups", a JSON list of Group names).
 * Null means every Group, including unclassified products. Set on the Import and setup page.
 */
export const getReportGroups = cache(async (): Promise<string[] | null> => {
  const [row] = await db()`select value from stock_app_setting where key = 'report_groups'`;
  if (!row) return null;
  try {
    const list = JSON.parse(row.value);
    return Array.isArray(list) && list.length ? list.map(String) : null;
  } catch {
    return null;
  }
});

export async function getFilterOptions() {
  const sql = db();
  const only = await getReportGroups();
  const [groups, customers] = await Promise.all([sql<{ group_name: string; sub_group: string }[]>`
    select distinct coalesce(group_name, ${UNCLASSIFIED}) as group_name, coalesce(sub_group, ${NO_SUB_GROUP}) as sub_group
    from stock_product p where coalesce(product_type, '') <> 'SV' ${groupLimit(only)}
    order by 1, 2`,
  sql<{ gl_code: string; gl_name: string }[]>`
    select distinct s.gl_code, coalesce(g.gl_name, s.gl_code) as gl_name
    from stock_v_sales_monthly s left join stock_gl_account g on g.gl_code = s.gl_code
    where s.gl_code is not null
    order by 2`]);
  return { groups: [...groups], customers: [...customers] };
}

/** Limits product alias `p` to the Groups the reports cover. */
function groupLimit(only: string[] | null) {
  const sql = db();
  return only ? sql`and coalesce(p.group_name, ${UNCLASSIFIED}) in ${sql(only)}` : sql``;
}

/** SQL condition limiting product alias `p` to the filters and the report Groups. */
function productWhere(f: Filters, only: string[] | null) {
  const sql = db();
  const like = f.q ? `%${f.q}%` : null;
  return sql`
    coalesce(p.product_type, '') <> 'SV'
    ${groupLimit(only)}
    ${f.group ? sql`and coalesce(p.group_name, ${UNCLASSIFIED}) = ${f.group}` : sql``}
    ${f.sub ? sql`and coalesce(p.sub_group, ${NO_SUB_GROUP}) = ${f.sub}` : sql``}
    ${like ? sql`and (p.product_name ilike ${like} or p.product_code ilike ${like})` : sql``}`;
}

export type ProductRow = {
  product_code: string;
  product_name: string;
  unit: string | null;
  group_name: string;
  sub_group: string;
};

export type PlannedProduct = ProductRow & {
  stock: number;
  pipelineTotal: number;
  plan: ReorderPlan;
  settings: ReorderSettings;
};

async function defaultSettings(): Promise<ReorderSettings> {
  const rows = await db()`select key, value from stock_app_setting`;
  const m = new Map(rows.map((r) => [r.key as string, Number(r.value)]));
  return {
    leadTimeMonths: m.get("default_lead_time_months") ?? 2,
    safetyMonths: m.get("default_safety_months") ?? 1,
    coverMonths: m.get("default_cover_months") ?? 3,
    moq: m.get("default_moq") ?? 1,
    overstockMonths: m.get("overstock_months") ?? 9,
  };
}

/** Every product that has stock or movement in the last two years, with its reorder plan. */
export async function loadPlans(f: Filters, ctx: Context): Promise<PlannedProduct[]> {
  if (!ctx.currentFy || ctx.currentMonth === null) return [];
  const sql = db();
  const fys = [ctx.currentFy, ctx.previousFy!];
  const [only, defaults] = await Promise.all([getReportGroups(), defaultSettings()]);

  // The three reads are independent, so they run at the same time.
  const [products, sales, pipe] = await Promise.all([sql`
    select p.product_code, p.product_name, p.unit,
           coalesce(p.group_name, ${UNCLASSIFIED}) as group_name,
           coalesce(p.sub_group, ${NO_SUB_GROUP}) as sub_group,
           p.lead_time_months::float8 as lead, p.safety_months::float8 as safety,
           p.cover_months::float8 as cover, p.moq::float8 as moq,
           coalesce(s.stock_qty, 0)::float8 as stock
    from stock_product p
    left join stock_v_balance s on s.product_code = p.product_code
    where ${productWhere(f, only)}
      and (coalesce(s.stock_qty, 0) <> 0
           or exists (select 1 from stock_txn t where t.product_code = p.product_code and t.fiscal_year in ${sql(fys)}))
    order by 4, 5, p.product_name`,
  sql`
    select s.product_code, s.fiscal_year, s.fiscal_month, sum(s.net_qty)::float8 as qty
    from stock_v_sales_monthly s join stock_product p on p.product_code = s.product_code
    where s.fiscal_year in ${sql(fys)} and ${productWhere(f, only)}
    group by 1, 2, 3`,
  sql`
    select product_code, expected_fiscal_year, expected_fiscal_month, qty::float8 as qty from stock_v_pipeline_open`]);
  const salesBy = new Map<string, Map<number, number>>();
  for (const r of sales) {
    const m = salesBy.get(r.product_code) ?? new Map<number, number>();
    m.set(monthIndex(r.fiscal_year, r.fiscal_month), r.qty);
    salesBy.set(r.product_code, m);
  }

  const pipeBy = new Map<string, Map<number, number>>();
  for (const r of pipe) {
    const m = pipeBy.get(r.product_code) ?? new Map<number, number>();
    // Lots already overdue count as arriving this month.
    const idx = Math.max(ctx.currentMonth, monthIndex(r.expected_fiscal_year, r.expected_fiscal_month));
    m.set(idx, (m.get(idx) ?? 0) + r.qty);
    pipeBy.set(r.product_code, m);
  }

  return products.map((p) => {
    const settings: ReorderSettings = {
      leadTimeMonths: p.lead ?? defaults.leadTimeMonths,
      safetyMonths: p.safety ?? defaults.safetyMonths,
      coverMonths: p.cover ?? defaults.coverMonths,
      moq: p.moq ?? defaults.moq,
      overstockMonths: defaults.overstockMonths,
    };
    const s = salesBy.get(p.product_code) ?? new Map<number, number>();
    const pl = pipeBy.get(p.product_code) ?? new Map<number, number>();
    const plan = planReorder({
      stock: p.stock, sales: s, pipeline: pl, currentMonth: ctx.currentMonth!,
      soldThisMonth: s.get(ctx.currentMonth!) ?? 0, settings,
    });
    return {
      product_code: p.product_code, product_name: p.product_name, unit: p.unit,
      group_name: p.group_name, sub_group: p.sub_group,
      stock: p.stock, pipelineTotal: [...pl.values()].reduce((a, b) => a + b, 0), plan, settings,
    };
  });
}

/** How many products were in stock, and how many negative, at the end of each finished month of this year. */
export async function loadStockHistory(f: Filters, ctx: Context) {
  if (!ctx.currentFy || ctx.currentMonth === null) return [];
  const sql = db();
  const only = await getReportGroups();
  const rows = await sql`
    select t.product_code, t.fiscal_month::int as fiscal_month, sum(t.qty * t.direction)::float8 as qty
    from stock_txn t join stock_product p on p.product_code = t.product_code
    where t.fiscal_year = ${ctx.currentFy} and ${productWhere(f, only)}
    group by 1, 2
    order by 2`;
  const done = (ctx.currentMonth - monthIndex(ctx.currentFy, 1)); // months before the current one
  const balance = new Map<string, number>();
  const out: { month: number; inStock: number; negative: number }[] = [];
  let next = 0;
  for (let m = 1; m <= done; m++) {
    // Month 0 is the opening balance.
    for (; next < rows.length && rows[next].fiscal_month <= m; next++) balance.set(rows[next].product_code, (balance.get(rows[next].product_code) ?? 0) + rows[next].qty);
    const all = [...balance.values()].map((n) => Math.round(n * 1000) / 1000);
    out.push({ month: monthIndex(ctx.currentFy, m), inStock: all.filter((n) => n > 0).length, negative: all.filter((n) => n < 0).length });
  }
  return out;
}

export type MonthlyProduct = ProductRow & { previous: number[]; current: number[] };

/** Net sales quantity by fiscal month for both years, per product. */
export async function loadSalesPattern(f: Filters, ctx: Context): Promise<MonthlyProduct[]> {
  if (!ctx.currentFy) return [];
  const sql = db();
  const only = await getReportGroups();
  const rows = await sql`
    select p.product_code, p.product_name, p.unit,
           coalesce(p.group_name, ${UNCLASSIFIED}) as group_name,
           coalesce(p.sub_group, ${NO_SUB_GROUP}) as sub_group,
           s.fiscal_year, s.fiscal_month, sum(s.net_qty)::float8 as qty
    from stock_v_sales_monthly s join stock_product p on p.product_code = s.product_code
    where s.fiscal_year in ${sql([ctx.currentFy, ctx.previousFy!])}
      and ${productWhere(f, only)}
      ${f.customer ? sql`and s.gl_code = ${f.customer}` : sql``}
    group by 1, 2, 3, 4, 5, 6, 7
    order by 4, 5, 2`;
  const by = new Map<string, MonthlyProduct>();
  for (const r of rows) {
    let p = by.get(r.product_code);
    if (!p) {
      p = { product_code: r.product_code, product_name: r.product_name, unit: r.unit, group_name: r.group_name, sub_group: r.sub_group, previous: Array(12).fill(0), current: Array(12).fill(0) };
      by.set(r.product_code, p);
    }
    const arr = r.fiscal_year === ctx.currentFy ? p.current : p.previous;
    arr[r.fiscal_month - 1] += r.qty;
  }
  return [...by.values()];
}

export type SalesFact = {
  fiscal_year: string; fiscal_month: number; product_code: string; product_name: string; unit: string | null;
  group_name: string; sub_group: string; gl_code: string | null; gl_name: string; qty: number; amount: number;
};

/** Monthly sales facts for both years, for the sales dashboard. */
export async function loadSalesFacts(f: Filters, ctx: Context): Promise<SalesFact[]> {
  if (!ctx.currentFy) return [];
  const sql = db();
  const only = await getReportGroups();
  const rows = await sql<SalesFact[]>`
    select s.fiscal_year, s.fiscal_month::int as fiscal_month, p.product_code, p.product_name, p.unit,
           coalesce(p.group_name, ${UNCLASSIFIED}) as group_name,
           coalesce(p.sub_group, ${NO_SUB_GROUP}) as sub_group,
           s.gl_code, coalesce(g.gl_name, s.gl_code, 'Unknown') as gl_name,
           s.net_qty::float8 as qty, s.net_amount::float8 as amount
    from stock_v_sales_monthly s
    join stock_product p on p.product_code = s.product_code
    left join stock_gl_account g on g.gl_code = s.gl_code
    where s.fiscal_year in ${sql([ctx.currentFy, ctx.previousFy!])}
      and ${productWhere(f, only)}
      ${f.customer ? sql`and s.gl_code = ${f.customer}` : sql``}`;
  return [...rows];
}
