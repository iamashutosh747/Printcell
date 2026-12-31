"use client";

// DPR customers with no salesperson, for the admin to assign. The database checks the admin again.
import { useCallback, useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Toast, useToast } from "./panel";

type Lists = {
  salespeople: string[];
  unassigned: { code: string; name: string; due: number | null }[];
  assigned: { code: string; name: string; agent: string; sheet_agent: string | null }[];
};

const amount = (n: number | null) => (n == null ? "–" : Math.round(n).toLocaleString("en-IN"));

export function Unassigned() {
  const [lists, setLists] = useState<Lists | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { toast, show, hide } = useToast();

  const load = useCallback(async () => {
    const { data, error } = await supabaseBrowser().rpc("portal_dpr_assignments");
    if (error) return setError("Can't load the customer list. Check your connection and reload.");
    setLists(data as Lists); setError("");
  }, []);
  useEffect(() => { load(); }, [load]);

  async function assign(code: string, agent: string | null, done: string, undo?: () => void) {
    setBusy(true);
    const { error } = await supabaseBrowser().rpc("portal_dpr_assign", { p_cust_code: code, p_agent: agent });
    if (error) setError(`Not saved: ${error.message}.`);
    else { show(done, undo); await load(); }
    setBusy(false);
  }

  const picker = (code: string, name: string, current: string) => (
    <select aria-label={`Salesperson for ${name}`} value={current} disabled={busy}
      onChange={(e) => {
        const next = e.target.value || null;
        assign(code, next, next ? `${name} assigned to ${next}.` : `Removed the salesperson from ${name}.`,
          () => { hide(); assign(code, current || null, "Undone."); });
      }}>
      <option value="">{current ? "Remove" : "Assign to…"}</option>
      {current && !lists!.salespeople.includes(current) && <option value={current}>{current}</option>}
      {lists!.salespeople.map((n) => <option key={n} value={n}>{n}</option>)}
    </select>
  );

  return (
    <section className="sheet flush" style={{ "--band": "var(--y)" } as React.CSSProperties}>
      <header className="bar" style={{ padding: "14px 22px 0" }}>
        <h2>Customers with no salesperson{lists ? ` (${lists.unassigned.length})` : ""}</h2>
      </header>
      <div className="tbl-wrap">
        {!lists ? !error && <p className="empty">Loading customers…</p> : lists.unassigned.length ? (
          <table>
            <thead><tr><th>Customer</th><th className="hide-sm">Total due</th><th>Salesperson</th></tr></thead>
            <tbody>
              {lists.unassigned.map((c) => (
                <tr key={c.code}>
                  <td><strong>{c.name}</strong><span className="sub">{c.code}</span></td>
                  <td className="hide-sm">{amount(c.due)}</td>
                  <td>{picker(c.code, c.name, "")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="empty">Every customer has a salesperson.</p>}
        {!!lists?.assigned.length && (
          <table>
            <thead><tr><th>Assigned here</th><th>Salesperson</th></tr></thead>
            <tbody>
              {lists.assigned.map((c) => (
                <tr key={c.code}>
                  <td><strong>{c.name}</strong><span className="sub">{c.sheet_agent ? `The customer sheet now says ${c.sheet_agent}, which applies.` : c.code}</span></td>
                  <td>{picker(c.code, c.name, c.agent)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {error && <p className="msg error" role="status">{error}</p>}
      <Toast toast={toast} hide={hide} />
    </section>
  );
}
