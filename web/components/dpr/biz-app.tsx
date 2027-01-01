"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { fetchBizCheques, fetchBizReport, fetchBizTrends, setBizSent, setBillLimit, setCreditDays, type BizTrendDay } from "@/lib/dpr/data";
import type { BizReport } from "@/lib/dpr/biz";
import { chequeKey, type Cheque } from "@/lib/dpr/rules";
import { BIZ_VIEWS, type BizView } from "@/lib/dpr/views";
import type { Toast } from "./app";
import { BizCustomers } from "./biz-customers";
import { BizDashboard } from "./biz-dash";
import { Cheques } from "./cheques";
import { Sent } from "./sent";

const VIEW_KEY = "printcell-dpr-biz-view";
const stamp = (at: string) => new Date(at).toLocaleString("en-GB", { timeZone: "Asia/Kathmandu", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const kathmanduToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kathmandu" });

export function BizApp({ role }: { role: "full" | "pdc" }) {
  const asked = useSearchParams().get("view") as BizView | null;
  const allowed = BIZ_VIEWS[role];
  const [view, setView] = useState<BizView | null>(null);
  const [report, setReport] = useState<BizReport | null>(null);
  const [trends, setTrends] = useState<Record<"digital" | "paper", BizTrendDay[]> | null>(null);
  const [cheques, setCheques] = useState<{ pdcs: Cheque[]; synced_at: string | null } | null>(null);
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [toast, setToast] = useState<Toast | null>(null);
  const pending = useRef(0);
  const today = kathmanduToday();

  useEffect(() => {
    const saved = sessionStorage.getItem(VIEW_KEY) as BizView | null;
    const next = asked && allowed.includes(asked) ? asked : saved && allowed.includes(saved) ? saved : allowed[0];
    sessionStorage.setItem(VIEW_KEY, next);
    setView(next);
    if (next !== asked) window.history.replaceState(null, "", `/dpr_biz?view=${next}`);
  }, [asked, allowed]);

  const needsReport = view === "digital" || view === "paper";
  const load = useCallback(async () => {
    setError("");
    try {
      if (needsReport) setReport(await fetchBizReport());
      else {
        const c = await fetchBizCheques();
        // A tick still being saved would be overwritten by an older answer.
        if (!pending.current) setCheques(c);
      }
    } catch (e) {
      setError(/not allowed/i.test((e as Error).message) ? "Your portal login doesn't include this page. Ask a portal admin." : "Couldn't load Biz Print. Check your connection and try again.");
    }
  }, [needsReport]);
  useEffect(() => { if (view) load(); }, [view, load]);
  // Without the history the cards simply show no line.
  useEffect(() => { if (needsReport) fetchBizTrends().then(setTrends).catch(() => setTrends(null)); }, [needsReport]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.undo ? 7000 : 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const mark = (key: string, sent: boolean) => setCheques((c) => c && { ...c, pdcs: c.pdcs.map((p) => (chequeKey(p) === key ? { ...p, sent } : p)) });
  async function setSent(p: Cheque, sent: boolean, quiet = false) {
    const key = chequeKey(p);
    mark(key, sent);
    setSaveError("");
    pending.current++;
    try {
      await setBizSent(p, sent);
      if (!quiet) setToast({ text: sent ? `Marked as sent: ${p.customer_name}` : "Marked as not sent", undo: () => setSent(p, !sent, true) });
    } catch {
      mark(key, !sent);
      setSaveError("Couldn't save that tick. Check your connection and try again.");
    } finally {
      pending.current--;
    }
  }

  async function saveCreditDays(glCode: string, days: number) {
    await setCreditDays(glCode, days);
    setReport((r) => r && { ...r, credit_days: { ...r.credit_days, [glCode]: days } });
    setToast({ text: `Credit Days saved: ${days}` });
  }

  async function saveBillLimit(glCode: string, max: number) {
    await setBillLimit(glCode, max);
    setReport((r) => r && { ...r, bill_limits: { ...r.bill_limits, [glCode]: max } });
    setToast({ text: `Bills allowed saved: ${max}` });
  }

  const loaded = needsReport ? report : view === "pdc" ? cheques : true;
  if (!view || !loaded) {
    return (
      <div className="dpr">
        {error ? <p className="msg error" role="alert">{error} <button type="button" className="link" onClick={load}>Try again</button></p>
          : <p className="boot">Loading…</p>}
      </div>
    );
  }

  return (
    <div className="dpr">
      <div className="topline">
        {needsReport && report && <span className="fresh">{report.bills_synced_at ? `Bills updated ${stamp(report.bills_synced_at)}` : "No bills received yet"}{report.cheques_synced_at ? `, cheques ${stamp(report.cheques_synced_at)}` : ""}</span>}
        {view === "pdc" && cheques?.synced_at && <span className="fresh">Cheques updated {stamp(cheques.synced_at)}</span>}
      </div>
      {error && <p className="msg error" role="alert">{error}</p>}
      {needsReport && report && <BizDashboard book={view as "digital" | "paper"} report={report} trends={trends?.[view as "digital" | "paper"] ?? []} today={today} />}
      {needsReport && report && <BizCustomers key={view} book={view as "digital" | "paper"} report={report} today={today} onCreditDays={saveCreditDays} onBillLimit={report.bill_limits ? saveBillLimit : undefined} />}
      {view === "pdc" && cheques && <Cheques data={{ pdcs: cheques.pdcs, today }} company="biz" error={saveError} onSent={setSent} />}
      {view === "sent" && <Sent today={today} company="biz" />}
      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <span>{toast.text}</span>
          {toast.undo && <button type="button" onClick={() => { const f = toast.undo!; setToast(null); f(); }}>Undo</button>}
        </div>
      )}
    </div>
  );
}
