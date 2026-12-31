"use client";

import { useEffect, useRef, useState } from "react";
import { fetchExportRows } from "@/lib/dpr/data";
import { COLS, customerList, type Item } from "@/lib/dpr/exports";
import { STATUSES, SORTS, filterCustomers, plural, type Cheque, type Report, type Sort, type Status } from "@/lib/dpr/rules";
import { agentText } from "./parts";

type Props = { data: Report; pdcsBy: Map<string, Cheque[]>; status: Status | "All"; agent: string; q: string; sort: Sort; onClose: () => void };
const DEFAULT_COLS = COLS.filter((c) => c.on).map((c) => c.k);
// Saved views: a view sets the statuses and the columns together.
const VIEWS: Record<string, { name: string; note: string; st?: Status[]; cols: string[]; pdcView?: boolean }> = {
  default: { name: "Default", note: "Every status in the current list, with the usual columns.", cols: DEFAULT_COLS },
  control: { name: "Control", note: "Black, Gray and Blue customers with their agent and status.", st: ["Black", "Gray", "Blue"], cols: ["agent", "status"] },
  control2: { name: "Control-2", note: "Control, plus the oldest bill (LBP) and last bill (LBS) days.", st: ["Black", "Gray", "Blue"], cols: ["agent", "status", "lbp", "lbs"] },
  pdc: { name: "PDC Customers", note: "Customers whose net amount is over 1,000, whatever their status, with each agent as a heading: status colour, payment type, the net amount remaining, the oldest bill (LBP) days and the Reminder count (days in a row on this report, not counting Saturdays).", st: [...STATUSES], cols: ["status", "term", "netamt", "lbp", "reminder"], pdcView: true },
};

export function ExportPanel({ data, pdcsBy, status, agent, q, sort, onClose }: Props) {
  const current: Status[] = status === "All" ? [...STATUSES] : [status];
  const [view, setView] = useState<string | null>("default");
  const [statuses, setStatuses] = useState<Status[]>(current);
  const [keys, setKeys] = useState<string[]>(DEFAULT_COLS);
  const [busy, setBusy] = useState<"pdf" | "xlsx" | null>(null);
  const [msg, setMsg] = useState("");
  const close = useRef<HTMLButtonElement>(null);
  const pdcView = Boolean(view && VIEWS[view].pdcView);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    close.current?.focus({ preventScroll: true });
    return () => opener?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onClose]);

  const applyView = (v: string) => { setView(v); setStatuses(VIEWS[v].st ?? current); setKeys(VIEWS[v].cols); setMsg(""); };
  // Any hand edit leaves the saved view.
  const pickStatuses = (s: Status[]) => { setView(null); setStatuses(s); };
  const pickCols = (k: string[]) => { setView(null); setKeys(k); };
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  async function run(kind: "pdf" | "xlsx") {
    const wanted = pdcView ? [...STATUSES] : STATUSES.filter((s) => statuses.includes(s));
    if (!wanted.length) return setMsg("Tick at least one status.");
    const picked = filterCustomers(data.customers, { status: "All", agent, q, sort })
      .filter((c) => wanted.includes(c.status) && (!pdcView || Number(c.total_due || 0) - Number(c.total_pdc || 0) > 1000));
    if (!picked.length) return setMsg(`No customers have ${pdcView ? "a net amount over 1,000" : "those statuses"}${q.trim() || agent ? " with this search or agent." : "."}`);
    setBusy(kind);
    setMsg("");
    try {
      const by = new Map((await fetchExportRows()).map((r) => [String(r.gl_code), r]));
      const items: Item[] = picked.flatMap((c) => { const r = by.get(String(c.gl_code)); return r ? [{ c, r }] : []; });
      await customerList(items, { kind, keys, statuses: wanted, pdcView, pdcsBy, reportDate: data.report_date, today: data.today,
        agentText: agent ? agentText(agent) : "", q: q.trim(), sortText: SORTS[sort] });
      setMsg(`Exported ${plural(items.length, "customer")}.`);
    } catch (e) {
      setMsg((e as { code?: string }).code === "42501" ? "This login can't export the list." : "Couldn't create the file. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="panel" role="dialog" aria-modal="true" aria-label="Export the customer list">
        <header className="panel-head"><h2>Export the customer list</h2><button ref={close} type="button" className="icon-btn" aria-label="Close" onClick={onClose}>✕</button></header>
        <div className="panel-body">
          <p>Customers with these statuses, matching the current search and agent, in the current order. Pick the columns you want.</p>
          <div className="seg" role="group" aria-label="Export view">
            {Object.entries(VIEWS).map(([k, v]) => <button key={k} type="button" aria-pressed={view === k} onClick={() => applyView(k)}>{v.name}</button>)}
          </div>
          {view && <p className="muted">{VIEWS[view].note}</p>}
          {!pdcView && (
            <>
              <fieldset className="pick-st">
                <legend>Statuses</legend>
                {STATUSES.map((s) => (
                  <label key={s} style={{ "--s": `var(--s-${s.toLowerCase()})` } as React.CSSProperties}>
                    <input type="checkbox" checked={statuses.includes(s)} onChange={() => pickStatuses(toggle(statuses, s))} /><i />{s}
                  </label>
                ))}
              </fieldset>
              <p><button type="button" className="link" onClick={() => pickStatuses([...STATUSES])}>All</button> · <button type="button" className="link" onClick={() => pickStatuses([])}>None</button></p>
            </>
          )}
          <fieldset className="pick-st">
            <legend>Columns <small className="muted">(customer name is always included)</small></legend>
            {COLS.map((c) => <label key={c.k}><input type="checkbox" checked={keys.includes(c.k)} onChange={() => pickCols(toggle(keys, c.k))} />{c.label}</label>)}
          </fieldset>
          <p>
            <button type="button" className="link" onClick={() => pickCols(COLS.map((c) => c.k))}>All</button> · <button type="button" className="link" onClick={() => pickCols([])}>None</button> · <button type="button" className="link" onClick={() => pickCols(DEFAULT_COLS)}>Default</button>
          </p>
          <div className="actions">
            <button type="button" className="btn" disabled={busy !== null} onClick={() => run("pdf")}>{busy === "pdf" ? "Preparing…" : "Export PDF"}</button>
            <button type="button" className="btn quiet" disabled={busy !== null} onClick={() => run("xlsx")}>{busy === "xlsx" ? "Preparing…" : "Export Excel"}</button>
          </div>
          <p className="msg" role="status">{msg}</p>
        </div>
      </aside>
    </>
  );
}
