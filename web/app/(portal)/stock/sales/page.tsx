import BarChart from "@/components/stock/BarChart";
import Figures from "@/components/stock/Figures";
import { Card, HBars } from "@/components/dash";
import { trend } from "@/lib/spark";
import FilterBar from "@/components/stock/FilterBar";
import { requirePage } from "@/lib/stock/session";
import { fromMonthIndex, monthIndex, monthIndexLabel } from "@/lib/stock/bs";
import { money, moneyFull, pct, qty } from "@/lib/stock/format";
import { getContext, getFilterOptions, loadSalesFacts, readFilters, type SalesFact } from "@/lib/stock/queries";

type Agg = { key: string; label: string; sub?: string; unit?: string | null; amount: number; qty: number; prevAmount: number; prevQty: number; extra: Set<string> };

function aggregate(facts: SalesFact[], curFy: string, ytd: number, keyOf: (f: SalesFact) => string, labelOf: (f: SalesFact) => { label: string; sub?: string; unit?: string | null }, extraOf?: (f: SalesFact) => string) {
  const m = new Map<string, Agg>();
  for (const f of facts) {
    if (f.fiscal_month > ytd) continue; // same complete months in both years
    const k = keyOf(f);
    let a = m.get(k);
    if (!a) { a = { key: k, ...labelOf(f), amount: 0, qty: 0, prevAmount: 0, prevQty: 0, extra: new Set() }; m.set(k, a); }
    if (f.fiscal_year === curFy) {
      a.amount += f.amount; a.qty += f.qty;
      if (extraOf && f.qty > 0) a.extra.add(extraOf(f));
    } else { a.prevAmount += f.amount; a.prevQty += f.qty; }
  }
  return [...m.values()];
}

