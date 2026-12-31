"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { fetchBizCheques, fetchReport, setBizSent, setChequeSent } from "@/lib/dpr/data";
import { chequeKey, fmtDate, type Cheque, type CompanyFilter, type Report } from "@/lib/dpr/rules";
import { ROLE_VIEWS, type View } from "@/lib/dpr/views";
import { Customers } from "./customers";
import { Cheques } from "./cheques";
import { Sent } from "./sent";
import { short } from "@/lib/portal/format";
import { ChequesByMonth, spark, useTrends } from "../trends";
import { ageBars, Card, HBars, Kpis, salespersonBars } from "../dash";

export type Toast = { text: string; undo?: () => void };
const VIEW_KEY = "printcell-dpr-view";

export function DprApp() {
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<View | null>(null);
  const asked = useSearchParams().get("view") as View | null; // picked in the DPR menu
  const [biz, setBiz] = useState<{ pdcs: Cheque[]; synced_at: string | null } | null>(null);
  const [bizError, setBizError] = useState("");
  const [company, setCompany] = useState<CompanyFilter>("all");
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
      if (d.role !== "agent") {
        try {
          const b = await fetchBizCheques();
          if (!pending.current) { setBiz(b); setBizError(""); }
        } catch { setBizError("Couldn't load Biz Print cheques. They are missing from this list."); }
      }
      setError("");
    } catch (e) {
      const denied = /invalid access code/i.test((e as Error).message);
      setError(denied ? "Your portal login doesn't include DPR. Ask a portal admin." : "Couldn't load the report. Check your connection and try again.");
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const role = data?.role;
  useEffect(() => {
    if (!role) return;
    const allowed = ROLE_VIEWS[role];
    const saved = sessionStorage.getItem(VIEW_KEY) as View | null;
    const next = asked && allowed.includes(asked) ? asked : saved && allowed.includes(saved) ? saved : allowed[0];
    sessionStorage.setItem(VIEW_KEY, next);
    setView(next);
    if (next !== asked) window.history.replaceState(null, "", `/dpr?view=${next}`);
  }, [role, asked]);

  // Pick up ticks made on other devices each time the cheques page is opened again.
  const shown = useRef<View | null>(null);
  useEffect(() => {
    if (shown.current && shown.current !== view && view === "pdc") load();
    shown.current = view;
  }, [view, load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.undo ? 7000 : 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const mark = (key: string, sent: boolean) => {
    const tick = (p: Cheque) => (chequeKey(p) === key ? { ...p, sent } : p);
    setData((d) => d && { ...d, pdcs: d.pdcs.map(tick) });
    setBiz((b) => b && { ...b, pdcs: b.pdcs.map(tick) });
  };

  async function setSent(p: Cheque, sent: boolean, quiet = false) {
    const key = chequeKey(p);
    mark(key, sent);
    setSaveError("");
    pending.current++;
    try {
      await (p.company === "biz" ? setBizSent(p, sent) : setChequeSent(p.v_number, sent));
      if (!quiet) setToast({ text: sent ? `Marked as sent: ${p.customer_name}` : "Marked as not sent", undo: () => setSent(p, !sent, true) });
    } catch {
      mark(key, !sent);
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

  const stamp = (at: string) => new Date(at).toLocaleString("en-GB", { timeZone: "Asia/Kathmandu", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  const refreshed = data.refreshed_at && stamp(data.refreshed_at);
  const cheques = [...data.pdcs.map((p): Cheque => ({ ...p, company: "pc" })), ...(biz?.pdcs ?? [])];

  return (
    <div className="dpr">
      <div className="topline">
        <span className="fresh">Data of {fmtDate(data.report_date)}{refreshed ? `, updated ${refreshed}` : ""}{view !== "customers" && biz?.synced_at ? `. Biz Print updated ${stamp(biz.synced_at)}` : ""}</span>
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
      {view === "pdc" && <Cheques data={{ ...data, pdcs: cheques }} company={company} onCompany={setCompany} error={saveError || (company === "pc" ? "" : bizError)} onSent={setSent} />}
      {view === "sent" && <Sent today={data.today} company={company} onCompany={setCompany} />}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <span>{toast.text}</span>
          {toast.undo && <button type="button" onClick={() => { const f = toast.undo!; setToast(null); f(); }}>Undo</button>}
        </div>
      )}
    </div>
  );
}
