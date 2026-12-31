"use client";

import { useRef, useState } from "react";
import { api, COMPANIES } from "@/lib/tasks/data";
import {
  AD_MONTHS, addDays, BS_LAST_YEAR, BS_MONTHS, calDate, describe, fmtADShort, fmtBS, frequencyOf, inRange, monthDays,
  occurrences, ordinal, toBS, WD_SHORT, weekday, WEEKDAYS, type Cal, type Rule,
} from "@/lib/tasks/rules";
import { useTasks } from "./context";
import { FREQS } from "./list";

const RULES: [Rule["type"], string][] = [
  ["daily", "Every working day (Sun–Fri)"], ["weekdays", "On certain days of the week"], ["everyOtherWeek", "Every other week"],
  ["monthDay", "Monthly, on a date (e.g. 7th)"], ["nthWeekday", "Monthly, on a weekday (e.g. 1st Sunday)"],
  ["lastWeek", "Monthly, in the last week"], ["yearly", "Once a year"], ["once", "Just once, on a date"], ["adhoc", "As needed, no fixed day"],
];

const firstWeekdayFrom = (d: string, wd: number) => {
  for (let i = 0; i < 7; i++) { const x = addDays(d, i); if (weekday(x) === wd) return x; }
  return d;
};
function ruleFor(type: Rule["type"], prev: Rule, today: string): Rule {
  const cal: Cal = "cal" in prev ? prev.cal : "BS";
  switch (type) {
    case "weekdays": return { type, days: prev.type === "weekdays" ? prev.days : [] };
    case "everyOtherWeek": return { type, day: 5, anchor: firstWeekdayFrom(today, 5) };
    case "monthDay": return { type, cal, day: 7 };
    case "nthWeekday": return { type, cal, n: 1, day: 0 };
    case "lastWeek": return { type, cal };
    case "yearly": return { type, cal, month: calDate(cal, today).m, day: 1 };
    case "once": return { type, date: today };
    default: return { type };
  }
}
const bsHint = (d: string) => (inRange(d) ? <span className="hint"> · {fmtBS(d)} BS</span> : null);
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

