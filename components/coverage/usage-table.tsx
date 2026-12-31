"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { fmt, isStale, modelName, type Machine, type Period } from "@/lib/coverage/rules";

type SortKey = "bw_clicks" | "color_clicks" | "total_clicks" | "toner_k" | "toner_c" | "toner_m" | "toner_y";
const COLS: { key: SortKey; label: string; dot?: string; d?: number }[] = [
  { key: "bw_clicks", label: "B/W clicks" },
  { key: "color_clicks", label: "Colour clicks" },
  { key: "total_clicks", label: "Total clicks" },
  { key: "toner_k", label: "K", dot: "k", d: 2 },
  { key: "toner_c", label: "C", dot: "c", d: 2 },
  { key: "toner_m", label: "M", dot: "m", d: 2 },
  { key: "toner_y", label: "Y", dot: "y", d: 2 },
];

export function UsageTable({ rows, fy, initialSort }: { rows: Machine[]; fy: Period; initialSort: string }) {
  const router = useRouter();
  const [sort, setSort] = useState<SortKey>(COLS.find((c) => c.key === initialSort)?.key ?? "total_clicks");
  const [q, setQ] = useState("");
  const [staleOnly, setStaleOnly] = useState(false);
  const staleN = useMemo(() => rows.filter((r) => isStale(r.last_history)).length, [rows]);
  const shown = useMemo(() => {
    const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return rows
      .filter((r) => (!staleOnly || isStale(r.last_history)) &&
        terms.every((t) => [r.customer, r.serial, modelName(r.model), r.territory].join(" ").toLowerCase().includes(t)))
      .sort((a, b) => Number(b[sort]) - Number(a[sort]));
  }, [rows, q, staleOnly, sort]);
  const sum = (k: SortKey) => shown.reduce((s, r) => s + Number(r[k]), 0);
  const open = (serial: string) => `/coverage/machine/${encodeURIComponent(serial)}?fy=${fy}`;

  return (
    <>
      <div className="filters">
        <div className="search">
          <input type="search" placeholder="Customer, serial or model" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a machine" />
        </div>
        <div className="seg" role="group" aria-label="Which machines">
          <button type="button" aria-pressed={!staleOnly} onClick={() => setStaleOnly(false)}>All <b>{rows.length}</b></button>
          <button type="button" aria-pressed={staleOnly} onClick={() => setStaleOnly(true)}><i className="hatch" />Stopped reporting <b>{staleN}</b></button>
        </div>
      </div>
      <div className="sheet wrap">
        {shown.length === 0 ? (
          <p className="empty">{rows.length ? "No machines match." : "No readings for this period yet."}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Customer</th>
                <th>Machine</th>
                {COLS.map((c) => (
                  <th key={c.key} className="n" aria-sort={c.key === sort ? "descending" : undefined}>
                    <button type="button" className="th-sort" onClick={() => setSort(c.key)}>
                      {c.dot && <i className={`dot ${c.dot}`} />}{c.label}{c.key === sort && <span aria-hidden> ↓</span>}
                    </button>
                  </th>
                ))}
                <th className="n">Days</th>
                <th>Last reading</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.serial} className="pick" onClick={(e) => { if (!(e.target as HTMLElement).closest("a")) router.push(open(r.serial)); }}>
                  <td>{r.customer ?? "–"}</td>
                  <td><Link className="serial" href={open(r.serial)} prefetch={false}>{r.serial}</Link><small>{modelName(r.model)}</small></td>
                  {COLS.map((c) => <td key={c.key} className="n">{fmt(Number(r[c.key]), c.d ?? 0)}</td>)}
                  <td className="n">{r.days}</td>
                  <td>{isStale(r.last_history) ? <span className="late-mark">{r.last_history ?? "none"}</span> : <span className="muted">{r.last_history}</span>}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>{shown.length === rows.length ? `All ${rows.length} machines` : `${shown.length} of ${rows.length} machines`}</td>
                {COLS.map((c) => <td key={c.key} className="n">{fmt(sum(c.key), c.d ?? 0)}</td>)}
                <td /><td />
              </tr>
            </tfoot>
          </table>
        )}
      </div>
    </>
  );
}
