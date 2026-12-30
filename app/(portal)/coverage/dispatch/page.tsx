import { DispatchTable } from "@/components/coverage/dispatch-table";
import { NotSetUp, Periods, Swatches } from "@/components/coverage/parts";
import { getDashboard, getDispatch, hasToken } from "@/lib/coverage/data";
import { fmt, groupDispatch, resolveFy } from "@/lib/coverage/rules";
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

      <DispatchTable rows={groupDispatch(d.rows)} />
      <p className="how">
        Sent is toners issued in the accounts books minus returns, per cost centre, from Digital TBO. Used is the
        coverage-based figure for the same machines and dates: &quot;used&quot; runs to the last issue date, &quot;used to date&quot; to today&apos;s
        portal data. Customers whose machines aren&apos;t on the portal, or send no data, show that instead of a colour.
      </p>
    </>
  );
}
