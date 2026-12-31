"use client";

import { useState } from "react";
import { chequesPdf } from "@/lib/dpr/exports";
import {
  COMPANY, WHEN_ORDER, agentMatch, agentNames, chequeKey, chequeWhen, chequeWindow, fmtDate, matchesTerms, money, plural, sum, type Cheque, type CompanyFilter, type Report, type When,
} from "@/lib/dpr/rules";
import { AgentSelect, CompanySelect, Money, Search, agentText } from "./parts";

const WHEN_COLOUR: Record<When, string> = { Overdue: "var(--s-red)", Today: "var(--s-yellow)", Tomorrow: "var(--s-blue)" };
const dot = (w: When) => ({ "--i": WHEN_COLOUR[w] }) as React.CSSProperties;
const SENT = { all: "All", unsent: "Not sent yet", sent: "Sent" } as const;

export function Cheques({ data, company, onCompany, error, onSent }: {
  data: Report; company: CompanyFilter; onCompany: (c: CompanyFilter) => void; error: string; onSent: (p: Cheque, sent: boolean) => void;
}) {
  const [q, setQ] = useState("");
  const [agent, setAgent] = useState("");
  const [when, setWhen] = useState<"all" | When>("all");
  const [sent, setSent] = useState<keyof typeof SENT>("all");
  const [busy, setBusy] = useState(false);
  const [exportError, setExportError] = useState("");

  const all = chequeWindow(data.pdcs.filter((p) => company === "all" || p.company === company));
  const base = all.filter((p) => agentMatch(p, agent));
  const rows = base.filter((p) => matchesTerms([p.customer_name, p.v_number, p.cheque_no], q) &&
    (when === "all" || chequeWhen(p) === when) && (sent === "all" || (sent === "sent") === p.sent));
  const sentCount = base.filter((p) => p.sent).length;
  const total = sum(rows);
  const showClass = company !== "pc";

  async function exportPdf() {
    if (!rows.length) return setExportError("Nothing to export with these filters.");
    setBusy(true);
    setExportError("");
    try { await chequesPdf(rows, { company, today: data.today, agent, agentText: agentText(agent), when, sent, q }); }
    catch { setExportError("Couldn't create the PDF. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  return (
    <section>
      <header className="bar">
        <h1>Cheques to send</h1>
        <Search value={q} onChange={setQ} placeholder="Customer, PDC no. or cheque no." label="Find a cheque" />
        <CompanySelect value={company} onChange={(c) => { onCompany(c); setAgent(""); }} />
        <AgentSelect value={agent} onChange={setAgent} names={agentNames(all)} hasNone={all.some((p) => !p.agent_name)} />
        <button type="button" className="btn quiet" disabled={busy} onClick={exportPdf}>{busy ? "Preparing…" : "Export PDF"}</button>
      </header>
      <div className="filters">
        <div className="seg" role="group" aria-label="Cheque date">
          <button type="button" aria-pressed={when === "all"} onClick={() => setWhen("all")}>All <b>{base.length}</b></button>
          {WHEN_ORDER.map((w) => (
            <button key={w} type="button" aria-pressed={when === w} onClick={() => setWhen(w)}><i style={dot(w)} />{w} <b>{base.filter((p) => chequeWhen(p) === w).length}</b></button>
          ))}
        </div>
        <div className="seg" role="group" aria-label="Sent today">
          {(Object.keys(SENT) as (keyof typeof SENT)[]).map((k) => <button key={k} type="button" aria-pressed={sent === k} onClick={() => setSent(k)}>{SENT[k]}</button>)}
        </div>
      </div>
      <div className="progress">
        <span>Sent today <b>{sentCount}</b> of <b>{base.length}</b></span>
        <span className="track"><i style={{ width: `${base.length ? (sentCount / base.length) * 100 : 0}%` }} /></span>
        <span>Showing <b>{rows.length}</b> · Rs <b>{money(total)}</b></span>
      </div>
      {(error || exportError) && <p className="msg error" role="status">{error || exportError}</p>}
      <section className="sheet flush">
        <div className="tbl-wrap">
          {!rows.length ? <p className="empty">No cheques match these filters.{q.trim() ? " Only cheques dated up to tomorrow are listed here." : ""}</p> : (
            <table className="pdc-table">
              <thead><tr><th className="chk">Sent</th><th>Customer</th>{showClass && <th className="d-only">Class</th>}<th className="d-only">Cheque no.</th><th>Cheque date</th><th className="num">Amount</th></tr></thead>
              <tbody>{rows.map((p, i) => {
                const w = chequeWhen(p)!;
                return (
                  <tr key={`${chequeKey(p)}-${i}`} className={p.sent ? "is-sent" : undefined}>
                    <td className="chk"><input type="checkbox" checked={p.sent} aria-label={`Sent: ${p.customer_name} ${p.cheque_no || ""}`} onChange={(e) => onSent(p, e.target.checked)} /></td>
                    <td className="cust"><span>{p.customer_name}</span><small>{company === "all" && p.company ? `${COMPANY[p.company]} · ` : ""}{p.v_number}{p.agent_name ? ` · ${p.agent_name}` : ""}</small>{p.class_name && <small className="m-only">{p.class_name}</small>}</td>
                    {showClass && <td className="d-only">{p.class_name || "–"}</td>}
                    <td className="d-only">{p.cheque_no || p.v_number || "–"}</td>
                    <td>{fmtDate(p.cheque_date, true)}<br /><span className={`when${w === "Overdue" ? " over" : ""}`} style={dot(w)}>{w === "Overdue" ? `${plural(p.age!, "day")} late` : w}</span></td>
                    <Money n={p.amount} />
                  </tr>
                );
              })}</tbody>
              <tfoot><tr><td /><td>Total ({rows.length})</td>{showClass && <td className="d-only" />}<td className="d-only" /><td /><Money n={total} /></tr></tfoot>
            </table>
          )}
        </div>
      </section>
    </section>
  );
}