export default async function SalesPage({ searchParams }: PageProps<"/stock/sales">) {
  await requirePage("view");
  const filters = readFilters(await searchParams);
  const [ctx, options] = await Promise.all([getContext(), getFilterOptions()]);
  const facts = await loadSalesFacts(filters, ctx);
  const curFy = ctx.currentFy ?? "";
  const ytd = ctx.currentMonth === null ? 0 : fromMonthIndex(ctx.currentMonth).fiscalMonth - 1;

  const monthly = (fy: string) => {
    const a = Array(12).fill(0);
    for (const f of facts) if (f.fiscal_year === fy) a[f.fiscal_month - 1] += f.amount;
    return a;
  };
  const inYtd = facts.filter((f) => f.fiscal_month <= ytd);
  const amt = (fy: string) => inYtd.filter((f) => f.fiscal_year === fy).reduce((a, f) => a + f.amount, 0);
  const custSet = (fy: string, all = false) => new Set((all ? facts : inYtd).filter((f) => f.fiscal_year === fy && f.qty > 0 && f.gl_code).map((f) => f.gl_code!));
  const curAmt = amt(curFy), prevAmt = amt(ctx.previousFy ?? "");
  const curCust = custSet(curFy, true), prevCustAll = custSet(ctx.previousFy ?? "", true);
  const lost = [...prevCustAll].filter((c) => !curCust.has(c));
  const fresh = [...curCust].filter((c) => !prevCustAll.has(c));

  const customers = aggregate(facts, curFy, ytd, (f) => f.gl_code ?? "?", (f) => ({ label: f.gl_name }), (f) => f.product_code)
    .sort((a, b) => b.amount - a.amount);
  const products = aggregate(facts, curFy, ytd, (f) => f.product_code, (f) => ({ label: f.product_name, sub: `${f.group_name} / ${f.sub_group}`, unit: f.unit }), (f) => f.gl_code ?? "?")
    .sort((a, b) => b.amount - a.amount);
  const pairs = aggregate(facts, curFy, ytd, (f) => `${f.gl_code}|${f.product_code}`, (f) => ({ label: f.gl_name, sub: f.product_name, unit: f.unit }))
    .filter((p) => p.amount !== 0 || p.prevAmount !== 0)
    .sort((a, b) => b.amount - a.amount);
  const lostRows = aggregate(facts.filter((f) => f.gl_code && lost.includes(f.gl_code)), curFy, 12, (f) => f.gl_code!, (f) => ({ label: f.gl_name }))
    .sort((a, b) => b.prevAmount - a.prevAmount);

  // One point per finished month of this year.
  const monthSpark = (value: (fm: number) => number, size?: (n: number) => string) => ytd < 2 ? undefined
    : trend(Array.from({ length: ytd }, (_, i) => ({ date: String(i), value: value(i + 1) })), monthIndexLabel(monthIndex(curFy, 1)), size);
  const salesIn = monthly(curFy);
  const buyers = (fm: number) => new Set(facts.filter((f) => f.fiscal_year === curFy && f.fiscal_month === fm && f.qty > 0 && f.gl_code).map((f) => f.gl_code)).size;
  const growth = (cur: number, prev: number) => (prev > 0 ? (cur - prev) / prev : null);
  const limit = filters.customer ? 500 : 50;

  return (
    <>
      <h1>Sales dashboard</h1>
      <p className="lead">
        Net sales (challans minus returns). Year-to-date figures cover the {ytd} complete month{ytd === 1 ? "" : "s"} of FY {curFy}{" "}
        and the same months of FY {ctx.previousFy}. Amounts are the challan net amount in rupees.
      </p>
      <FilterBar filters={filters} groups={options.groups} customers={options.customers} action="/stock/sales" />
      <Figures items={[
        { label: `Sales to date, FY ${curFy}`, value: money(curAmt), note: `Same months last year ${money(prevAmt)}`, spark: monthSpark((m) => salesIn[m - 1], money) },
        { label: "Change on last year", value: <span className={curAmt >= prevAmt ? "up" : "down"}>{pct(growth(curAmt, prevAmt))}</span> },
        { label: "Customers buying this year", value: qty(curCust.size), note: `${qty(prevCustAll.size)} in all of FY ${ctx.previousFy}`, spark: monthSpark(buyers) },
        { label: "New customers", value: qty(fresh.length), note: "Did not buy last year" },
        { label: "Not back yet", value: qty(lost.length), note: "Bought last year, not this year" },
      ]} />
      <div className="panel band">
        <h2>Monthly sales amount</h2>
        <BarChart previous={monthly(ctx.previousFy ?? "")} current={monthly(curFy)} previousLabel={`FY ${ctx.previousFy}`} currentLabel={`FY ${curFy}`} format={(n) => (n >= 1e5 ? `${qty(Math.round(n / 1e5))}L` : qty(n))} title="Monthly sales amount, both years" />
      </div>
      <div className="d-cards">
        <Card title="Top customers this year">
          <HBars rows={customers.slice(0, 8).filter((r) => r.amount > 0).map((r) => ({ label: r.label, value: r.amount, text: money(r.amount) }))} empty="No sales." />
        </Card>
        <Card title="Top products this year">
          <HBars rows={products.slice(0, 8).filter((r) => r.amount > 0).map((r) => ({ label: r.label, value: r.amount, text: money(r.amount) }))} empty="No sales." />
        </Card>
      </div>
      <div className="grid2">
        <section>
          <h2>Sales by customer (YTD)</h2>
          <AggTable rows={customers.slice(0, limit)} first="Customer" extraLabel="Products" showQty={false} />
        </section>
        <section>
          <h2>Sales by product (YTD)</h2>
          <AggTable rows={products.slice(0, limit)} first="Product" extraLabel="Customers" showQty />
        </section>
      </div>
      <h2>Customer × product (YTD){filters.customer ? "" : `, top ${limit}`}</h2>
      <AggTable rows={pairs.slice(0, limit)} first="Customer / Product" showQty />
      {lostRows.length > 0 && (
        <>
          <h2>Bought last year, nothing yet this year</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Customer</th><th className="num">FY {ctx.previousFy} amount</th></tr></thead>
              <tbody>
                {lostRows.slice(0, 50).map((r) => <tr key={r.key}><td>{r.label}</td><td className="num">{moneyFull(r.prevAmount)}</td></tr>)}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}


function AggTable({ rows, first, extraLabel, showQty }: { rows: Agg[]; first: string; extraLabel?: string; showQty: boolean }) {
  if (rows.length === 0) return <div className="table-wrap empty">No sales.</div>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>{first}</th>
            {showQty && <th className="num">Qty</th>}
            {showQty && <th className="num">Qty last year</th>}
            <th className="num">Amount</th>
            <th className="num">Last year</th>
            <th className="num">Growth</th>
            {extraLabel && <th className="num">{extraLabel}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const g = r.prevAmount > 0 ? (r.amount - r.prevAmount) / r.prevAmount : null;
            return (
              <tr key={r.key}>
                <td className="name">{r.label}{r.sub && <div className="muted small">{r.sub}</div>}</td>
                {showQty && <td className="num">{qty(r.qty)} <span className="muted small">{r.unit}</span></td>}
                {showQty && <td className="num muted">{qty(r.prevQty)}</td>}
                <td className="num">{moneyFull(r.amount)}</td>
                <td className="num muted">{moneyFull(r.prevAmount)}</td>
                <td className={`num ${g === null ? "muted" : g >= 0 ? "up" : "down"}`}>{pct(g)}</td>
                {extraLabel && <td className="num">{r.extra.size}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
