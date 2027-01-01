"use client";

// Print Cell customers whose status is different from last Friday's.
import { useEffect, useState } from "react";
import { fetchStatusChanges, type StatusChanges } from "@/lib/dpr/data";
import { STATUSES, agentMatch, agentNames, fmtDate, type Status } from "@/lib/dpr/rules";
import { Card } from "../dash";
import { AgentSelect } from "./parts";

const dot = (s: Status) => <i className="st-dot" style={{ background: `var(--s-${s.toLowerCase()})` }} />;
const name = (s: Status | null, none: string) => (s ? <>{dot(s)}{s}</> : <span className="st-none">{none}</span>);
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

/** Shows nothing until the database has dpr_status_changes(). */
export function StatusSinceFriday({ canPickAgent }: { canPickAgent: boolean }) {
  const [data, setData] = useState<StatusChanges | null>(null);
  useEffect(() => { fetchStatusChanges().then(setData, () => {}); }, []);
  return data && <StatusChangesCard data={data} canPickAgent={canPickAgent} />;
}

export function StatusChangesCard({ data, canPickAgent }: { data: StatusChanges; canPickAgent: boolean }) {
  const [agent, setAgent] = useState("");
  const customers = data.customers.filter((c) => agentMatch(c, agent));
  const moved = customers.filter((c) => c.was !== c.now);
  const changed = moved.filter((c) => c.was && c.now).length;
  const added = moved.filter((c) => !c.was).length, cleared = moved.filter((c) => !c.now).length;
  const rows = STATUSES.map((s) => {
    const then = customers.filter((c) => c.was === s).length, now = customers.filter((c) => c.now === s).length;
    return { s, then, now, into: moved.filter((c) => c.now === s).length, out: moved.filter((c) => c.was === s).length };
  });
  const total = (k: "was" | "now") => customers.filter((c) => c[k]).length;

  return (
    <div className="d-cards">
      <Card title={`Status changes since ${fmtDate(data.since)}`} wide>
        {canPickAgent && <p className="st-pick"><AgentSelect value={agent} onChange={setAgent} names={agentNames(data.customers)} hasNone={data.customers.some((c) => !c.agent_name)} /></p>}
        <p className="st-sum"><b>{changed}</b> {changed === 1 ? "customer" : "customers"} changed status. {added} new and {cleared} cleared.</p>
        <div className="st-wrap">
          <table className="st-table">
            <thead><tr><th>Status</th><th>{fmtDate(data.since, true)}</th><th>{fmtDate(data.as_of, true)}</th><th>Change</th><th>Moved in</th><th>Moved out</th></tr></thead>
            <tbody>
              {rows.map((r) => <tr key={r.s}><th>{dot(r.s)}{r.s}</th><td>{r.then}</td><td>{r.now}</td><td><b>{signed(r.now - r.then)}</b></td><td>{r.into}</td><td>{r.out}</td></tr>)}
            </tbody>
            <tfoot><tr><th>All customers</th><td>{total("was")}</td><td>{total("now")}</td><td><b>{signed(total("now") - total("was"))}</b></td><td /><td /></tr></tfoot>
          </table>
        </div>
        {moved.length > 0 && (
          <details className="st-who">
            <summary>Who changed ({moved.length})</summary>
            <ul>
              {moved.map((c) => <li key={c.gl_code}><span>{c.customer_name}</span><span>{name(c.was, "New")} → {name(c.now, "Cleared")}</span></li>)}
            </ul>
          </details>
        )}
      </Card>
    </div>
  );
}
