"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type PanelSpec = { title: string; band: string; body: React.ReactNode; key: string };

/** One side panel per page: open it with a spec, close it with Esc, the scrim or the cross. */
export function usePanel() {
  const [panel, setPanel] = useState<PanelSpec | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const open = useCallback((spec: PanelSpec) => {
    if (!document.querySelector(".portal .panel")) opener.current = document.activeElement as HTMLElement;
    setPanel(spec);
  }, []);
  const close = useCallback(() => {
    setPanel(null);
    if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
  }, []);
  return { panel, open, close };
}

export function Panel({ panel, close }: { panel: PanelSpec | null; close: () => void }) {
  const ref = useRef<HTMLElement>(null);
  const key = panel?.key;
  useEffect(() => {
    if (!key) return;
    const el = ref.current!;
    (el.querySelector<HTMLElement>("[autofocus], form input") ?? el.querySelector<HTMLElement>(".icon-btn"))?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); close(); return; }
      if (e.key !== "Tab") return;
      // Keep keyboard focus inside the open panel.
      const f = [...el.querySelectorAll<HTMLElement>("button, a[href], input, select, tr[tabindex]")].filter((x) => !(x as HTMLButtonElement).disabled && x.offsetParent);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [key, close]);
  if (!panel) return null;
  return (
    <>
      <div className="scrim" onClick={close} />
      <aside className="panel" role="dialog" aria-modal="true" aria-labelledby="panel-title" ref={ref}>
        <header className="panel-head" style={{ "--band": panel.band } as React.CSSProperties}>
          <h2 id="panel-title">{panel.title}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={close}>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
          </button>
        </header>
        <div className="panel-body" key={panel.key}>{panel.body}</div>
      </aside>
    </>
  );
}

export type ToastSpec = { text: string; undo?: () => void };
export function useToast() {
  const [toast, setToast] = useState<ToastSpec | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((text: string, undo?: () => void) => {
    clearTimeout(timer.current);
    setToast({ text, undo });
    timer.current = setTimeout(() => setToast(null), undo ? 7000 : 5000);
  }, []);
  return { toast, show, hide: () => setToast(null) };
}
export function Toast({ toast, hide }: { toast: ToastSpec | null; hide: () => void }) {
  if (!toast) return null;
  return (
    <div className="toast" role="status" aria-live="polite">
      <span>{toast.text}</span>
      {toast.undo && <button type="button" onClick={() => { hide(); toast.undo!(); }}>Undo</button>}
    </div>
  );
}
