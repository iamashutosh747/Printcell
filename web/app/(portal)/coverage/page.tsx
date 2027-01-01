import { NotSetUp, Periods, Swatches } from "@/components/coverage/parts";
import { UsageTable } from "@/components/coverage/usage-table";
import { getDailyTotals, getDashboard, hasToken } from "@/lib/coverage/data";
import { fmt, modelName, resolveFy } from "@/lib/coverage/rules";
import { BS_MONTHS, toBS } from "@/lib/tasks/rules";
import { trend } from "@/lib/spark";
import { Card, HBars, Kpis } from "@/components/dash";
import { requireApp } from "@/lib/session";

export default async function Page({ searchParams }: { searchParams: Promise<{ fy?: string; sort?: string }> }) {
  await requireApp("coverage");
  if (!hasToken()) return <NotSetUp />;
  const sp = await searchParams;
  const boot = await getDashboard([]);
  const { key, codes, current, last } = resolveFy(sp.fy, boot.fys);
  // Without the daily totals the page simply shows no monthly figures.
  const [data, daily] = await Promise.all([getDashboard(codes), getDailyTotals(codes).catch(() => [])]);
  // Finished Nepali months only: the month of the newest day is still filling up.
  const byMonth = new Map<string, { label: string; clicks: number; toners: number }>();
  for (const d of daily) {
    const b = toBS(d.day), key = `${b.y}-${b.m}`;
    const m = byMonth.get(key) ?? { label: `${BS_MONTHS[b.m - 1]} ${b.y}`, clicks: 0, toners: 0 };
    m.clicks += Number(d.clicks); m.toners += Number(d.toners);
    byMonth.set(key, m);
  }
  const months = [...byMonth.values()].slice(0, -1);
  const latest = months[months.length - 1];
  const spark = (key: "clicks" | "toners") => latest && trend(months.map((m) => ({ date: m.label, value: m[key] })), months[0].label);
  const rows = data.machines;
  const sum = (k: "total_clicks" | "toner_k" | "toner_c" | "toner_m" | "toner_y") => rows.reduce((s, r) => s + Number(r[k]), 0);
  const missing = data.scope_total - rows.length;
  const label = key === "both" ? "both financial years" : key === "last" ? last?.label : current.label;

  return (
    <>
      <header className="bar">
        <div>
          <h1>Usage by machine</h1>
          <p className="sub">Clicks and toner used, {label}. Pick a machine to see it day by day.</p>
        </div>
        <Periods options={["last", "current", "both"]} on={key} href={(p) => `/coverage?${new URLSearchParams({ fy: p, ...(sp.sort ? { sort: sp.sort } : {}) })}`} />
      </header>

      {missing > 0 && (
        <p className="note">
          {rows.length} of {data.scope_total} machines have readings for this period. The other {missing} appear once their history is imported.
        </p>
      )}

      <Swatches items={[
        { value: fmt(sum("total_clicks")), label: "Total clicks", ink: "var(--g)" },
        { value: fmt(sum("toner_k"), 1), label: "K toners used", ink: "var(--t-k)" },
        { value: fmt(sum("toner_c"), 1), label: "C toners used", ink: "var(--t-c)" },
        { value: fmt(sum("toner_m"), 1), label: "M toners used", ink: "var(--t-m)" },
        { value: fmt(sum("toner_y"), 1), label: "Y toners used", ink: "var(--t-y)" },
      ]} />

      {latest && (
        <>
          <Kpis items={[
            { label: `Clicks in ${latest.label}`, value: fmt(latest.clicks), note: "last finished month", spark: spark("clicks") },
            { label: `Toners used in ${latest.label}`, value: fmt(latest.toners, 1), note: "all colours", spark: spark("toners") },
          ]} />
          <div className="d-cards">
            <Card title="Clicks by Nepali month" wide>
              <HBars rows={months.slice(-12).map((m) => ({ label: m.label, value: m.clicks, text: fmt(m.clicks) }))} />
            </Card>
          </div>
        </>
      )}

      {rows.length > 0 && (
        <div className="d-cards">
          <Card title="Busiest machines by clicks">
            <HBars rows={[...rows].sort((a, b) => Number(b.total_clicks) - Number(a.total_clicks)).slice(0, 8).map((r) => ({
              label: `${r.customer ?? "No customer"} · ${modelName(r.model)} · ${r.serial.slice(-4)}`, value: Number(r.total_clicks), text: fmt(Number(r.total_clicks)),
            }))} />
          </Card>
          <Card title="Clicks by territory">
            <HBars rows={[...rows.reduce((m, r) => m.set(r.territory || "Not set", (m.get(r.territory || "Not set") ?? 0) + Number(r.total_clicks)), new Map<string, number>())]
              .sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value, text: fmt(value) }))} />
          </Card>
        </div>
      )}

      <UsageTable key={key} rows={rows} fy={key} initialSort={sp.sort ?? "total_clicks"} />

      <p className="how">
        Toner is worked out day by day: that day&apos;s clicks divided by what a toner yields at that day&apos;s coverage, added up over
        the period. K counts black and colour clicks; C, M and Y count colour clicks only. Yield is the rated pages at 5% coverage.
        A day with a falling counter is treated as a reset and counts as zero. A machine whose last reading is over a week old has
        stopped reporting, so its usage is undercounted.
        {data.updated && <> Last import: {new Date(data.updated).toLocaleString("en-GB", { timeZone: "Asia/Kathmandu" })}.</>}
      </p>
    </>
  );
}
