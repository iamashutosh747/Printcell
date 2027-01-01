import { DispatchTable } from "@/components/coverage/dispatch-table";
import { NotSetUp, Periods, Swatches } from "@/components/coverage/parts";
import { getDashboard, getDispatch, hasToken } from "@/lib/coverage/data";
import { fmt, groupDispatch, resolveFy, STATUS_ORDER } from "@/lib/coverage/rules";
import { Card, HBars } from "@/components/dash";
import { requireApp } from "@/lib/session";

export default async function Page({ searchParams }: { searchParams: Promise<{ fy?: string }> }) {
  await requireApp("coverage");
  if (!hasToken()) return <NotSetUp />;
  const sp = await searchParams;
  const boot = await getDashboard([]);
  const { key, current, last } = resolveFy(sp.fy === "last" ? "last" : "current", boot.fys);
  const fy = key === "last" && last ? last : current;
  const d = await getDispatch(fy.code);
  const tot = (k: "issued" | "expected") => d.rows.reduce((s, r) => s + Number(r[k]), 0);
  const over = d.rows.filter((r) => r.status === "RED").reduce((s, r) => s + Math.max(0, Number(r.excess)), 0);

  const customers = groupDispatch(d.rows);
  const STATUS_INK: Record<string, string> = { RED: "var(--bad)", AMBER: "var(--series-2)", GREEN: "var(--ok)" };
  const STATUS_NAME: Record<string, string> = { RED: "Over", AMBER: "Watch", GREEN: "Within", "NO PORTAL DATA": "No portal data", "NOT ON PORTAL": "Not on portal" };
  const worst = customers.map((c) => ({ c, n: c.lines.reduce((s, l) => s + Math.max(0, Number(l.excess)), 0) }))
    .filter((x) => x.c.status === "RED" && x.n > 0).sort((a, b) => b.n - a.n).slice(0, 8);

  return (
    <>
      <header className="bar">
        <div>
          <h1>Supplied vs used</h1>
          <p className="sub">Toner sent to each customer against what their machines used, {fy.label}, {d.from} to {d.cutoff}. Pick a customer to see each part.</p>
        </div>
        <Periods options={["last", "current"]} on={key} href={(p) => `/coverage/dispatch?fy=${p}`} />
      </header>

      <Swatches items={[
        { value: fmt(tot("issued")), label: "Toners sent, net of returns", ink: "var(--g)" },
        { value: fmt(tot("expected"), 1), label: "Toners used, to the last issue", ink: "var(--rule-2)" },
        { value: fmt(over, 1), label: "Toners over, on red lines", ink: "var(--bad)" },
      ]} />

      {customers.length > 0 && (
        <div className="d-cards">
          <Card title="Customers by status">
            <HBars rows={STATUS_ORDER.map((s) => { const n = customers.filter((c) => c.status === s).length; return { label: STATUS_NAME[s], value: n, text: String(n), color: STATUS_INK[s] ?? "var(--rule-2)" }; })} />
          </Card>
          <Card title="Most toners over">
            <HBars rows={worst.map((x) => ({ label: x.c.name, value: x.n, text: fmt(x.n, 1), color: "var(--bad)" }))} empty="No customer is on red." />
          </Card>
        </div>
      )}

      <DispatchTable rows={customers} />
      <p className="how">
        Sent is toners issued in the accounts books minus returns, per cost centre, from Digital TBO. Used is the
        coverage-based figure for the same machines and dates: &quot;used&quot; runs to the last issue date, &quot;used to date&quot; to today&apos;s
        portal data. Customers whose machines aren&apos;t on the portal, or send no data, show that instead of a colour.
      </p>
    </>
  );
}
