"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchReport, setChequeSent } from "@/lib/dpr/data";
import { chequeWhen, chequeWindow, fmtDate, type Report } from "@/lib/dpr/rules";
import { Customers } from "./customers";
import { Cheques } from "./cheques";
import { Sent } from "./sent";
import { short } from "@/lib/portal/format";
import { ChequesByMonth, spark, useTrends } from "../trends";
import { ageBars, Card, HBars, Kpis, salespersonBars } from "../dash";

export type View = "customers" | "pdc" | "sent";
export type Toast = { text: string; undo?: () => void };
const VIEW_KEY = "printcell-dpr-view";
const ROLE_VIEWS: Record<Report["role"], View[]> = { full: ["customers", "pdc", "sent"], pdc: ["pdc", "sent"], agent: ["customers"] };
const LABELS: Record<View, string> = { customers: "Customers", pdc: "Cheques to send", sent: "Sent cheques" };

export function DprApp() {
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<View | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [saveError, setSaveError] = useState("");
  const trends = useTrends(!!data);
  const pending = useRef(0);

  const load = useCallback(async () => {
    try {
      const d = await fetchReport();
      // A tick still being saved would be overwritten by an older answer.
      if (pending.current) return;
      setData(d);
      setError("");
    } catch (e) {
      const denied = /invalid access code/i.test((e as Error).message);
      setError(denied ? "Your portal login doesn't include DPR. Ask a portal admin." : "Couldn't load the report. Check your connection and try again.");
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!data || view) return;
    const allowed = ROLE_VIEWS[data.role];
    const saved = sessionStorage.getItem(VIEW_KEY) as View | null;
    setView(saved && allowed.includes(saved) ? saved : allowed[0]);
  }, [data, view]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.undo ? 7000 : 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const open = (v: View) => {
    sessionStorage.setItem(VIEW_KEY, v);
    setView(v);
    // Pick up ticks made on other devices.
    if (v === "pdc") load();
  };

  const mark = (vNumber: string, sent: boolean) =>
    setData((d) => d && { ...d, pdcs: d.pdcs.map((p) => (p.v_number === vNumber ? { ...p, sent } : p)) });

  async function setSent(vNumber: string, sent: boolean, quiet = false) {
    const p = data?.pdcs.find((x) => x.v_number === vNumber);
    if (!p) return;
    mark(vNumber, sent);
    setSaveError("");
    pending.current++;
    try {
      await setChequeSent(vNumber, sent);
      if (!quiet) setToast({ text: sent ? `Marked as sent: ${p.customer_name}` : "Marked as not sent", undo: () => setSent(vNumber, !sent, true) });
    } catch {
      mark(vNumber, !sent);
      setSaveError("Couldn't save that tick. Check your connection and try again.");
    } finally {
      pending.current--;
    }
  }

  if (!data || !view) {
    return (
      <div className="dpr">
        {error ? <p className="msg error" role="alert">{error} <button type="button" className="link" onClick={load}>Try again</button></p>
          : <p className="boot">Loading…</p>}
      </div>
    );
  }

  const unsent = chequeWindow(data.pdcs).filter((p) => !p.sent);
  const late = unsent.filter((p) => chequeWhen(p) === "Overdue").length;
  const refreshed = data.refreshed_at && new Date(data.refreshed_at).toLocaleString("en-GB", { timeZone: "Asia/Kathmandu", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="dpr">
      <div className="topline">
        <nav className="views" aria-label="DPR views">
          {ROLE_VIEWS[data.role].map((v) => (
            <button key={v} type="button" className="view-btn" aria-current={view === v ? "page" : undefined} onClick={() => open(v)}>
              {LABELS[v]}
              {v === "customers" && <span className="pill mute">{data.customers.length}</span>}
              {v === "pdc" && (
                <span className={`pill ${late ? "hot" : unsent.length ? "mute" : "done"}`} title={unsent.length ? `${unsent.length} to send` : "All cheques sent"}>
                  {!unsent.length ? "All sent" : late ? `${late} late` : unsent.length}
                </span>
              )}
            </button>
          ))}
        </nav>
        <span className="fresh">Data of {fmtDate(data.report_date)}{refreshed ? `, updated ${refreshed}` : ""}</span>
      </div>

      {view === "customers" && data.role !== "pdc" && (
        <Kpis items={[
          { label: "Outstanding", value: `Rs ${short(data.customers.reduce((s, c) => s + Number(c.total_due), 0))}`, note: `${data.customers.length} customers`, spark: spark(trends, "total") },
          { label: "Bills over 90 days", value: `Rs ${short(data.bills.filter((b) => (b.age ?? 0) > 90).reduce((s, b) => s + Number(b.amount), 0))}`, note: "by bill date", tone: "bad", spark: spark(trends, "over90") },
          { label: "Cheques overdue", value: data.pdcs.filter((p) => (p.age ?? 0) > 0).length, note: `Rs ${short(data.pdcs.filter((p) => (p.age ?? 0) > 0).reduce((s, p) => s + Number(p.amount), 0))}`, tone: "bad", spark: spark(trends, "overdue", false) },
          { label: "Past credit days", value: data.customers.filter((c) => Number(c.net_over_credit) > 0).length, note: "customers", tone: "warn" },
        ]} />
      )}
      {view === "customers" && data.role !== "pdc" && (
        <div className="d-cards">
          <Card title="Receivables by bill age"><HBars rows={ageBars(data.bills)} empty="No open bills." /></Card>
          {data.role === "full" && <Card title="Outstanding by salesperson"><HBars rows={salespersonBars(data.customers, 5)} /></Card>}
        </div>
      )}
      {data.role !== "agent" && view === (data.role === "pdc" ? "sent" : "customers") && <div className="d-cards"><ChequesByMonth today={data.today} /></div>}
      {view === "customers" && <Customers data={data} onToast={setToast} />}
      {view === "pdc" && <Cheques data={data} error={saveError} onSent={setSent} />}
      {view === "sent" && <Sent today={data.today} />}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <span>{toast.text}</span>
          {toast.undo && <button type="button" onClick={() => { const f = toast.undo!; setToast(null); f(); }}>Undo</button>}
        </div>
      )}
    </div>
  );
}
