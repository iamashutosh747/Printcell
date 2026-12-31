import { Card, HBars } from "@/components/dash";
import FilterBar from "@/components/stock/FilterBar";
import { requirePage } from "@/lib/stock/session";
import { groupBy } from "@/lib/stock/grouping";
import { est, qty, statusClass } from "@/lib/stock/format";
import { monthIndexLabel } from "@/lib/stock/bs";
import { SHOWN_MONTHS, type ReorderStatus } from "@/lib/stock/reorder";
import { getContext, getFilterOptions, loadPlans, readFilters, type PlannedProduct } from "@/lib/stock/queries";

const STATUSES: ReorderStatus[] = ["Order now", "Order soon", "OK", "Overstock", "Occasional", "No movement"];
const MEANING: Record<ReorderStatus, string> = {
  "Order now": "Order-by month is now or past",
  "Order soon": "Order-by month is next month",
  OK: "Covered past the lead time",
  Overstock: "More cover than the limit",
  Occasional: "Sold in under 2 of 6 months",
  "No movement": "No sales in 6 months",
};

export default async function ReorderPage({ searchParams }: PageProps<"/stock/reorder">) {
  await requirePage("stock");
  const sp = await searchParams;
  const filters = readFilters(sp);
  const status = typeof sp.status === "string" ? sp.status : "action";
  const [ctx, options] = await Promise.all([getContext(), getFilterOptions()]);
  const all = await loadPlans(filters, ctx);
  const rows = all
    .filter((p) => status === "all" || (status === "action" ? p.plan.status === "Order now" || p.plan.status === "Order soon" : p.plan.status === status))
    .sort((a, b) => (a.plan.orderByMonth ?? 1e9) - (b.plan.orderByMonth ?? 1e9));
  const counts = new Map<string, number>();
  for (const p of all) counts.set(p.plan.status, (counts.get(p.plan.status) ?? 0) + 1);
  const months = ctx.currentMonth === null ? [] : Array.from({ length: SHOWN_MONTHS }, (_, k) => ctx.currentMonth! + k);

  return (
    <>
      <h1>Reorder plan</h1>
      <p className="lead">
        Forecast = this year&apos;s last 6 complete months (recent months weighted more), shaped by last year&apos;s
        month-by-month pattern. Each month&apos;s closing stock = previous closing − forecast + pipeline due that month.
        The need month is when closing stock first drops below safety stock; order by = need month − lead time.
      </p>
      <nav className={`deck${STATUSES.includes(status as ReorderStatus) ? " filtered" : ""}`} aria-label="Filter by status">
        {STATUSES.map((s, n) => {
          const count = counts.get(s) ?? 0;
          const on = status === s;
          return (
            <a key={s} className={`sw ${statusClass(s)}${count ? "" : " zero"}`} style={{ "--n": n } as React.CSSProperties}
              href={on ? "?status=action" : `?status=${encodeURIComponent(s)}`} aria-current={on ? "true" : undefined}>
              <i />
              <span><b>{qty(count)}</b><small>{s}</small><small>{MEANING[s]}</small></span>
            </a>
          );
        })}
      </nav>
      <FilterBar
        filters={filters}
        groups={options.groups}
        extra={[{ name: "status", label: "Status", value: status, options: [
          { value: "action", label: "Order now or soon" },
          ...STATUSES.map((s) => ({ value: s, label: s })),
          { value: "all", label: "All" },
        ] }]}
      />
      {rows.some((p) => p.plan.suggestedQty > 0) && (
        <div className="d-cards">
          <Card title="Stock against suggested order, most urgent first" wide>
            <HBars rows={rows.filter((p) => p.plan.suggestedQty > 0).slice(0, 8).map((p) => ({
              label: p.product_name, value: Math.max(0, p.stock), extra: p.plan.suggestedQty, text: `${qty(p.stock)} in stock, order ${qty(p.plan.suggestedQty)}`,
            }))} />
            <p className="d-legend"><span><i style={{ background: "var(--series)" }} />In stock</span><span><i style={{ background: "var(--series-2)" }} />Suggested order</span></p>
          </Card>
        </div>
      )}
      {rows.length === 0 ? <div className="table-wrap empty">No products match these filters.</div> : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Group / Sub Group / Code</th>
                <th>Product</th>
                <th>Unit</th>
                <th className="num">Stock</th>
                {months.map((m) => <th key={m} className="num">{monthIndexLabel(m)}</th>)}
                <th className="num">Safety stock</th>
                <th>Need month</th>
                <th>Order by</th>
                <th className="num">Suggested qty</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {groupBy(rows).map((g) => [
                <tr className="group" key={`g-${g.group}`}><td colSpan={10 + months.length}>{g.group}</td></tr>,
                ...g.subs.flatMap((s) => [
                  <tr className="sub" key={`s-${g.group}-${s.sub}`}><td colSpan={10 + months.length}>{s.sub}</td></tr>,
                  ...s.items.map((p) => <PlanRow key={p.product_code} p={p} currentMonth={ctx.currentMonth!} />),
                ]),
              ])}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">
        Each month cell shows projected closing stock, with forecast sales and pipeline arrivals underneath.
        Defaults: lead time {all[0]?.settings.leadTimeMonths ?? 2} months, safety {all[0]?.settings.safetyMonths ?? 1} month,
        cover {all[0]?.settings.coverMonths ?? 3} months. Change them on the Import and setup page, or per product in the classification file.
      </p>
    </>
  );
}

function PlanRow({ p, currentMonth }: { p: PlannedProduct; currentMonth: number }) {
  const overdue = p.plan.orderByMonth !== null && p.plan.orderByMonth < currentMonth;
  const shown = p.plan.months.slice(0, SHOWN_MONTHS);
  return (
    <tr className="item">
      <td>{p.product_code}</td>
      <td className="name">{p.product_name}</td>
      <td>{p.unit}</td>
      <td className={`num ${p.stock < 0 ? "neg" : ""}`}>{qty(p.stock)}</td>
      {shown.map((m) => (
        <td key={m.month} className={`num ${m.closing < p.plan.safetyStock ? "neg" : ""}`} title={`Forecast ${est(m.forecast)}, pipeline ${qty(m.pipeline)}`}>
          {est(m.closing)}
          <div className="muted small">−{est(m.forecast)}{m.pipeline ? ` +${qty(m.pipeline)}` : ""}</div>
        </td>
      ))}
      <td className="num">{est(p.plan.safetyStock)}</td>
      <td>{p.plan.needMonth === null ? "" : monthIndexLabel(p.plan.needMonth)}</td>
      <td>
        {p.plan.orderByMonth === null ? "" : overdue ? <span className="late-mark">Now</span> : monthIndexLabel(p.plan.orderByMonth)}
        {overdue && <div className="small">late since {monthIndexLabel(p.plan.orderByMonth!)}</div>}
      </td>
      <td className="num"><strong>{p.plan.suggestedQty ? qty(p.plan.suggestedQty) : ""}</strong></td>
      <td><span className={`st ${statusClass(p.plan.status)}`}>{p.plan.status}</span></td>
    </tr>
  );
}
