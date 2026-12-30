"use client";

import { Fragment, useMemo, useState } from "react";
import { STATUS_ORDER as ORDER, type Cust } from "@/lib/coverage/rules";

const LABEL: Record<string, string> = { RED: "Red", AMBER: "Amber", GREEN: "Green", "NO PORTAL DATA": "No portal data", "NOT ON PORTAL": "Not on portal" };
const MEANS: Record<string, string> = {
  RED: "Sent well beyond usage", AMBER: "A little over", GREEN: "In line with usage",
  "NO PORTAL DATA": "Machine sends no readings", "NOT ON PORTAL": "Machine not on the portal",
};
const INK: Record<string, string> = { RED: "var(--bad)", AMBER: "var(--amber)", GREEN: "var(--ok)", "NO PORTAL DATA": "var(--rule-2)", "NOT ON PORTAL": "var(--soft-2)" };
const CLS: Record<string, string> = { RED: "bad", AMBER: "warn", GREEN: "ok", "NO PORTAL DATA": "mute", "NOT ON PORTAL": "mute" };
const COLS = [["K", "k"], ["C", "c"], ["M", "m"], ["Y", "y"]] as const;
const n1 = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });

export function DispatchTable({ rows }: { rows: Cust[] }) {
  const [on, setOn] = useState<Record<string, boolean>>({ RED: true, AMBER: true, GREEN: false, "NO PORTAL DATA": false, "NOT ON PORTAL": false });
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const counts = useMemo(() => Object.fromEntries(ORDER.map((s) => [s, rows.filter((r) => r.status === s).length])), [rows]);
  const terms = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows.filter((r) => (terms.length ? true : on[r.status]) &&
    terms.every((t) => (r.name + " " + r.machines + " " + r.lines.map((l) => l.part).join(" ")).toLowerCase().includes(t)));
  const anyOn = ORDER.some((s) => on[s]);

  return (
    <>
      <div className="deck pick-deck" role="group" aria-label="Show customers by status">
        {ORDER.map((s) => (
          <button key={s} type="button" className={`sw${counts[s] ? "" : " zero"}`} aria-pressed={on[s]} onClick={() => setOn({ ...on, [s]: !on[s] })}>
            <i style={{ background: INK[s] }} className={s === "RED" ? "hatched" : undefined} />
            <span><b>{counts[s]}</b><small>{LABEL[s]}</small><small>{MEANS[s]}</small></span>
          </button>
        ))}
      </div>
      <div className="filters">
        <div className="search">
          <input type="search" placeholder="Customer, serial or part code" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a customer" />
        </div>
        <span className="muted">{terms.length ? `Searching all ${rows.length} customers` : `${shown.length} of ${rows.length} customers shown. Pick the swatches above to change which.`}</span>
      </div>
      <div className="sheet wrap">
        <table className="dtab">
          <thead>
            <tr>
              <th>Customer</th>
              {COLS.map(([k, c]) => <th key={k} className="n"><i className={`dot ${c}`} />{k} <small>sent / used</small></th>)}
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && <tr><td colSpan={6} className="empty">{anyOn || terms.length ? "No customers match." : "Pick a status above to list its customers."}</td></tr>}
            {shown.map((r) => {
              const isOpen = open === r.id;
              const max = Math.max(1, ...r.lines.map((l) => Math.max(l.issued, l.expected, l.expected_now)));
              return (
                <Fragment key={r.id}>
                  <tr className={`pick${isOpen ? " is-open" : ""}`} onClick={() => setOpen(isOpen ? null : r.id)}>
                    <td>
                      <button type="button" className="row-btn" aria-expanded={isOpen} onClick={(e) => { e.stopPropagation(); setOpen(isOpen ? null : r.id); }}>{r.name}</button>
                      <small>{r.machines || "No portal machine"}</small>
                    </td>
                    {COLS.map(([k]) => {
                      const ls = r.lines.filter((l) => l.part.endsWith(k));
                      return (
                        <td key={k} className="n">
                          {ls.length === 0 ? <span className="muted">–</span> : ls.map((l) => (
                            <div key={l.part} className={l.excess > 0 ? CLS[l.status] : ""}>{n1(l.issued)} / {n1(l.expected)}{ls.length > 1 && <small> {l.part}</small>}</div>
                          ))}
                        </td>
                      );
                    })}
                    <td><span className={`state ${CLS[r.status]}`} style={{ ["--i" as string]: INK[r.status] }}>{LABEL[r.status]}</span></td>
                  </tr>
                  {isOpen && (
                    <tr className="detail-row">
                      <td colSpan={6}>
                        <div className="parts">
                          <div className="legend">
                            <span><i className="lg-used" />Used to the last issue</span>
                            <span><i className="lg-now" />Used to date</span>
                            <span><i className="lg-sent" />Sent, net of returns</span>
                          </div>
                          {r.lines.map((l) => (
                            <div key={l.part} className="part">
                              <span className="pn">{l.part}</span>
                              <span className="track" title={`${l.part}: sent ${n1(l.issued)}, used ${n1(l.expected)} to the last issue, ${n1(l.expected_now)} to date`}>
                                <i className="now" style={{ width: `${(l.expected_now / max) * 100}%` }} />
                                <i className="used" style={{ width: `${(l.expected / max) * 100}%` }} />
                                <i className="sent" style={{ width: `${(l.issued / max) * 100}%` }} />
                              </span>
                              <span className={`ex ${l.excess > 0 ? CLS[l.status] : "muted"}`}>{l.excess > 0 ? `${n1(l.excess)} over` : "Within"}</span>
                            </div>
                          ))}
                          <p className="muted">Over = sent − used − 1 spare toner.</p>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
