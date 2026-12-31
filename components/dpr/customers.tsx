"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { customerPdf } from "@/lib/dpr/exports";
import {
  STATUSES, SORTS, agentNames, billBand, filterCustomers, fmtDate, groupByGl, money, plural, reason, short, sum,
  type Band, type Bill, type Cheque, type Customer, type Report, type Sort, type Status,
} from "@/lib/dpr/rules";
import { ExportPanel } from "./export-panel";
import { AgentSelect, Money, Search } from "./parts";
import type { Toast } from "./app";

const colour = (s: Status | "All") => (s === "All" ? "var(--k)" : `var(--s-${s.toLowerCase()})`);
const BANDS: { key: Band; label: string }[] = [{ key: "ok", label: "Within credit" }, { key: "warn", label: "Past credit days" }, { key: "bad", label: "Past credit + 30" }];
const style = (o: Record<string, string | number>) => o as React.CSSProperties;

export function Customers({ data, onToast }: { data: Report; onToast: (t: Toast) => void }) {
  const [status, setStatus] = useState<Status | "All">("All");
  const [agent, setAgent] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("risk");
  const [selected, setSelected] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const detail = useRef<HTMLElement>(null);

  const billsBy = useMemo(() => groupByGl(data.bills), [data.bills]);
  const pdcsBy = useMemo(() => groupByGl(data.pdcs), [data.pdcs]);
  const shown = useMemo(() => filterCustomers(data.customers, { status, agent, q, sort }), [data.customers, status, agent, q, sort]);
  const current = data.customers.find((c) => String(c.gl_code) === selected) ?? null;

  // A search that leaves one customer opens them.
  const only = q.trim() && shown.length === 1 ? String(shown[0].gl_code) : null;
  useEffect(() => { if (only) setSelected(only); }, [only]);

  const move = (d: 1 | -1) => {
    if (!shown.length) return;
    const i = shown.findIndex((c) => String(c.gl_code) === selected);
    const n = i < 0 ? (d > 0 ? 0 : shown.length - 1) : Math.max(0, Math.min(shown.length - 1, i + d));
    setSelected(String(shown[n].gl_code));
    const el = list.current?.querySelectorAll<HTMLButtonElement>(".citem")[n];
    el?.scrollIntoView({ block: "nearest" });
    el?.focus({ preventScroll: true });
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (exporting || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "")) return;
      const d = e.key === "ArrowDown" || e.key === "j" ? 1 : e.key === "ArrowUp" || e.key === "k" ? -1 : 0;
      if (!d || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      move(d);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });
  useEffect(() => {
    if (!selected) return;
    detail.current?.scrollTo(0, 0);
    if (matchMedia("(max-width: 760px)").matches) detail.current?.scrollIntoView({ block: "start" });
  }, [selected]);

  const tiles = (["All", ...STATUSES] as const).map((key) => ({ key, rows: key === "All" ? data.customers : data.customers.filter((c) => c.status === key) }));

  return (
    <section>
      <header className="bar">
        <h1>Customers</h1>
        <Search value={q} onChange={setQ} placeholder="Customer name or GL code" label="Search customers"
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
            if (e.key === "Escape") { setQ(""); e.currentTarget.blur(); }
          }} />
        {data.role !== "agent" && <AgentSelect value={agent} onChange={setAgent} names={agentNames(data.customers)} hasNone={data.customers.some((c) => !c.agent_name)} />}
        <select aria-label="Sort customers" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          {Object.entries(SORTS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
        {data.can_export && <button type="button" className="btn quiet" onClick={() => setExporting(true)}>Export list</button>}
      </header>

      <div className={`deck${status !== "All" ? " filtered" : ""}`} role="group" aria-label="Filter by status">
        {tiles.map((t) => (
          <button key={t.key} type="button" className={`sw${t.rows.length ? "" : " zero"}`} aria-pressed={status === t.key} style={style({ "--s": colour(t.key) })}
            onClick={() => setStatus(t.key === status ? "All" : t.key)}>
            <i /><span><b>{t.rows.length}</b><small>{t.key === "All" ? "All customers" : t.key}</small><small>Rs {short(sum(t.rows, (c) => c.total_due))}</small></span>
          </button>
        ))}
      </div>

      <div className={`work${current ? " has-detail" : ""}`}>
        <section className="list-pane" aria-label="Customer list">
          <p className="list-sum">{plural(shown.length, "customer")} · Rs {money(sum(shown, (c) => c.total_due))}{status !== "All" ? ` · ${status}` : ""}</p>
          <ul className="clist" role="listbox" aria-label="Customers" ref={list}>
            {shown.map((c) => (
              <li key={c.gl_code}>
                <button type="button" className="citem" role="option" aria-selected={String(c.gl_code) === selected} style={style({ "--s": colour(c.status) })}
                  onClick={() => setSelected(String(c.gl_code))}>
                  <i /><span className="nm">{c.customer_name}</span>
                  <span className={`amt${Number(c.total_due) < 0 ? " neg" : ""}`}>{money(c.total_due)}</span>
                  <span className="sub">{c.status} · GL {c.gl_code}{c.payment_term ? ` · ${c.payment_term}` : ""}{c.lbp != null ? ` · oldest bill ${c.lbp}d` : ""}</span>
                </button>
              </li>
            ))}
            {!shown.length && <li className="cempty">No customers match. Clear the search or pick another status.</li>}
          </ul>
        </section>
        <section className="detail-pane" aria-live="polite" ref={detail}>
          {current ? (
            <Detail key={current.gl_code} c={current} bills={billsBy.get(String(current.gl_code)) ?? []} pdcs={pdcsBy.get(String(current.gl_code)) ?? []}
              today={data.today} onBack={() => setSelected(null)} onToast={onToast} />
          ) : (
            <div className="placeholder">
              <p>Pick a customer to see why they have their status, their open bills and their cheques.</p>
              <p className="muted">Use ↑ and ↓ to move through the list.</p>
            </div>
          )}
        </section>
      </div>

      {exporting && <ExportPanel data={data} pdcsBy={pdcsBy} status={status} agent={agent} q={q} sort={sort} onClose={() => setExporting(false)} />}
    </section>
  );
}