export function Editor({ id }: { id: string }) {
  const { tasks, people, today, act } = useTasks();
  const t = id === "new" ? null : tasks.find((x) => x.id === id);
  const [f, setF] = useState(() => ({
    name: t?.name ?? "", company: t?.company ?? "Both", makers: t ? [...t.maker_ids] : [] as string[], reporting_to: t?.reporting_to ?? "",
    rule: t?.rule ?? ({ type: "daily" } as Rule), frequency: t?.frequency ?? "Daily", start: t?.start_date ?? today, notes: t?.notes ?? "",
  }));
  const freqTouched = useRef(!!t);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  if (id !== "new" && !t) return <p className="msg error">That task doesn’t exist any more. <a href="#/tasks">Back to all tasks</a></p>;

  const set = (patch: Partial<typeof f>) => setF((old) => ({ ...old, ...patch }));
  const r = f.rule;
  const setRule = (rule: Rule) => set(freqTouched.current ? { rule } : { rule, frequency: frequencyOf(rule) });
  const choosable = people.filter((p) => p.active || f.makers.includes(p.id));
  const recipients = [...new Set(tasks.map((x) => x.reporting_to).filter(Boolean))].sort();

  const errors: { name?: string; makers?: string; rule?: string } = {};
  if (!f.name.trim()) errors.name = "Give the report a name.";
  if (!f.makers.length) errors.makers = "Pick at least one maker.";
  if (r.type === "weekdays" && !r.days.length) errors.rule = "Pick at least one day.";
  if (r.type === "yearly" && (r.month == null || r.day == null)) errors.rule = "Pick the month and day.";
  if ((r.type === "once" && !inRange(r.date)) || (r.type === "everyOtherWeek" && !inRange(r.anchor)))
    errors.rule = `That date is outside the calendar this app knows (2078 to ${BS_LAST_YEAR} BS).`;
  const shown = tried ? errors : {};

  async function save(active: boolean) {
    setTried(true);
    if (Object.keys(errors).length) {
      requestAnimationFrame(() => form.current?.querySelector("[aria-invalid], .err")?.scrollIntoView({ block: "center" }));
      return;
    }
    setSaving(true);
    const ok = await act(() => api.saveTask({ id: t?.id, name: f.name.trim(), company: f.company, maker_ids: f.makers, reporting_to: f.reporting_to.trim(),
      frequency: f.frequency, rule: f.rule, start_date: f.start, notes: f.notes.trim(), active }),
      t ? (active === t.active ? "Saved." : active ? "Task brought back." : "Task retired.") : "Task added.");
    setSaving(false);
    if (ok) location.hash = "#/tasks";
  }

  function ruleFields() {
    switch (r.type) {
      case "weekdays": return (
        <div className="field">
          <span className="flabel">On these days</span>
          <div className="chips" role="group" aria-label="Days">
            {WD_SHORT.map((w, i) => (
              <button type="button" key={w} className={`chip${i === 6 ? " sat" : ""}`} aria-pressed={r.days.includes(i)}
                onClick={() => setRule({ ...r, days: r.days.includes(i) ? r.days.filter((x) => x !== i) : [...r.days, i].sort() })}>{w}</button>
            ))}
          </div>
        </div>
      );
      case "everyOtherWeek": return (
        <div className="row2">
          <label className="field"><span className="flabel">Day</span>
            <select value={r.day} onChange={(e) => setRule({ ...r, day: +e.target.value, anchor: firstWeekdayFrom(today, +e.target.value) })}>
              {WEEKDAYS.map((w, i) => <option key={w} value={i}>{w}</option>)}
            </select>
          </label>
          <label className="field"><span className="flabel">First due on{bsHint(r.anchor)}</span>
            <input type="date" value={r.anchor} onChange={(e) => e.target.value && setRule({ ...r, anchor: e.target.value, day: weekday(e.target.value) })} />
          </label>
        </div>
      );
      case "monthDay": return (
        <label className="field">
          <span className="flabel">Day of the month{r.cal === "BS" && <span className="hint"> · if the month is shorter, it falls on the last day</span>}</span>
          <select value={r.day} onChange={(e) => setRule({ ...r, day: +e.target.value })}>
            {range(r.cal === "BS" ? 32 : 31).map((d) => <option key={d} value={d}>{ordinal(d)}</option>)}
          </select>
        </label>
      );
      case "nthWeekday": return (
        <div className="row2">
          <label className="field"><span className="flabel">Which one</span>
            <select value={r.n} onChange={(e) => setRule({ ...r, n: +e.target.value })}>
              {[[1, "1st"], [2, "2nd"], [3, "3rd"], [4, "4th"], [-1, "Last"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label className="field"><span className="flabel">Day</span>
            <select value={r.day} onChange={(e) => setRule({ ...r, day: +e.target.value })}>
              {WEEKDAYS.map((w, i) => <option key={w} value={i}>{w}</option>)}
            </select>
          </label>
        </div>
      );
      case "lastWeek": return <p className="hint-line">Shows from 7 days before the month ends and is due on the month’s last day.</p>;
      case "yearly": {
        const names = r.cal === "BS" ? BS_MONTHS : AD_MONTHS;
        const maxD = r.month ? monthDays(r.cal, calDate(r.cal, today).y, r.month) : 32;
        return (
          <div className="row2">
            <label className="field"><span className="flabel">Month</span>
              <select value={r.month ?? ""} onChange={(e) => setRule({ ...r, month: e.target.value ? +e.target.value : null })}>
                <option value="">Pick a month</option>
                {names.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
              </select>
            </label>
            <label className="field"><span className="flabel">Day</span>
              <select value={r.day ?? ""} onChange={(e) => setRule({ ...r, day: e.target.value ? +e.target.value : null })}>
                <option value="">Pick a day</option>
                {range(maxD).map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
          </div>
        );
      }
      case "once": return (
        <label className="field"><span className="flabel">Date{bsHint(r.date)}</span>
          <input type="date" value={r.date} onChange={(e) => e.target.value && setRule({ ...r, date: e.target.value })} />
        </label>
      );
      default: return null;
    }
  }

  function preview() {
    if (r.type === "adhoc") return <p className="muted">No schedule. It shows under “As needed” and the maker marks it done whenever it happens.</p>;
    if (errors.rule) return <p className="muted">Fix the schedule to see dates.</p>;
    const s = f.start > today ? f.start : today;
    const list = occurrences([{ id: "draft", rule: r, start_date: f.start, active: true }], [], s, addDays(s, 420)).slice(0, 6);
    if (!list.length) return <p className="muted">No dates in the next 14 months.</p>;
    return (
      <ol className="dates">
        {list.map((o) => (
          <li key={o.due}>
            <span className="dblock"><b>{toBS(o.due).d}</b><small>{Number(o.due.slice(8))}</small></span>
            <span><b>{fmtBS(o.due)}</b><small>{WEEKDAYS[weekday(o.due)]}, {fmtADShort(o.due)}</small></span>
          </li>
        ))}
      </ol>
    );
  }

  return (
    <>
      <a className="crumb" href="#/tasks">Back to all tasks</a>
      <header className="bar">
        <div>
          <h1>{t ? "Edit task" : "Add a task"}</h1>
          {t && !t.active && <p className="lede">This task is retired. It doesn’t show on anyone’s list.</p>}
        </div>
      </header>
      <form className="editor" noValidate ref={form} onSubmit={(e) => { e.preventDefault(); save(t ? t.active : true); }}>
        <div className="sheet form-card">
          <h2>The report</h2>
          <label className="field"><span className="flabel">Report name</span>
            <input autoFocus={!t} value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. VAT - All Co." aria-invalid={shown.name ? true : undefined} />
            {shown.name && <span className="err">{shown.name}</span>}
          </label>
          <div className="row2">
            <label className="field"><span className="flabel">Company</span>
              <select value={f.company} onChange={(e) => set({ company: e.target.value })}>{COMPANIES.map((c) => <option key={c}>{c}</option>)}</select>
            </label>
            <label className="field"><span className="flabel">Reporting to <span className="hint">· who receives it</span></span>
              <input list="recipients" value={f.reporting_to} onChange={(e) => set({ reporting_to: e.target.value })} placeholder="e.g. BOD, FJT-A, Modi Sir" />
              <datalist id="recipients">{recipients.map((x) => <option key={x} value={x} />)}</datalist>
            </label>
          </div>
          <div className="field">
            <span className="flabel">Maker <span className="hint">· if you pick two, either one can mark it done</span></span>
            <div className="chips" role="group" aria-label="Makers">
              {choosable.map((p) => (
                <button type="button" key={p.id} className="chip" aria-pressed={f.makers.includes(p.id)}
                  onClick={() => set({ makers: f.makers.includes(p.id) ? f.makers.filter((x) => x !== p.id) : [...f.makers, p.id] })}>{p.full_name}</button>
              ))}
            </div>
            {shown.makers && <span className="err">{shown.makers}</span>}
          </div>
          <h2>When it’s due</h2>
          <div className="row2">
            <label className="field"><span className="flabel">Repeats</span>
              <select value={r.type} onChange={(e) => setRule(ruleFor(e.target.value as Rule["type"], r, today))}>
                {RULES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            {"cal" in r ? (
              <div className="field"><span className="flabel">Calendar</span>
                <div className="seg" role="group" aria-label="Calendar">
                  {(["BS", "AD"] as const).map((c) => (
                    <button type="button" key={c} aria-pressed={r.cal === c} onClick={() => setRule({ ...r, cal: c })}>{c === "BS" ? "BS (Nepali)" : "AD (English)"}</button>
                  ))}
                </div>
              </div>
            ) : <div />}
          </div>
          {ruleFields()}
          {r.type !== "daily" && r.type !== "adhoc" && <p className="hint-line">If a due date falls on a Saturday, it moves to the Sunday after.</p>}
          {shown.rule && <p className="err">{shown.rule}</p>}
          <div className="row2">
            <label className="field"><span className="flabel">Frequency label <span className="hint">· shown in lists; filled in for you</span></span>
              <select value={f.frequency} onChange={(e) => { freqTouched.current = true; set({ frequency: e.target.value }); }}>
                {FREQS.map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
            <label className="field"><span className="flabel">Starts from{bsHint(f.start)}</span>
              <input type="date" value={f.start} onChange={(e) => e.target.value && set({ start: e.target.value })} />
            </label>
          </div>
          <label className="field"><span className="flabel">Notes <span className="hint">· where to send it, format, anything the maker should know</span></span>
            <textarea rows={3} value={f.notes} onChange={(e) => set({ notes: e.target.value })} />
          </label>
          <div className="form-actions">
            {t && <button type="button" className={`btn ${t.active ? "danger-quiet" : "quiet"} left`} disabled={saving} onClick={() => save(!t.active)}>{t.active ? "Retire this task" : "Bring task back"}</button>}
            <a className="btn quiet" href="#/tasks">Cancel</a>
            <button className="btn" disabled={saving}>{saving ? "Saving…" : t ? "Save changes" : "Add task"}</button>
          </div>
        </div>
        <aside className="sheet preview" aria-live="polite">
          <h2>Next due dates</h2>
          <p className="rule">{describe(r)}</p>
          {preview()}
        </aside>
      </form>
    </>
  );
}
