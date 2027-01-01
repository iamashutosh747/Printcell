import Figures from "@/components/stock/Figures";
import FilterBar from "@/components/stock/FilterBar";
import { Card, HBars } from "@/components/dash";
import { monthIndexLabel } from "@/lib/stock/bs";
import { trend } from "@/lib/spark";
import { requirePage } from "@/lib/stock/session";
import { commonUnit, groupBy } from "@/lib/stock/grouping";
import { est, one, qty, statusClass } from "@/lib/stock/format";
import { getContext, getFilterOptions, loadPlans, loadStockHistory, readFilters, type PlannedProduct } from "@/lib/stock/queries";

export default async function StockPage({ searchParams }: PageProps<"/stock">) {
  await requirePage("stock");
  const sp = await searchParams;
  const filters = readFilters(sp);
  const show = typeof sp.show === "string" ? sp.show : "stock";
  const [ctx, options] = await Promise.all([getContext(), getFilterOptions()]);
  const [all, history] = await Promise.all([loadPlans(filters, ctx), loadStockHistory(filters, ctx)]);
  const spark = (key: "inStock" | "negative") => history.length < 2 ? undefined
    : trend(history.map((h) => ({ date: String(h.month), value: h[key] })), monthIndexLabel(history[0].month));
  const count = (key: (p: PlannedProduct) => string, list: PlannedProduct[]) =>
    [...list.reduce((m, p) => m.set(key(p), (m.get(key(p)) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const rows = all.filter((p) => (show === "all" ? true : show === "negative" ? p.stock < 0 : p.stock !== 0 || p.pipelineTotal > 0));

  const inStock = all.filter((p) => p.stock > 0).length;
  const negative = all.filter((p) => p.stock < 0).length;
  const orderNow = all.filter((p) => p.plan.status === "Order now").length;
  const withPipeline = all.filter((p) => p.pipelineTotal > 0).length;

  return (
    <>
      <h1>Current stock</h1>
      <p className="lead">
        Opening balance plus every movement in FY {ctx.currentFy ?? "–"}, grouped by Group and Sub Group.
        Subtotals are shown only where every item in the group uses the same unit.
      </p>
      <Figures items={[
        { label: "Products in stock", value: qty(inStock), spark: spark("inStock") },
        { label: "Negative stock", value: negative ? <span className="down">{qty(negative)}</span> : "0", note: "Check posting", spark: spark("negative") },
        { label: "Order now", value: <a href="/stock/reorder?status=Order%20now">{qty(orderNow)}</a>, note: "From the reorder plan" },
        { label: "With pipeline", value: qty(withPipeline), note: "Lots on the way" },
      ]} />
      {all.length > 0 && (
        <div className="d-cards">
          <Card title="Products by reorder status">
            <HBars rows={count((p) => p.plan.status, all).map(([label, n]) => ({ label, value: n, text: qty(n), color: label === "Order now" ? "var(--bad)" : undefined }))} />
          </Card>
          <Card title="Products in stock by group">
            <HBars rows={count((p) => p.group_name, all.filter((p) => p.stock > 0)).slice(0, 8).map(([label, n]) => ({ label, value: n, text: qty(n) }))} empty="Nothing in stock." />
          </Card>
        </div>
      )}
      <FilterBar
        filters={filters}
        groups={options.groups}
        extra={[{ name: "show", label: "Show", value: show, options: [
          { value: "stock", label: "With stock or pipeline" },
          { value: "negative", label: "Negative stock only" },
          { value: "all", label: "All moving products" },
        ] }]}
      />
      {rows.length === 0 ? <div className="table-wrap empty">No products match these filters.</div> : <StockTable rows={rows} />}
    </>
  );
}


function Subtotal({ rows, pick }: { rows: PlannedProduct[]; pick: (r: PlannedProduct) => number }) {
  const unit = commonUnit(rows);
  if (unit === null) return <td className="num muted small">mixed units</td>;
  return <td className="num">{qty(rows.reduce((a, r) => a + pick(r), 0))}</td>;
}

function StockTable({ rows }: { rows: PlannedProduct[] }) {
  const grouped = groupBy(rows);
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Group / Sub Group / Code</th>
            <th>Product</th>
            <th>Unit</th>
            <th className="num">Stock</th>
            <th className="num">In pipeline</th>
            <th className="num">Forecast / month</th>
            <th className="num">Months of cover</th>
            <th>Reorder status</th>
          </tr>
        </thead>
        <tbody>
          {grouped.map((g) => {
            const gRows = g.subs.flatMap((s) => s.items);
            return [
              <tr className="group" key={`g-${g.group}`}>
                <td colSpan={3}>{g.group} <span className="muted small">({gRows.length})</span></td>
                <Subtotal rows={gRows} pick={(r) => r.stock} />
                <Subtotal rows={gRows} pick={(r) => r.pipelineTotal} />
                <td colSpan={3} />
              </tr>,
              ...g.subs.flatMap((s) => [
                <tr className="sub" key={`s-${g.group}-${s.sub}`}>
                  <td colSpan={3}>{s.sub} <span className="muted small">({s.items.length})</span></td>
                  <Subtotal rows={s.items} pick={(r) => r.stock} />
                  <Subtotal rows={s.items} pick={(r) => r.pipelineTotal} />
                  <td colSpan={3} />
                </tr>,
                ...s.items.map((p) => (
                  <tr className="item" key={p.product_code}>
                    <td>{p.product_code}</td>
                    <td className="name">{p.product_name}</td>
                    <td>{p.unit}</td>
                    <td className={`num ${p.stock < 0 ? "neg" : p.stock === 0 ? "zero" : ""}`}>{qty(p.stock)}</td>
                    <td className="num">{p.pipelineTotal ? qty(p.pipelineTotal) : ""}</td>
                    <td className="num">{p.plan.avgForecast ? est(p.plan.avgForecast) : ""}</td>
                    <td className="num">{p.plan.monthsOfCover === null ? "" : one(p.plan.monthsOfCover)}</td>
                    <td><span className={`st ${statusClass(p.plan.status)}`}>{p.plan.status}</span></td>
                  </tr>
                )),
              ]),
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}
