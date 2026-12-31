"use client";

import { useState } from "react";
import { device, when } from "@/lib/portal/format";

export type Row = { username: string | null; event: string; at: string; user_agent: string | null };

const EVENTS: [string, string, string, string?][] = [
  ["sign_in", "Sign-ins", "Signed in"],
  ["open_tasks", "Tasks", "Opened Tasks", "var(--m)"], ["open_csrc", "CSRC", "Opened CSRC", "var(--c)"], ["open_dpr", "DPR", "Opened DPR", "var(--y)"],
  ["open_coverage", "Coverage", "Opened Coverage", "var(--g)"], ["open_stock", "Stock", "Opened Stock", "var(--o)"], ["open_tbo", "Digital TBO", "Opened Digital TBO", "var(--v)"],
];
const dot = (ink: string) => ({ "--i": ink }) as React.CSSProperties;

export function ActivityList({ rows }: { rows: Row[] }) {
  const [person, setPerson] = useState("");
  const [event, setEvent] = useState("");
  const people = [...new Set(rows.map((r) => r.username).filter(Boolean) as string[])].sort();
  const shown = rows.filter((r) => (!person || r.username === person) && (!event || r.event === event));
  return (
    <>
      <header className="bar">
        <h1>Activity</h1>
        <select aria-label="Person" value={person} onChange={(e) => setPerson(e.target.value)}>
          <option value="">Everyone</option>
          {people.map((p) => <option key={p}>{p}</option>)}
        </select>
        <div className="seg" role="group" aria-label="What happened">
          {[["", "Everything"] as const, ...EVENTS].map(([ev, label, , ink]) => (
            <button type="button" key={ev} aria-pressed={event === ev} onClick={() => setEvent(ev)}>{ink && <i style={dot(ink)} />}{label}</button>
          ))}
        </div>
      </header>
      <section className="sheet flush" style={{ "--band": "var(--k)" } as React.CSSProperties}>
        <div className="tbl-wrap">
          {shown.length ? (
            <table>
              <thead><tr><th>When</th><th>Person</th><th>What</th><th className="hide-sm">Device</th></tr></thead>
              <tbody>
                {shown.map((r, i) => {
                  const known = EVENTS.find((e) => e[0] === r.event);
                  return (
                    <tr key={i}>
                      <td>{when(r.at)}</td><td>{r.username || "–"}</td>
                      <td><i className="dot" style={dot(known?.[3] ?? (r.event === "sign_in" ? "var(--k)" : "var(--g)"))} />{known?.[2] ?? r.event}</td>
                      <td className="muted hide-sm">{device(r.user_agent)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : <p className="empty">Nothing matches these filters.</p>}
        </div>
      </section>
      {rows.length === 500 && <p className="msg">Showing the latest 500 entries.</p>}
    </>
  );
}
