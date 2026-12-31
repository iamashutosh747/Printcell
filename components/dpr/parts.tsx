"use client";

import { useEffect, useRef } from "react";
import { COMPANY, money, NO_AGENT, type CompanyFilter } from "@/lib/dpr/rules";

export const Money = ({ n }: { n: number | string | null }) => <td className={`num${Number(n) < 0 ? " neg" : ""}`}>{money(n)}</td>;

/** "/" jumps to the search box of the view on screen. */
export function Search({ value, onChange, placeholder, label, onKeyDown }: {
  value: string; onChange: (v: string) => void; placeholder: string; label: string; onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "/" || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "")) return;
      e.preventDefault();
      ref.current?.focus();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  return (
    <div className="search">
      <input ref={ref} type="search" value={value} placeholder={placeholder} aria-label={label} autoComplete="off"
        onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown} />
      <kbd aria-hidden="true">/</kbd>
    </div>
  );
}

export function AgentSelect({ value, onChange, names, hasNone }: { value: string; onChange: (v: string) => void; names: string[]; hasNone: boolean }) {
  return (
    <select aria-label="Agent" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">All agents</option>
      {names.map((n) => <option key={n} value={n}>{n}</option>)}
      {hasNone && <option value={NO_AGENT}>No agent</option>}
    </select>
  );
}
export function CompanySelect({ value, onChange }: { value: CompanyFilter; onChange: (v: CompanyFilter) => void }) {
  return (
    <select aria-label="Company" value={value} onChange={(e) => onChange(e.target.value as CompanyFilter)}>
      <option value="all">Both companies</option>
      <option value="pc">{COMPANY.pc}</option>
      <option value="biz">{COMPANY.biz}</option>
    </select>
  );
}
export const agentText = (agent: string) => (agent === NO_AGENT ? "No agent" : agent || "All agents");
