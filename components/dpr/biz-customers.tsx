"use client";

import { useMemo, useState } from "react";
import { bizCustomers, DIGITAL_DAYS, DIGITAL_MAX_OVERDUE, NEVER_OVERDUE, type BizCustomer, type BizReport, type Book, type ClassRow } from "@/lib/dpr/biz";
import { bizExcel } from "@/lib/dpr/exports";
import { STATUSES, fmtDate, money, plural, sum, type Status } from "@/lib/dpr/rules";
import { Money, Search } from "./parts";

const colour = (s: Status | "All") => (s === "All" ? "var(--k)" : `var(--s-${s.toLowerCase()})`);
const style = (v: Record<string, string>) => v as React.CSSProperties;
const FIGURES = [["Dues", "dues"], ["PDCs", "pdc"], ["Net", "net"], ["Overdue", "overdueValue"]] as const;

const RULES: Record<Book, string[]> = {
  digital: [
    `A Click bill is overdue after ${DIGITAL_DAYS} days. Machine and AMC are never counted as overdue. Others does not affect the colour.`,
    "Black: Click PDCs are less than overdue Click bills and more than 3 PDCs are overdue.",
    "Gray: a PDC is overdue.",
    "Green: Click PDCs are more than overdue Click bills.",
    `Otherwise by overdue Click bills: up to the number allowed (${DIGITAL_MAX_OVERDUE} unless set for the customer) Green, then one more Yellow, two Red, three Blue, four or more Black.`,
  ],
  paper: [
    "A bill is overdue after the customer's Credit Days.",
    "Green: no PDC is overdue and PDCs cover the overdue bills.",
    "Black: oldest bill is over Credit Days + 60 and a PDC is overdue.",
    "Blue: oldest bill is over Credit Days + 15.",
    "Gray: a PDC is overdue.",
    "Red: oldest bill is over Credit Days.",
    "Otherwise Green.",
  ],
};

type Save = (gl: string, value: number) => Promise<void>;

export function BizCustomers({ book, report, today, onCreditDays, onBillLimit }: {
  book: Book; report: BizReport; today: string; onCreditDays: Save; onBillLimit?: Save;
}) {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<Status | "All">("All");
  const [sort, setSort] = useState<"risk" | "net" | "name">("risk");
  const [open, setOpen] = useState("");
  const [exportError, setExportError] = useState("");
  const all = useMemo(() => bizCustomers(report, book, today), [report, book, today]);

  const needle = q.trim().toLowerCase();
  const found = all.filter((c) => !needle || c.name.toLowerCase().includes(needle) || c.gl_code.includes(needle));
  const rows = found.filter((c) => status === "All" || c.status === status).sort((a, b) =>
    sort === "name" ? a.name.localeCompare(b.name) : sort === "net" ? b.net - a.net : STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) || b.net - a.net);
  const title = book === "digital" ? "Digital" : "Paper";

  async function exportExcel() {
    if (!rows.length) return setExportError("Nothing to export with these filters.");
    setExportError("");
    try { await bizExcel(rows, book, today); }
    catch { setExportError("Couldn't create the Excel file. Check your connection and try again."); }
  }

  return (
    <section className="biz">
      <header className="bar">
        <h1>{title}</h1>
        <Search value={q} onChange={setQ} placeholder="Customer or GL code" label="Find a customer" />
        <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="risk">Worst status first</option><option value="net">Highest net first</option><option value="name">A to Z</option>
        </select>
        <button type="button" className="btn quiet" onClick={exportExcel}>Export Excel</button>
      </header>
      <div className="filters">
        <div className="seg" role="group" aria-label="Status">
          <button type="button" aria-pressed={status === "All"} onClick={() => setStatus("All")}>All <b>{found.length}</b></button>
          {STATUSES.map((s) => <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}><i style={style({ "--i": colour(s) })} />{s} <b>{found.filter((c) => c.status === s).length}</b></button>)}
        </div>
      </div>
      <p className="sum-line"><b>{plural(rows.length, "customer")}</b> · Dues Rs <b>{money(sum(rows, (c) => c.dues))}</b> · PDCs Rs <b>{money(sum(rows, (c) => c.pdc))}</b> · Net Rs <b>{money(sum(rows, (c) => c.net))}</b></p>
      {exportError && <p className="msg error" role="status">{exportError}</p>}
      {!rows.length ? <p className="empty">No customers match.</p> : (
        <ul className="biz-list">
          {rows.map((c) => {
            const isOpen = open === c.gl_code;
            return (
              <li key={c.gl_code} style={style({ "--s": colour(c.status) })}>
                <button type="button" className="biz-row" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? "" : c.gl_code)}>
                  <span className="who"><i /><b>{c.name}</b><small>{c.status}</small></span>
                  {FIGURES.map(([label, key]) => <span key={key} className="fig"><small>{label}</small><b className={key === "overdueValue" && c[key] > 0 ? "neg" : undefined}>{money(c[key])}</b></span>)}
                  <span className="fig"><small>LBP</small><b>{c.lbp === null ? "–" : `${c.lbp} d`}</b></span>
                </button>
                {isOpen && <Detail c={c} book={book} onCreditDays={onCreditDays} onBillLimit={onBillLimit} />}
              </li>
            );
          })}
        </ul>
      )}
      <details className="rules"><summary>How the colours work</summary><ol>{RULES[book].map((r) => <li key={r}>{r}</li>)}</ol></details>
    </section>
  );
}

