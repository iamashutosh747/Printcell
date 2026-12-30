"use client";

import { useEffect, useState } from "react";
import { MAX_CUSTOMERS_PER_DAY, SCH_CHECKS } from "@/lib/csrc/rules";
import type { Engineer, VisitType } from "@/lib/csrc/types";
import { message, useCsrc } from "./context";

export const IconX = () => (
  <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
    <path d="m5 5 10 10M15 5 5 15" />
  </svg>
);
export const IconCheck = () => (
  <svg className="empty-icon" viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.7 2.7L16 9.8" />
  </svg>
);

/** Loads data when the view opens and again whenever something is saved. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const { version, toast } = useCsrc();
  const [data, setData] = useState<T | null>(null);
  useEffect(() => {
    let live = true;
    load().then((d) => { if (live) setData(d); }, (e) => { if (live) toast(message(e)); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, ...deps]);
  return data;
}

export function Modal({ title, subtitle, onClose, footer, children }: {
  title: string; subtitle?: string; onClose: () => void; footer: React.ReactNode; children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="overlay open">
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <div><h3>{title}</h3>{subtitle && <p>{subtitle}</p>}</div>
          <button type="button" className="x-close" onClick={onClose} aria-label="Close"><IconX /></button>
        </div>
        <div className="modal-body">{children}</div>
        <div className="modal-foot">{footer}</div>
      </div>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="field"><label>{label}</label>{children}</div>;
}

export const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

export function CheckList({ options, value, onChange }: {
  options: { id: string | number; label: string }[]; value: (string | number)[]; onChange: (v: (string | number)[]) => void;
}) {
  return (
    <div className="chk-list">
      {options.map((o) => (
        <div className="chk-item" key={o.id}>
          <label>
            <span style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <input type="checkbox" checked={value.includes(o.id)} onChange={() => onChange(toggle(value, o.id))} />
              {o.label}
            </span>
          </label>
        </div>
      ))}
    </div>
  );
}

/** Engineer chips; the customer's usual engineers come first, with a star. */
export function EngineerChips({ usual, value, onChange, full = [] }: {
  usual: number[]; value: number[]; onChange: (v: number[]) => void; full?: number[];
}) {
  const { engineers } = useCsrc();
  if (!engineers.length) return <div className="hint">Add engineers in Setup</div>;
  const rank = (e: Engineer) => (usual.includes(e.id) ? 0 : 1);
  return (
    <div className="eng-chip-select">
      {[...engineers].sort((a, b) => rank(a) - rank(b)).map((e) => {
        const isFull = full.includes(e.id);
        return (
          <label key={e.id} className={`chip-toggle${value.includes(e.id) && !isFull ? " has-check" : ""}${isFull ? " full" : ""}`}
            title={isFull ? `Already on ${MAX_CUSTOMERS_PER_DAY} customers this day` : ""}>
            <input type="checkbox" disabled={isFull} checked={value.includes(e.id) && !isFull} onChange={() => onChange(toggle(value, e.id))} />
            {usual.includes(e.id) ? "★ " : ""}{e.name}
          </label>
        );
      })}
    </div>
  );
}

export type WorkState = {
  type: VisitType; problems: string[]; checked: string[]; lines: string[];
  comment: string; followUp: string; spares: string; spareNames: string;
};

export const emptyWork = (type: VisitType): WorkState =>
  ({ type, problems: [], checked: [], lines: [""], comment: "", followUp: "No", spares: "No", spareNames: "" });

/** On-call visits get free-text troubleshooting lines; scheduled visits get the service checklist. */
export function WorkDone({ work, set }: { work: WorkState; set: (patch: Partial<WorkState>) => void }) {
  if (work.type === "SCH") {
    return (
      <Field label="Work done">
        <CheckList options={SCH_CHECKS.map((c) => ({ id: c, label: c }))} value={work.checked} onChange={(v) => set({ checked: v as string[] })} />
      </Field>
    );
  }
  return (
    <Field label="Troubleshooting">
      {work.lines.map((line, i) => (
        <div className="ts-row" key={i}>
          <span className="arrow">→</span>
          <input type="text" value={line} placeholder="e.g. Filters cleaned"
            onChange={(e) => set({ lines: work.lines.map((l, j) => (j === i ? e.target.value : l)) })} />
          <button type="button" className="icon-btn" aria-label="Remove line"
            onClick={() => set({ lines: work.lines.length > 1 ? work.lines.filter((_, j) => j !== i) : [""] })}>✕</button>
        </div>
      ))}
      <button type="button" className="btn subtle small" onClick={() => set({ lines: [...work.lines, ""] })}>+ Add line</button>
    </Field>
  );
}

export function FollowUpAndSpares({ work, set }: { work: WorkState; set: (patch: Partial<WorkState>) => void }) {
  return (
    <>
      <Field label="Follow up required?">
        <select value={work.followUp} onChange={(e) => set({ followUp: e.target.value })}><option>No</option><option>Yes</option></select>
      </Field>
      <Field label="Spares changed?">
        <select value={work.spares} onChange={(e) => set({ spares: e.target.value })}><option>No</option><option>Yes</option></select>
        {work.spares === "Yes" && (
          <input placeholder="Names of parts, if changed" style={{ marginTop: 6 }} value={work.spareNames}
            onChange={(e) => set({ spareNames: e.target.value })} />
        )}
      </Field>
    </>
  );
}