function Detail({ c, bills, pdcs, today, onBack, onToast }: {
  c: Customer; bills: Bill[]; pdcs: Cheque[]; today: string; onBack: () => void; onToast: (t: Toast) => void;
}) {
  const [band, setBand] = useState<Band | null>(null);
  const [busy, setBusy] = useState(false);
  const bands = BANDS.map((b) => {
    const rows = bills.filter((x) => billBand(x.age, c.credit_days) === b.key);
    return { ...b, rows, amt: sum(rows) };
  });
  const total = bands.reduce((s, b) => s + Math.max(0, b.amt), 0);
  const rows = band ? bills.filter((b) => billBand(b.age, c.credit_days) === band) : bills;
  const passed = pdcs.filter((p) => p.age != null && p.age > 0), upcoming = pdcs.filter((p) => p.age == null || p.age <= 0);
  const net = Number(c.total_due || 0) - Number(c.total_pdc || 0);
  const days = (n: number | null) => (n != null ? plural(n, "day") : "–");
  const facts: [string, string, boolean?][] = [
    ["Payment type", c.payment_term || "–"], ["Total dues", money(c.total_due), Number(c.total_due) < 0], ["Total PDC", money(c.total_pdc)], ["Net amount (dues − PDC)", money(net), net < 0], ["Credit", days(c.credit_days)],
    ["Bills past credit", money(c.over_credit), Number(c.over_credit) > 0], ["Past credit + 30", money(c.over_credit_30), Number(c.over_credit_30) > 0],
    ["Oldest bill (LBP)", days(c.lbp)], ["Last bill (LBS)", c.lbs != null ? `${days(c.lbs)} ago` : "–"],
    ["Cheques past date", String(c.overdue_pdc_count || 0), c.overdue_pdc_count > 0], ["Overdue cheques total", money(sum(passed)), sum(passed) > 0],
  ];

  async function exportPdf() {
    setBusy(true);
    try { await customerPdf(c, bills, pdcs, today); }
    catch { onToast({ text: "Couldn't create the PDF. Check your connection and try again." }); }
    finally { setBusy(false); }
  }

  return (
    <article className="detail">
      <button type="button" className="link back-sm" onClick={onBack}>Back to customers</button>
      <header className="d-head">
        <div className="d-who"><h2>{c.customer_name}</h2><p className="muted">GL {c.gl_code}</p></div>
        <div className="d-sw" style={style({ "--s": colour(c.status) })}><i /><b>{c.status}</b></div>
        <button type="button" className="btn quiet small" disabled={busy} onClick={exportPdf}>{busy ? "Preparing…" : "Export PDF"}</button>
      </header>
      <p className="why">{reason(c)}</p>

      <section className="ageing">
        <div className="sec-head"><h3>Open bills by age</h3><span className="muted">credit {plural(Number(c.credit_days || 0), "day")}</span></div>
        <div className={`age-bar${band ? " filtered" : ""}`} role="group" aria-label="Filter bills by age">
          {total > 0 && bands.map((b) => b.amt > 0 && (
            <button key={b.key} type="button" className={`age-${b.key}`} aria-pressed={band === b.key} style={{ flex: b.amt }} title={`${b.label}: ${money(b.amt)}`}
              aria-label={`${b.label}, ${plural(b.rows.length, "bill")}, ${money(b.amt)}. Show only these bills`} onClick={() => setBand(band === b.key ? null : b.key)} />
          ))}
        </div>
        <div className="age-legend">
          {total > 0 ? bands.map((b) => <span key={b.key} className={`age-${b.key}`}><i />{b.label} <b>{money(b.amt)}</b> ({b.rows.length})</span>) : <span>No open bills.</span>}
        </div>
      </section>

      <dl className="facts">{facts.map(([k, v, bad]) => <div key={k}><dt>{k}</dt><dd className={bad ? "bad" : undefined}>{v}</dd></div>)}</dl>

      <div className="tables">
        <section>
          <div className="sec-head"><h3>Bills</h3><span className="muted">{band ? `${rows.length} of ` : ""}{plural(bills.length, "bill")}</span></div>
          <div className="tbl-wrap">
            {!bills.length ? <p className="empty">No open bills.</p> : (
              <table>
                <thead><tr><th>Bill no.</th><th>Date</th><th className="num">Age</th><th className="num">Amount</th></tr></thead>
                <tbody>{rows.map((b, i) => {
                  const k = billBand(b.age, c.credit_days);
                  return <tr key={i}><td>{b.v_no || "–"}</td><td>{fmtDate(b.v_date)}</td>
                    <td className={`num${k === "bad" ? " t-bad" : k === "warn" ? " t-warn" : ""}`}>{b.age != null ? `${b.age}d` : "–"}</td><Money n={b.amount} /></tr>;
                })}</tbody>
                <tfoot><tr><td colSpan={3}>{band ? "Shown" : "Total"}</td><Money n={sum(rows)} /></tr></tfoot>
              </table>
            )}
          </div>
        </section>
        <section>
          <div className="sec-head"><h3>Cheques (PDC)</h3><span className="muted">{plural(pdcs.length, "cheque")}</span></div>
          {pdcs.length > 0 && <p className="split">Past cheque date {money(sum(passed))} ({passed.length}), upcoming or today {money(sum(upcoming))} ({upcoming.length})</p>}
          <div className="tbl-wrap">
            {!pdcs.length ? <p className="empty">No PDC held.</p> : (
              <table>
                <thead><tr><th>Cheque no.</th><th>Date</th><th className="num">Age</th><th className="num">Amount</th></tr></thead>
                <tbody>{pdcs.map((p, i) => (
                  <tr key={i}><td>{p.cheque_no || p.v_number || "–"}</td><td>{fmtDate(p.cheque_date, true)}</td>
                    <td className="num">{p.age == null ? "–" : p.age > 0 ? <span className="t-bad">{p.age}d late</span> : p.age === 0 ? "today" : <span className="muted">in {-p.age}d</span>}</td>
                    <Money n={p.amount} /></tr>
                ))}</tbody>
                <tfoot><tr><td colSpan={3}>Total</td><Money n={sum(pdcs)} /></tr></tfoot>
              </table>
            )}
          </div>
        </section>
      </div>

      <details className="rules">
        <summary>How the status is decided</summary>
        <ol>
          {([["green", "Green: total dues are Rs 2,500 or less."], ["black", "Black: cheques past their date, and bills past credit + 30 days exceed total PDC."],
            ["gray", "Gray: cheques past their date."], ["blue", "Blue: bills past credit + 30 days exceed total PDC."], ["red", "Red: bills past credit days exceed total PDC."],
            ["yellow", "Yellow: PDC covers bills past credit days, but the oldest bill is past credit days."], ["green", "Green: none of the above."]] as const)
            .map(([s, text]) => <li key={text}><i className="dot" style={style({ "--i": `var(--s-${s})` })} />{text}</li>)}
        </ol>
        <p>Rules are checked in this order; the first one that applies sets the status.</p>
      </details>
    </article>
  );
}
