"use client";

import { useEffect, useState } from "react";
import { fetchBizSent, fetchSent } from "@/lib/dpr/data";
import { sentExcel } from "@/lib/dpr/exports";
import { COMPANY, addDays, agentMatch, agentNames, fmtDate, matchesTerms, money, plural, sum, type CompanyFilter, type SentCheque } from "@/lib/dpr/rules";
import { AgentSelect, CompanySelect, Money, Search } from "./parts";

export function Sent({ today, company, onCompany }: { today: string; company: CompanyFilter; onCompany: (c: CompanyFilter) => void }) {
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [q, setQ] = useState("");
  const [agent, setAgent] = useState("");
  const [loaded, setLoaded] = useState<SentCheque[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const rangeError = !from || !to ? "Pick both dates." : from > to ? "The first date is after the second. Swap them." : "";

  useEffect(() => {
    if (rangeError) return;
    let stale = false;
    setLoaded(null);
    setError("");
    Promise.all([
      company === "biz" ? [] : fetchSent(from, to).then((r) => r.map((x): SentCheque => ({ ...x, company: "pc" }))),
      company === "pc" ? [] : fetchBizSent(from, to),
    ])
      .then(([pc, biz]) => {
        if (!stale) setLoaded([...pc, ...biz].sort((a, b) => b.sent_date.localeCompare(a.sent_date) || (a.customer_name || "").localeCompare(b.customer_name || "")));
      })
      .catch(() => { if (!stale) { setLoaded([]); setError("Couldn't load sent cheques. Check your connection and try again."); } });
    return () => { stale = true; };
  }, [from, to, rangeError, company]);

  const rows = (loaded ?? []).filter((r) => agentMatch(r, agent) && matchesTerms([r.customer_name, r.cheque_no, r.v_number], q));
  const total = sum(rows);
  const showClass = company !== "pc";
  const ranges = [["Today", today, today], ["Yesterday", addDays(today, -1), addDays(today, -1)], ["Last 7 days", addDays(today, -6), today]] as const;

  async function exportExcel() {
    if (!rows.length) return setError("Nothing to export for these dates.");
    setBusy(true);
    setError("");
    try { await sentExcel(rows, from, to, company); }
    catch { setError("Couldn't create the Excel file. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  return (
    <section>
      <header className="bar">
        <h1>Sent cheques</h1>
        <Search value={q} onChange={setQ} placeholder="Customer or cheque no." label="Find a sent cheque" />
        <CompanySelect value={company} onChange={(c) => { onCompany(c); setAgent(""); }} />
        <AgentSelect value={agent} onChange={setAgent} names={agentNames(loaded ?? [])} hasNone={(loaded ?? []).some((r) => !r.agent_name)} />
        <button type="button" className="btn quiet" disabled={busy} onClick={exportExcel}>{busy ? "Preparing…" : "Export Excel"}</button>
      </header>
      <div className="filters">
        <div className="seg" role="group" aria-label="Sent">
          {ranges.map(([label, f, t]) => <button key={label} type="button" aria-pressed={from === f && to === t} onClick={() => { setFrom(f); setTo(t); }}>{label}</button>)}
        </div>
        <div className="dates">
          <label htmlFor="sent-from">From</label><input id="sent-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <label htmlFor="sent-to">to</label><input id="sent-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>
      {!rangeError && loaded && !error && <p className="sum-line"><b>{plural(rows.length, "cheque")}</b> sent, Rs <b>{money(total)}</b></p>}
      {(rangeError || error) && <p className="msg error" role="status">{rangeError || error}</p>}
      <section className="sheet flush">
        <div className="tbl-wrap">
          {!loaded ? <p className="empty">Loading…</p> : !rows.length ? <p className="empty">No cheques were sent on these dates.</p> : (
            <table>
              <thead><tr><th>Sent on</th><th>Customer</th>{showClass && <th className="d-only">Class</th>}<th className="d-only">Cheque no.</th><th>Cheque date</th><th className="num">Amount</th></tr></thead>
              <tbody>{rows.map((r, i) => (
                <tr key={i}>
                  <td>{fmtDate(r.sent_date, true)}</td>
                  <td className="cust"><span>{r.customer_name || "–"}</span><small>{[company === "all" && r.company ? COMPANY[r.company] : "", r.agent_name].filter(Boolean).join(" · ")}</small><small className="m-only">{[r.class_name, r.cheque_no || r.v_number].filter(Boolean).join(" · ")}</small></td>
                  {showClass && <td className="d-only">{r.class_name || "–"}</td>}
                  <td className="d-only">{r.cheque_no || r.v_number || "–"}</td>
                  <td>{fmtDate(r.cheque_date, true)}</td>
                  <Money n={r.amount} />
                </tr>
              ))}</tbody>
              <tfoot><tr><td /><td>Total ({rows.length})</td>{showClass && <td className="d-only" />}<td className="d-only" /><td /><Money n={total} /></tr></tfoot>
            </table>
          )}
        </div>
      </section>
    </section>
  );
}
