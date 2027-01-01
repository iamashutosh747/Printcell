"use client";

// The dashboard pieces shared by Overview and the section pages.
import Link from "next/link";
import { short } from "@/lib/portal/format";
import type { Bill, Customer } from "@/lib/dpr/rules";

export type Kpi = { label: string; value: React.ReactNode; note?: string; tone?: "bad" | "warn"; href?: string; spark?: Spark };
export type Spark = { points: { date: string; value: number }[]; text: string };

// Drawn from zero, so a small change doesn't look like a cliff.
export function Line({ spark }: { spark: Spark }) {
  const max = Math.max(...spark.points.map((p) => p.value), 1);
  const d = spark.points.map((p, i) => `${(i / (spark.points.length - 1)) * 100},${30 - (p.value / max) * 28}`).join(" ");
  return (
    <>
      <svg className="d-spark" viewBox="0 0 100 32" preserveAspectRatio="none" role="img" aria-label={spark.text}><polyline points={d} /></svg>
      <small>{spark.text}</small>
    </>
  );
}

export function Kpis({ items }: { items: Kpi[] }) {
  return (
    <div className="d-kpis">
      {items.map((k) => {
        const inner = <><span>{k.label}</span><b>{k.value}</b><small className={k.tone}>{k.note}</small>{k.spark && <Line spark={k.spark} />}</>;
        return k.href ? <Link className="d-kpi" href={k.href} key={k.label}>{inner}</Link> : <div className="d-kpi" key={k.label}>{inner}</div>;
      })}
    </div>
  );
}

export function Card({ title, href, wide, main, children }: { title: string; href?: string; wide?: boolean; main?: boolean; children: React.ReactNode }) {
  return (
    <section className={`d-card${wide ? " wide" : ""}${main ? " main-card" : ""}`}>
      <header><h2>{title}</h2>{href && <Link className="link" href={href}>Open</Link>}</header>
      <div className="d-card-body">{children}</div>
    </section>
  );
}

export type BarRow = { label: string; value: number; text: string; color?: string; extra?: number; mark?: number; swatch?: string; onClick?: () => void };

/** Horizontal bars with the figure written beside each, so nothing depends on colour or hover. */
export function HBars({ rows, max, empty = "Nothing to show." }: { rows: BarRow[]; max?: number; empty?: string }) {
  if (!rows.length) return <p className="empty-note">{empty}</p>;
  const top = max ?? Math.max(1, ...rows.map((r) => r.value + (r.extra ?? 0)));
  const pct = (n: number) => `${Math.max(0, Math.min(100, (n / top) * 100))}%`;
  return (
    <div className="d-hbars">
      {rows.map((r) => {
        const inner = (
          <>
            <span className="d-hb-label">{r.swatch && <i style={{ background: r.swatch }} />}{r.label}</span>
            <span className="d-hb-track" aria-hidden="true">
              <i style={{ width: pct(r.value), background: r.color }} />
              {!!r.extra && <i className="d-hb-extra" style={{ width: pct(r.extra) }} />}
              {r.mark != null && <u style={{ left: pct(r.mark) }} />}
            </span>
            <em>{r.text}</em>
          </>
        );
        return r.onClick
          ? <button type="button" className="d-hbar" key={r.label} onClick={r.onClick} title={`${r.label}: ${r.text}`}>{inner}</button>
          : <div className="d-hbar" key={r.label} title={`${r.label}: ${r.text}`}>{inner}</div>;
      })}
    </div>
  );
}

/** Money still open, grouped by how old the bill is. Credit notes (negative bills) reduce their group. */
export function ageBars(bills: Bill[]): BarRow[] {
  const groups = [["0 to 30 days", 30], ["31 to 60 days", 60], ["61 to 90 days", 90], ["Over 90 days", Infinity]] as const;
  const sums = groups.map(() => 0);
  for (const b of bills) sums[groups.findIndex(([, to]) => (b.age ?? 0) <= to)] += Number(b.amount);
  return groups.map(([label], i) => ({ label, value: sums[i], text: `Rs ${short(sums[i])}`, color: i === 3 ? "var(--bad)" : undefined }));
}

export function salespersonBars(customers: Customer[], limit = 8): BarRow[] {
  const by = new Map<string, number>();
  for (const c of customers) by.set(c.agent_name || "Not assigned", (by.get(c.agent_name || "Not assigned") ?? 0) + Number(c.total_due));
  const all = [...by].sort((a, b) => b[1] - a[1]);
  const shown = all.slice(0, limit), rest = all.slice(limit).reduce((s, [, n]) => s + n, 0);
  if (rest) shown.push([`${all.length - limit} others`, rest]);
  return shown.map(([label, value]) => ({ label, value, text: `Rs ${short(value)}`, color: label === "Not assigned" ? "var(--series-2)" : undefined }));
}
