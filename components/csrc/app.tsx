"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { adToBs, bsLabelShort, parseIsoDate } from "@/lib/csrc/bs-calendar";
import { completeService, fetchCustomers, fetchEngineers } from "@/lib/csrc/data";
import { cacheGet, cacheSet, outboxFor, syncOutbox } from "@/lib/csrc/offline";
import { connect } from "@/lib/csrc/session";
import type { Customer, CsrcMe, Engineer } from "@/lib/csrc/types";
import { Assign } from "./assign";
import { CsrcContext, message, type Csrc } from "./context";
import { Dashboard } from "./dashboard";
import { MyHistory, MyVisits } from "./engineer";
import { LogSheet } from "./log";
import { Setup } from "./setup";
import { keepForOffline } from "./service-worker";

const VIEWS = {
  manager: [["assign", "Assign visits", Assign], ["log", "Log sheet", LogSheet], ["dashboard", "Dashboard", Dashboard], ["setup", "Customers and engineers", Setup]],
  engineer: [["visits", "My visits", MyVisits], ["history", "My history", MyHistory]],
} as const;

const subscribeOnline = (notify: () => void) => {
  addEventListener("online", notify);
  addEventListener("offline", notify);
  return () => { removeEventListener("online", notify); removeEventListener("offline", notify); };
};

export function CsrcApp({ portalUserId }: { portalUserId: string }) {
  const [me, setMe] = useState<CsrcMe | null>(null);
  const [problem, setProblem] = useState("");
  const [refs, setRefs] = useState<{ customers: Customer[]; engineers: Engineer[] } | null>(null);
  const [view, setView] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [dateMode, setDateMode] = useState<"AD" | "BS">("AD");
  const [pending, setPending] = useState(0);
  const [toastState, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

  const toast = useCallback((text: string, undo?: () => void) => {
    clearTimeout(timer.current);
    setToast({ text, undo });
    timer.current = setTimeout(() => setToast(null), undo ? 7000 : 4000);
  }, []);

  useEffect(() => {
    connect(portalUserId).then(setMe, (e) => setProblem(message(e)));
    keepForOffline();
  }, [portalUserId]);

  const reload = useCallback(async () => {
    if (!me) return;
    const saved = async () => ({
      customers: (await cacheGet<Customer[]>(portalUserId, "customers")) ?? [],
      engineers: (await cacheGet<Engineer[]>(portalUserId, "engineers")) ?? [],
    });
    const manager = me.role === "manager";
    if (!manager) {
      const copy = await saved();
      if (copy.customers.length) setRefs((old) => old ?? copy);
    }
    try {
      const [customers, engineers] = await Promise.all([fetchCustomers(), fetchEngineers(manager)]);
      if (!manager) {
        await cacheSet(portalUserId, "customers", customers);
        await cacheSet(portalUserId, "engineers", engineers);
      }
      setRefs({ customers, engineers });
    } catch (e) {
      if (me.role === "manager") toast(message(e));
      setRefs(await saved());
    }
  }, [me, portalUserId, toast]);

  useEffect(() => { reload(); }, [reload, version, view]);

  const refreshPending = useCallback(async () => {
    try { setPending((await outboxFor(portalUserId)).length); } catch { /* storage unavailable */ }
  }, [portalUserId]);

  // Send anything saved while offline: on load, and whenever the connection returns.
  useEffect(() => {
    if (!me) return;
    let live = true;
    (async () => {
      await refreshPending();
      if (!online) return;
      const sent = await syncOutbox(portalUserId, (p) => completeService(p.serviceId, p));
      if (sent && live) { await refreshPending(); setVersion((v) => v + 1); }
    })().catch(() => {});
    return () => { live = false; };
  }, [me, online, view, portalUserId, refreshPending]);

  if (problem) return <div className="csrc"><div className="card"><div className="empty">{problem}</div></div></div>;
  if (!me || !refs) return <div className="csrc"><div className="empty">Loading CSRC…</div></div>;

  const views = VIEWS[me.role];
  const [current, , View] = views.find(([id]) => id === view) ?? views[0];
  const value: Csrc = {
    me, owner: portalUserId, ...refs, reload, version, online, toast, refreshPending,
    changed: () => setVersion((v) => v + 1),
    humanDate: (iso) => {
      if (!iso) return "—";
      if (dateMode === "BS") return bsLabelShort(adToBs(iso));
      return parseIsoDate(iso)!.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    },
  };

  return (
    <CsrcContext.Provider value={value}>
      <div className="csrc">
        <div className="csrc-bar">
          <nav className="tabs" aria-label="CSRC views">
            {views.map(([id, label]) => (
              <button type="button" key={id} aria-current={id === current ? "page" : undefined}
                onClick={() => { setView(id); window.scrollTo(0, 0); }}>{label}</button>
            ))}
          </nav>
          {(!online || pending > 0) && (
            <div className={`conn-badge ${online ? "syncing" : "offline"}`} role="status">
              {online ? `${pending} waiting to send` : pending ? `Offline · ${pending} pending` : "Offline"}
            </div>
          )}
          <div className="cal-toggle" role="group" aria-label="Show dates in">
            {(["AD", "BS"] as const).map((m) => (
              <button type="button" key={m} className={dateMode === m ? "active" : ""} aria-pressed={dateMode === m} onClick={() => setDateMode(m)}>{m}</button>
            ))}
          </div>
        </div>
        <main>
          <View />
        </main>
        {toastState && (
          <div className="toast show" role="status" aria-live="polite">
            <span>{toastState.text}</span>
            {toastState.undo && <button type="button" onClick={() => { const undo = toastState.undo!; setToast(null); undo(); }}>Undo</button>}
          </div>
        )}
      </div>
    </CsrcContext.Provider>
  );
}
