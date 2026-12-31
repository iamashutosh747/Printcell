"use client";

// Search everything on today's page, plus DPR customers. "/" focuses it.
import { useEffect, useRef, useState } from "react";
import { APPS, type AppKey } from "@/lib/apps";
import { short } from "@/lib/portal/format";
import type { DprCustomer } from "@/lib/portal/home";
import { supabaseBrowser } from "@/lib/supabase/client";

export type Entry = { app: AppKey; text: string; label: string; hint: string; go: () => void };

export function Search({ index, dpr, onCustomer }: { index: Entry[]; dpr: boolean; onCustomer: (c: DprCustomer) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const [found, setFound] = useState<{ q: string; list: DprCustomer[] }>({ q: "", list: [] });
  const input = useRef<HTMLInputElement>(null);
  const query = q.trim();
  const askDpr = dpr && query.length >= 2;

  useEffect(() => {
    if (!askDpr) return;
    let live = true;
    const t = setTimeout(async () => {
      const { data, error } = await supabaseBrowser().rpc("portal_dpr_customers", { p_status: null, p_query: query });
      if (live) setFound({ q: query, list: error ? [] : (data as DprCustomer[]) });
    }, 220);
    return () => { live = false; clearTimeout(t); };
  }, [query, askDpr]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "");
      if (e.key === "/" && !typing && !document.querySelector(".portal .panel")) { e.preventDefault(); input.current?.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const words = query.toLowerCase().split(/\s+/);
  const local = query ? index.filter((r) => words.every((w) => r.text.toLowerCase().includes(w))).slice(0, 12) : [];
  const remote: Entry[] = askDpr && found.q === query
    ? found.list.map((c) => ({ app: "dpr", text: c.name, label: c.name, hint: `${c.status} · Rs ${short(c.total_due)}`, go: () => onCustomer(c) })) : [];
  const groups = APPS.map((a) => ({ app: a, list: [...local, ...remote].filter((r) => r.app === a.key) })).filter((g) => g.list.length);
  const results = groups.flatMap((g) => g.list);
  const current = Math.min(sel, results.length - 1);
  const pending = askDpr && found.q !== query;
  const shown = open && !!query;

  const choose = (r: Entry | undefined) => {
    if (!r) return;
    setOpen(false);
    input.current?.blur();
    r.go();
  };
  let i = 0;

  return (
    <div className="search" role="combobox" aria-expanded={shown} aria-haspopup="listbox" aria-owns="search-results" aria-controls="search-results">
      <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4 4" /></svg>
      <input ref={input} type="search" placeholder="Search customers, calls, tasks" autoComplete="off" aria-label="Search customers, calls and tasks"
        aria-autocomplete="list" aria-controls="search-results" aria-activedescendant={shown && current >= 0 ? `opt-${current}` : undefined}
        value={q}
        onChange={(e) => { setQ(e.target.value); setSel(0); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); if (results.length) setSel((current + 1) % results.length); }
          else if (e.key === "ArrowUp") { e.preventDefault(); if (results.length) setSel((current - 1 + results.length) % results.length); }
          else if (e.key === "Enter") { e.preventDefault(); choose(results[current]); }
          else if (e.key === "Escape") { setQ(""); e.currentTarget.blur(); }
        }} />
      <kbd aria-hidden="true">/</kbd>
      {shown && (
        <div className="results" id="search-results" role="listbox" aria-label="Search results" onMouseDown={(e) => e.preventDefault()}>
          {groups.map((g) => (
            <div key={g.app.key}>
              <p>{g.app.key === "dpr" ? "DPR customers" : g.app.name}</p>
              {g.list.map((r) => {
                const n = i++;
                return (
                  <button type="button" key={n} id={`opt-${n}`} className="opt" role="option" aria-selected={n === current} onClick={() => choose(r)}>
                    <i className="dot" style={{ "--i": g.app.ink } as React.CSSProperties} />
                    <span>{r.label}</span><small>{r.hint}</small>
                  </button>
                );
              })}
            </div>
          ))}
          {pending ? <p className="empty">Searching DPR…</p> : !results.length && <p className="empty">Nothing matches “{query}”.</p>}
        </div>
      )}
    </div>
  );
}
