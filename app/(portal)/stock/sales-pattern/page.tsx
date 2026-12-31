import BarChart from "@/components/stock/BarChart";
import FilterBar from "@/components/stock/FilterBar";
import { requirePage } from "@/lib/stock/session";
import { FISCAL_MONTHS, fromMonthIndex } from "@/lib/stock/bs";
import { commonUnit, groupBy } from "@/lib/stock/grouping";
import { pct, qty } from "@/lib/stock/format";
import { getContext, getFilterOptions, loadSalesPattern, readFilters, type MonthlyProduct } from "@/lib/stock/queries";

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const add = (a: number[], b: number[]) => a.map((v, i) => v + b[i]);

export default async function SalesPatternPage({ searchParams }: PageProps<"/stock/sales-pattern">) {
  await requirePage("view");
  const filters = readFilters(await searchParams);
  const [ctx, options] = await Promise.all([getContext(), getFilterOptions()]);
  const rows = await loadSalesPattern(filters, ctx);
  // Year-to-date compares the same complete months in both years.
  const ytdMonths = ctx.currentMonth === null ? 0 : fromMonthIndex(ctx.currentMonth).fiscalMonth - 1;

  const prevTotal = rows.reduce((a, r) => add(a, r.previous), Array(12).fill(0));
  const curTotal = rows.reduce((a, r) => add(a, r.current), Array(12).fill(0));
  const unit = commonUnit(rows);

  return (
    <>
      <h1>Sales pattern by Nepali month</h1>
      <p className="lead">
        Net sales quantity (sales challans minus sales returns) from Shrawan to Asar, FY {ctx.previousFy} beside FY {ctx.currentFy}.
        Year to date compares the {ytdMonths} complete month{ytdMonths === 1 ? "" : "s"} of this year with the same months last year.
      </p>
      <FilterBar filters={filters} groups={options.groups} customers={options.customers} action="/stock/sales-pattern" />
      {rows.length === 0 ? <div className="table-wrap empty">No sales match these filters.</div> : (
        <>
          <div className="panel band">
            <h2>
              Monthly quantity{unit ? ` (${unit})` : ""}
              {unit === null && <span className="muted small"> · mixed units, pick a group or sub group for a like-for-like total</span>}
            </h2>
            <BarChart previous={prevTotal} current={curTotal} previousLabel={`FY ${ctx.previousFy}`} currentLabel={`FY ${ctx.currentFy}`} format={qty} title="Monthly sales quantity, both years" />
          </div>
          <PatternTable rows={rows} prevFy={ctx.previousFy!} curFy={ctx.currentFy!} ytdMonths={ytdMonths} />
        </>
      )}
    </>
  );
}

function PatternTable({ rows, prevFy, curFy, ytdMonths }: { rows: MonthlyProduct[]; prevFy: string; curFy: string; ytdMonths: number }) {
  const growth = (prev: number[], cur: number[]) => {
    const p = sum(prev.slice(0, ytdMonths)), c = sum(cur.slice(0, ytdMonths));
    return p > 0 ? (c - p) / p : null;
  };
  const lines = (key: string, label: React.ReactNode, cls: string, prev: number[], cur: number[], unitOk: boolean) => [
    <tr className={cls} key={`${key}-p`}>
      <td rowSpan={2}>{label}</td>
      <td className="muted">{prevFy}</td>
      {prev.map((v, i) => <td key={i} className="num muted">{unitOk ? (v ? qty(v) : "") : ""}</td>)}
      <td className="num muted">{unitOk ? qty(sum(prev)) : ""}</td>
      <td className="num muted">{unitOk ? qty(sum(prev.slice(0, ytdMonths))) : ""}</td>
      <td rowSpan={2} className="num">{unitOk ? <Growth g={growth(prev, cur)} /> : <span className="muted small">mixed units</span>}</td>
    </tr>,
    <tr className={cls} key={`${key}-c`}>
      <td>{curFy}</td>
      {cur.map((v, i) => <td key={i} className="num">{unitOk ? (i < ytdMonths || v ? (v ? qty(v) : "0") : "") : ""}</td>)}
      <td className="num">{unitOk ? qty(sum(cur)) : ""}</td>
      <td className="num">{unitOk ? qty(sum(cur.slice(0, ytdMonths))) : ""}</td>
    </tr>,
  ];
  const totals = (rs: MonthlyProduct[]) => [
    rs.reduce((a, r) => add(a, r.previous), Array(12).fill(0)),
    rs.reduce((a, r) => add(a, r.current), Array(12).fill(0)),
  ];
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Group / Sub Group / Product</th>
            <th>FY</th>
            {FISCAL_MONTHS.map((m) => <th key={m} className="num">{m}</th>)}
            <th className="num">Full year</th>
            <th className="num">Year to date</th>
            <th className="num">YTD growth</th>
          </tr>
        </thead>
        <tbody>
          {groupBy(rows).map((g) => {
            const gRows = g.subs.flatMap((s) => s.items);
            const [gp, gc] = totals(gRows);
            return [
              ...lines(`g-${g.group}`, g.group, "group", gp, gc, commonUnit(gRows) !== null),
              ...g.subs.flatMap((s) => {
                const [sp, sc] = totals(s.items);
                return [
                  ...lines(`s-${g.group}-${s.sub}`, s.sub, "sub", sp, sc, commonUnit(s.items) !== null),
                  ...s.items.flatMap((p) => lines(p.product_code, <span className="name">{p.product_code} · {p.product_name} <span className="muted small">{p.unit}</span></span>, "item", p.previous, p.current, true)),
                ];
              }),
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}

function Growth({ g }: { g: number | null }) {
  if (g === null) return <span className="muted">–</span>;
  return <span className={g >= 0 ? "up" : "down"}>{pct(g)}</span>;
}
