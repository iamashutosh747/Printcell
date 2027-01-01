"use client";

import { useState } from "react";
import { fiscalYearMonths, fiscalYearOf, fmtIso } from "@/lib/csrc/bs-calendar";
import { fetchServices } from "@/lib/csrc/data";
import { daysBetween, expectedVisits, todayIso } from "@/lib/csrc/rules";
import { trend } from "@/lib/spark";
import { Card, HBars, Line } from "../dash";
import { useCsrc } from "./context";
import { IconCheck, useLoad } from "./ui";

const INK = { SCH: "#0093c9", OC: "var(--ink-3)" };
type Tip = { x: number; y: number; lines: string[] } | null;

export function Dashboard() {
  const { customers, engineers, humanDate } = useCsrc();
  const [fy, setFy] = useState(() => fiscalYearOf(new Date())!);
  const [tip, setTip] = useState<Tip>(null);
  const months = fiscalYearMonths(fy);
  const from = fmtIso(months[0].start), to = fmtIso(months[months.length - 1].end);
  const completed = useLoad(() => fetchServices({ status: "completed", from, to }), [fy]);
  const today = todayIso();

  const behind = customers.filter((c) => c.sch_status === "overdue")
    .map((c) => ({ ...c, late: daysBetween(c.next_due_date!, today) })).sort((a, b) => b.late - a.late);
  const never = customers.filter((c) => c.sch_status === "new");
  const sch = completed?.filter((s) => s.type === "SCH") ?? [];
  const oc = completed?.filter((s) => s.type === "OC") ?? [];
  const total = sch.length + oc.length;

  const coverage = customers.flatMap((c) => {
    const expected = expectedVisits(c, from, to, today);
    if (expected === null) return [];
    return [{ id: c.id, name: c.name, expected, done: sch.filter((s) => s.customer_id === c.id).length, oc: oc.filter((s) => s.customer_id === c.id).length }];
  }).sort((a, b) => a.name.localeCompare(b.name));

  const load = engineers.map((e) => ({
    id: e.id, name: e.name,
    sch: sch.filter((s) => s.engineers.some((x) => x.id === e.id)).length,
    oc: oc.filter((s) => s.engineers.some((x) => x.id === e.id)).length,
  })).sort((a, b) => b.sch + b.oc - (a.sch + a.oc));
  const max = Math.max(1, ...load.map((r) => r.sch + r.oc));

  // Visits in each Nepali month that has started; the trend lines use finished months only.
  const byMonth = months.map((m) => {
    const a = fmtIso(m.start), b = fmtIso(m.end);
    const within = (list: typeof sch) => list.filter((s) => s.actual_date! >= a && s.actual_date! <= b).length;
    return { label: m.label, start: a, end: b, sch: within(sch), oc: within(oc) };
  }).filter((m) => m.start <= today);
  const done = byMonth.filter((m) => m.end < today);
  const spark = (key: "sch" | "oc") => (done.length < 2 ? undefined : trend(done.map((m) => ({ date: m.start, value: m[key] })), done[0].label));

  // One floating tooltip for hover, and tap on phones.
  const tipProps = (lines: string[]) => {
    const show = (e: React.MouseEvent) => setTip({ x: Math.min(e.clientX + 12, innerWidth - 190), y: Math.max(8, e.clientY - 80), lines });
    return { onMouseEnter: show, onMouseMove: show, onClick: show, onMouseLeave: () => setTip(null) };
  };

  return (
    <section className="view" onScrollCapture={() => setTip(null)}>
      <div className="row">
        <div><h2>Dashboard</h2><p className="sub">By Nepal&apos;s fiscal year (Shrawan to Ashar). Behind schedule means a scheduled visit not done within 21 days.</p></div>
        <div className="period-nav">
          <button type="button" className="btn subtle small" onClick={() => setFy(fy - 1)} aria-label="Previous fiscal year">‹</button>
          <div className="lbl">FY {fy}/{String(fy + 1).slice(-2)}</div>
          <button type="button" className="btn subtle small" onClick={() => setFy(fy + 1)} aria-label="Next fiscal year">›</button>
        </div>
      </div>
      {!completed ? <div className="card"><div className="empty">Loading…</div></div> : (
        <>
          <div className="stat-grid">
            <div className={`stat-card${behind.length ? " warn" : ""}`}><div className="num">{behind.length}</div><div className="lbl">Behind schedule</div></div>
            <div className="stat-card sch"><div className="num">{sch.length}</div><div className="lbl">SCH visits this FY</div>{spark("sch") && <Line spark={spark("sch")!} />}</div>
            <div className="stat-card oc"><div className="num">{oc.length}</div><div className="lbl">OC visits this FY</div>{spark("oc") && <Line spark={spark("oc")!} />}</div>
            <div className="stat-card cust"><div className="num">{customers.length}</div><div className="lbl">Active customers</div></div>
          </div>

          <Card title="Visits by month" wide>
            <HBars rows={total ? byMonth.map((m) => ({ label: m.label, value: m.sch, extra: m.oc, text: `${m.sch} SCH, ${m.oc} OC` })) : []} empty="No visits in this period." />
            <p className="d-legend"><span><i style={{ background: "var(--series)" }} />Scheduled (SCH)</span><span><i style={{ background: "var(--series-2)" }} />On call (OC)</span></p>
          </Card>

          <div className="card">
            <h3>Customers behind schedule</h3>
            {!behind.length ? <div className="empty"><div className="big"><IconCheck /></div>Everyone is on schedule.</div> : (
              <table>
                <thead><tr><th>Customer</th><th>Last SCH visit</th><th>Was due</th><th>Days overdue</th></tr></thead>
                <tbody>{behind.map((c) => (
                  <tr key={c.id}><td><b>{c.name}</b></td><td>{humanDate(c.last_sch_date)}</td><td>{humanDate(c.next_due_date)}</td>
                    <td><span className="stamp overdue">{c.late} days late</span></td></tr>
                ))}</tbody>
              </table>
            )}
            {never.length > 0 && <div className="note" style={{ marginTop: 12 }}>Never serviced yet: {never.map((c) => c.name).join(", ")}</div>}
          </div>

          <div className="card">
            <h3>Service coverage by customer (this fiscal year)</h3>
            <p className="sub" style={{ margin: "-6px 0 12px" }}>Scheduled (SCH) visits completed this FY vs. how many are actually due by today, apportioned to install date and how much of the year (or their time in it) has elapsed.</p>
            <div style={{ maxHeight: 420, overflowY: "auto" }}>
              {!coverage.length ? <div className="empty">No customers with an install date on file yet.</div> : coverage.map((r) => {
                const pct = r.expected > 0 ? Math.min(100, Math.round((r.done / r.expected) * 100)) : r.done > 0 ? 100 : 0;
                const cls = r.expected === 0 || r.done >= r.expected ? "ok" : pct >= 60 ? "warn2" : "behind";
                return (
                  <div className="coverage-row has-tip" key={r.id} {...tipProps([r.name, `SCH: ${r.done} done / ${r.expected} due`, `OC: ${r.oc}`])}>
                    <div className="coverage-name">{r.name}</div>
                    <div className="coverage-track"><div className={`coverage-fill ${cls}`} style={{ width: `${pct}%` }} /></div>
                    <div className="coverage-count">{r.done} / {r.expected}</div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="chart-pair">
            <div className="card">
              <h3>Visits this fiscal year (cumulative)</h3>
              {!total ? <div className="empty">No data for this period.</div> : (
                <div className="pie-wrap">
                  <div className="pie" style={{ background: `conic-gradient(${INK.SCH} 0deg ${(sch.length / total) * 360}deg, ${INK.OC} ${(sch.length / total) * 360}deg 360deg)` }}>
                    <div className="pie-hole"><div className="pie-total">{total}</div><div className="pie-total-lbl">visits</div></div>
                  </div>
                  <div className="pie-legend">
                    {([["SCH", sch.length], ["OC", oc.length]] as const).map(([label, value]) => (
                      <div className="pie-legend-row" key={label}><i style={{ background: INK[label] }} /><span className="pie-legend-label">{label}</span><b>{value}</b><span className="pie-pct">{Math.round((value / total) * 100)}%</span></div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="card">
              <h3>Engineer load (this fiscal year)</h3>
              <div className="chart-legend"><span><i style={{ background: INK.SCH }} />SCH</span><span><i style={{ background: INK.OC }} />OC</span></div>
              <div className="bar-chart">
                {!load.length ? <div className="empty">No data for this period.</div> : load.map((r) => {
                  const sum = r.sch + r.oc;
                  return (
                    <div className="bar-col has-tip" key={r.id} style={{ minWidth: 72 }} {...tipProps([r.name, `SCH: ${r.sch}`, `OC: ${r.oc}`])}>
                      <div className="bar-val">{sum || ""}</div>
                      <div className="bar-stack" style={{ height: `${Math.max(2, (sum / max) * 100)}%` }}>
                        <div className="bar-seg oc" style={{ height: `${(r.oc / (sum || 1)) * 100}%` }} />
                        <div className="bar-seg sch" style={{ height: `${(r.sch / (sum || 1)) * 100}%` }} />
                      </div>
                      <div className="bar-lbl">{r.name}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}
      {tip && <div id="chart-tip" className="show" style={{ left: tip.x, top: tip.y }}>{tip.lines.map((l, i) => <div key={i}>{i ? l : <b>{l}</b>}</div>)}</div>}
    </section>
  );
}