function Detail({ c, book, onCreditDays, onBillLimit }: { c: BizCustomer; book: Book; onCreditDays: Save; onBillLimit?: Save }) {
  const click = c.classes.find((x) => x.name === "Click");
  return (
    <div className="biz-detail">
      <p className="why">{c.why}</p>
      <dl className="facts">
        <div><dt>Overdue PDCs</dt><dd className={c.overduePdcs ? "bad" : undefined}>{c.overduePdcs}</dd></div>
        {book === "digital"
          ? <div><dt>Overdue Click bills (max {c.maxBills})</dt><dd className={(click?.overdueBills ?? 0) > c.maxBills! ? "bad" : undefined}>{click?.overdueBills ?? 0}</dd></div>
          : <div><dt>Overdue bills</dt><dd>{c.overdueBills}</dd></div>}
        <div><dt>GL code</dt><dd>{c.gl_code}</dd></div>
      </dl>
      {book === "paper" && <Setting key={c.gl_code} id={`cd-${c.gl_code}`} label="Credit Days" saved={c.creditDays!} onSave={(n) => onCreditDays(c.gl_code, n)} />}
      {book === "digital" && onBillLimit && <Setting key={c.gl_code} id={`mb-${c.gl_code}`} label="Overdue Click bills allowed" saved={c.maxBills!} onSave={(n) => onBillLimit(c.gl_code, n)} />}
      {c.classes.map((x) => <ClassBlock key={x.name} x={x} />)}
    </div>
  );
}

function Setting({ id, label, saved, onSave }: { id: string; label: string; saved: number; onSave: (n: number) => Promise<void> }) {
  const [value, setValue] = useState(String(saved));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form className="credit" onSubmit={async (e) => {
      e.preventDefault();
      const n = Number(value);
      if (value.trim() === "" || !Number.isInteger(n) || n < 0 || n > 365) return setError("Enter a whole number from 0 to 365.");
      setBusy(true); setError("");
      try { await onSave(n); } catch { setError("Couldn't save. Check your connection and try again."); }
      setBusy(false);
    }}>
      <label htmlFor={id}>{label}</label>
      <input id={id} type="number" min={0} max={365} inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} />
      <button className="btn quiet small" disabled={busy || value === String(saved)}>Save</button>
      {error && <span className="msg error" role="alert">{error}</span>}
    </form>
  );
}

function ClassBlock({ x }: { x: ClassRow }) {
  const counts = !NEVER_OVERDUE.includes(x.name);
  return (
    <details className="cls">
      <summary>
        <span>{x.name}</span>
        <span><small>Net</small> <b>{money(x.net)}</b></span>
        <span><small>Overdue</small> <b className={x.overdueValue > 0 ? "neg" : undefined}>{counts ? money(x.overdueValue) : "Not counted"}</b></span>
      </summary>
      <dl className="facts">
        <div><dt>Dues</dt><dd>{money(x.dues)}</dd></div>
        <div><dt>PDCs</dt><dd>{money(x.pdc)}</dd></div>
        <div><dt>Net</dt><dd>{money(x.net)}</dd></div>
        {counts && <div><dt>Overdue bills</dt><dd>{x.overdueBills} · {money(x.overdueValue)}</dd></div>}
        {counts && <div><dt>Overdue PDCs</dt><dd className={x.overduePdcs ? "bad" : undefined}>{x.overduePdcs} · {money(x.overduePdcValue)}</dd></div>}
      </dl>
      <div className="tbl-wrap">
        {x.bills.length > 0 && (
          <table>
            <thead><tr><th>Bill</th><th>Date</th><th className="num">Age</th><th className="num">Unpaid</th></tr></thead>
            <tbody>{x.bills.map((b, i) => <tr key={i}><td>{b.v_no}</td><td>{fmtDate(b.v_date, true)}</td><td className={`num${b.overdue ? " t-bad" : ""}`}>{b.age} d</td><Money n={b.open} /></tr>)}</tbody>
          </table>
        )}
        {x.pdcs.length > 0 && (
          <table>
            <thead><tr><th>Cheque</th><th>Date</th><th className="num">Late</th><th className="num">Amount</th></tr></thead>
            <tbody>{x.pdcs.map((p, i) => <tr key={i}><td>{p.cheque_no || p.v_number}</td><td>{fmtDate(p.cheque_date, true)}</td><td className={`num${p.overdue ? " t-bad" : ""}`}>{p.late > 0 ? `${p.late} d` : "–"}</td><Money n={p.amount} /></tr>)}</tbody>
          </table>
        )}
      </div>
    </details>
  );
}
