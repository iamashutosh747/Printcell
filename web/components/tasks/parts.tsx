"use client";

import { useState } from "react";
import { api, CO_SHORT, COMPANIES, type Occ } from "@/lib/tasks/data";
import { describe, diffDays, fmtADShort, fmtBS, state, type State } from "@/lib/tasks/rules";
import { useTasks } from "./context";

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const DateLine = ({ d }: { d: string }) => <>{fmtBS(d, false)} <span className="aside">· {fmtADShort(d, false)}</span></>;

const ago = (t: string | null) => {
  if (!t) return "";
  const m = Math.round((Date.now() - new Date(t).getTime()) / 6e4);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : `on ${new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
};

const PATHS = {
  check: <path d="m5 10.5 3.2 3.2L15 6.8" />,
  back: <path d="M8 5 3.5 9.5 8 14M4 9.5h7.5a5 5 0 0 1 0 10" />,
  edit: <path d="M12.5 4.5 15.5 7.5 7 16H4v-3z" />,
  search: <><circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4 4" /></>,
  prev: <path d="M12.5 4.5 7 10l5.5 5.5" />,
  next: <path d="M7.5 4.5 13 10l-5.5 5.5" />,
  close: <path d="m5 5 10 10M15 5 5 15" />,
};
export const Icon = ({ name }: { name: keyof typeof PATHS }) => <svg viewBox="0 0 20 20" aria-hidden="true">{PATHS[name]}</svg>;

const STATE_LABEL: Record<State, string> = { pending: "Not done", overdue: "Late", submitted: "Waiting for approval", approved: "Approved", returned: "Sent back" };
const INK: Record<State, string> = { pending: "var(--ink-3)", overdue: "var(--bad)", submitted: "var(--warn)", approved: "var(--ok)", returned: "var(--bad)" };

export function Mark({ s, size = 18 }: { s: State; size?: number }) {
  const col = INK[s];
  return (
    <svg className="mark" width={size} height={size} style={{ width: size, height: size }} viewBox="0 0 18 18" role="img" aria-label={STATE_LABEL[s]}>
      {s === "approved" ? (
        <><circle cx="9" cy="9" r="8" fill={col} /><path d="M5.6 9.2 8 11.5l4.4-4.8" fill="none" stroke="#0d1117" strokeWidth="1.8" /></>
      ) : (
        <>
          <circle cx="9" cy="9" r="7" fill="none" stroke={col} strokeWidth={s === "pending" ? 1.4 : 1.8} />
          {s === "submitted" && <path d="M9 2 A7 7 0 0 1 9 16 Z" fill={col} />}
          {s === "overdue" && <path d="M9 5.2v4.3l2.6 1.6" fill="none" stroke={col} strokeWidth="1.6" />}
          {s === "returned" && <path d="M4.2 13.8 13.8 4.2" stroke={col} strokeWidth="1.8" />}
        </>
      )}
    </svg>
  );
}

export const Legend = () => (
  <div className="legend" aria-label="Legend">
    {(["pending", "overdue", "submitted", "approved", "returned"] as State[]).map((s) => (
      <span key={s}><Mark s={s} size={14} /> {s === "submitted" ? "Waiting" : STATE_LABEL[s]}</span>
    ))}
  </div>
);

export function PersonSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { me, people } = useTasks();
  return (
    <label className="inline">
      <span className="sr-only">Show tasks for</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value={me.id}>My tasks</option>
        <option value="all">Everyone</option>
        <optgroup label="Person">
          {people.filter((p) => p.active && p.id !== me.id).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
        </optgroup>
      </select>
    </label>
  );
}

export function CompanySelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="inline">
      <span className="sr-only">Company</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="all">All companies</option>
        {COMPANIES.slice(1).map((c) => <option key={c}>{c}</option>)}
      </select>
    </label>
  );
}

// A note box opens under the task: optional for "done", required for "send back".
function Compose({ kind, close, send }: { kind: "done" | "return"; close: () => void; send: (note: string) => Promise<unknown> }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const label = kind === "done" ? "Note for the admin (optional)" : "What needs fixing";
  return (
    <form className="compose" onSubmit={async (e) => {
      e.preventDefault();
      if (kind === "return" && !note.trim()) { setMissing(true); return; }
      setBusy(true);
      await send(note.trim());
      setBusy(false);
      close();
    }}>
      <textarea autoFocus rows={2} aria-label={label} aria-invalid={missing || undefined} value={note}
        placeholder={kind === "done" ? "Note for the admin (optional), e.g. “sent on email at 4pm”" : "What needs fixing? The maker sees this note."}
        onChange={(e) => setNote(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") close();
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form!.requestSubmit();
        }} />
      <div className="compose-actions">
        <button type="button" className="btn quiet" onClick={close}>Cancel</button>
        <button className="btn primary" disabled={busy}>{kind === "done" ? "Submit as done" : "Send back"}</button>
      </div>
    </form>
  );
}

/** One occurrence of a task on a date, with its actions. */
export function OccRow({ o, showDue, hidden }: { o: Occ; showDue?: boolean; hidden?: boolean }) {
  const { me, admin, today, personName, act } = useTasks();
  const [compose, setCompose] = useState<"done" | "return" | null>(null);
  const [busy, setBusy] = useState(false);
  const s = state(o, today), c = o.completion, t = o.task;
  const canDo = (t.maker_ids.includes(me.id) || admin) && (s === "pending" || s === "overdue" || s === "returned");
  const late = s === "overdue" || s === "returned" ? diffDays(today, o.due) : 0;
  const makers = t.maker_ids.map(personName).join(" / ");
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); await fn(); setBusy(false); };

  return (
    <li className={`occ${s === "approved" ? " is-done" : ""}${late ? " is-late" : ""}`} hidden={hidden}>
      <Mark s={s} />
      <div className="occ-main">
        <div className="title">{t.name}</div>
        <div className="meta">
          <span>{makers}</span><span>to {t.reporting_to || "–"}</span>
          {showDue ? <span className="due">Due <DateLine d={o.due} /></span>
            : o.from !== o.due && <span className="due">Due by <DateLine d={o.due} /></span>}
          <span>{describe(t.rule)}</span><span className="tag">{CO_SHORT[t.company]}</span>
        </div>
        {c?.submitted_by && (
          <div className="notes">
            <span><b>{personName(c.submitted_by)}</b> marked done {ago(c.submitted_at)}{c.maker_note ? `: “${c.maker_note}”` : ""}</span>
            {c.reviewed_by && (c.status === "returned" || c.admin_note) && (
              <span className={`admin ${c.status}`}><b>{personName(c.reviewed_by)}</b> {c.status === "returned" ? "sent it back" : "approved"}{c.admin_note ? `: “${c.admin_note}”` : ""}</span>
            )}
          </div>
        )}
      </div>
      <div className="actions">
        <span className={`state ${s}`}>{s === "overdue" ? `${plural(late, "day", "days")} late` : STATE_LABEL[s]}</span>
        {admin && <a className="btn sm quiet icon-only" href={`#/tasks/${t.id}`} aria-label={`Edit ${t.name}`} title="Edit this task"><Icon name="edit" /></a>}
        {canDo && (
          <button type="button" className="btn sm primary" title={o.from > today ? "Not due yet, but you can finish it early" : undefined} onClick={() => setCompose("done")}>
            <Icon name="check" />{s === "returned" ? "Mark done again" : "Mark done"}
          </button>
        )}
        {s === "submitted" && c && c.submitted_by === me.id && !admin && (
          <button type="button" className="btn sm quiet" disabled={busy} onClick={() => run(() => act(() => api.unsubmit(c.id), "Taken back. It's not done any more."))}>Undo</button>
        )}
        {admin && s === "submitted" && c && (
          <>
            <button type="button" className="btn sm quiet" onClick={() => setCompose("return")}><Icon name="back" />Send back</button>
            <button type="button" className="btn sm approve" disabled={busy}
              onClick={() => run(() => act(() => api.review(c.id, "approved", ""), `Approved: ${t.name}`, () => act(() => api.reopen(c.id), "Back to waiting for approval.")))}>
              <Icon name="check" />Approve
            </button>
          </>
        )}
      </div>
      {compose && (
        <Compose kind={compose} close={() => setCompose(null)} send={async (note) => {
          if (compose === "done") {
            let row = "";
            await act(async () => { row = (await api.submit(t.id, o.due, note)).id; }, `Sent for approval: ${t.name}`,
              () => act(() => api.unsubmit(row), "Taken back. It's not done any more."));
          } else {
            await act(() => api.review(c!.id, "returned", note), `Sent back to ${makers}`, () => act(() => api.reopen(c!.id), "Back to waiting for approval."));
          }
        }} />
      )}
    </li>
  );
}

const occKey = (o: Occ) => `${o.task.id}|${o.due}`;
export const OccList = ({ items, showDue, limit = Infinity }: { items: Occ[]; showDue?: boolean; limit?: number }) => (
  <ul className="occ-list">{items.map((o, i) => <OccRow key={occKey(o)} o={o} showDue={showDue} hidden={i >= limit} />)}</ul>
);

export function Group({ id, title, items, tone, showDue, empty }: { id: string; title: string; items: Occ[]; tone?: string; showDue?: boolean; empty?: string }) {
  const [all, setAll] = useState(false);
  if (!items.length && !empty) return null;
  return (
    <section className={`group${tone ? ` ${tone}` : ""}`} id={`g-${id}`}>
      <div className="group-head"><h2>{title}</h2>{items.length > 0 && <span className="n">{items.length}</span>}</div>
      <div className="sheet">
        {items.length ? <OccList items={items} showDue={showDue} limit={all ? Infinity : 8} /> : <p className="empty">{empty}</p>}
        {items.length > 8 && <button type="button" className="show-more" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${items.length}`}</button>}
      </div>
    </section>
  );
}
