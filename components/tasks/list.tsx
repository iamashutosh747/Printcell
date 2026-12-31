"use client";

import { CO_SHORT, companyMatch, type Task } from "@/lib/tasks/data";
import { describe, diffDays, fmtADShort, fmtBS, nextDue, WD_SHORT, weekday } from "@/lib/tasks/rules";
import { useTasks, type Ui } from "./context";
import { CompanySelect, Icon, PersonSelect, plural } from "./parts";

export const FREQS = ["Daily", "Weekly", "Fortnightly", "Monthly", "Yearly", "Adhoc", "One-time"];
const COLUMNS: [Ui["sort"] | null, string, string?][] = [
  ["name", "Report"], ["maker", "Maker"], [null, "Reporting to", "hide-sm"], ["frequency", "Frequency"], [null, "Schedule", "hide-sm"], ["next", "Next due"],
];

export function AllTasks() {
  const { admin, tasks, today, ui, setUi, personName } = useTasks();
  const set = (patch: Partial<Ui>) => setUi((u) => ({ ...u, ...patch }));
  const retiredN = tasks.filter((t) => !t.active).length;
  const q = ui.q.trim().toLowerCase();
  const rows = tasks
    .filter((t) => (ui.retired || t.active) && (ui.who === "all" || t.maker_ids.includes(ui.who)) && companyMatch(ui.co, t.company) &&
      (ui.freq === "all" || t.frequency === ui.freq) && (!q || `${t.name} ${t.reporting_to}`.toLowerCase().includes(q)))
    .map((t) => ({ t, next: nextDue(t, today), makers: t.maker_ids.map(personName).join(" / ") }));
  const key = (r: (typeof rows)[number]) =>
    ({ name: r.t.name.toLowerCase(), maker: r.makers.toLowerCase(), frequency: String(FREQS.indexOf(r.t.frequency)).padStart(2, "0"), next: r.next ?? "9999" })[ui.sort];
  rows.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0) * ui.dir);

  const when = (n: string) => { const d = diffDays(n, today); return d === 0 ? "Today" : d === 1 ? "Tomorrow" : d < 7 ? WD_SHORT[weekday(n)] : `in ${d} days`; };
  const noNext = (t: Task) => t.rule.type === "adhoc" ? <span className="muted">As needed</span>
    : t.rule.type === "yearly" && (t.rule.month == null || t.rule.day == null) ? <span className="warn">Set a due date</span>
    : <span className="muted">{t.active ? "None ahead" : "Retired"}</span>;
  const open = (id: string) => { location.hash = `#/tasks/${id}`; };

  return (
    <>
      <header className="bar">
        <div>
          <h1>All tasks</h1>
          <p className="lede">{plural(tasks.filter((t) => t.active).length, "recurring task", "recurring tasks")} across both companies.{admin ? " Pick a task to change its name, maker, schedule or recipient." : ""}</p>
        </div>
        {admin && <a className="btn" href="#/tasks/new">Add task</a>}
      </header>
      <div className="toolbar">
        <div className="search">
          <Icon name="search" />
          <input type="search" data-task-search placeholder="Search by report or recipient" aria-label="Search tasks" value={ui.q} onChange={(e) => set({ q: e.target.value })} />
          <kbd aria-hidden="true">/</kbd>
        </div>
        <PersonSelect value={ui.who} onChange={(who) => set({ who })} />
        <CompanySelect value={ui.co} onChange={(co) => set({ co })} />
        <label className="inline">
          <span className="sr-only">Frequency</span>
          <select value={ui.freq} onChange={(e) => set({ freq: e.target.value })}>
            <option value="all">Any frequency</option>
            {FREQS.map((f) => <option key={f}>{f}</option>)}
          </select>
        </label>
        {retiredN > 0 && <label className="check"><input type="checkbox" checked={ui.retired} onChange={(e) => set({ retired: e.target.checked })} /> Show {retiredN} retired</label>}
      </div>
      <div className="sheet table-wrap">
        {rows.length ? (
          <table>
            <thead>
              <tr>
                {COLUMNS.map(([k, label, cls]) => k ? (
                  <th key={label} aria-sort={ui.sort === k ? (ui.dir === 1 ? "ascending" : "descending") : "none"}>
                    <button type="button" className="th-sort" onClick={() => set({ sort: k, dir: ui.sort === k ? (ui.dir === 1 ? -1 : 1) : 1 })}>
                      {label}{ui.sort === k ? (ui.dir === 1 ? " ↑" : " ↓") : ""}
                    </button>
                  </th>
                ) : <th key={label} className={cls}>{label}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ t, next, makers }) => (
                <tr key={t.id} className={admin ? "pick" : undefined} tabIndex={admin ? 0 : undefined} data-retired={t.active ? undefined : ""}
                  onClick={admin ? () => open(t.id) : undefined} onKeyDown={admin ? (e) => { if (e.key === "Enter") open(t.id); } : undefined}>
                  <td><b>{t.name}{t.active ? "" : " (retired)"}</b><span className="tag">{CO_SHORT[t.company]}</span></td>
                  <td>{makers}</td>
                  <td className="hide-sm">{t.reporting_to || "–"}</td>
                  <td>{t.frequency}</td>
                  <td className="hide-sm muted">{describe(t.rule)}</td>
                  <td>{next ? <><b>{fmtBS(next, false)}</b><small>{when(next)} · {fmtADShort(next, false)}</small></> : noNext(t)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="empty"><b>No tasks match.</b> Clear the search or filters to see everything.</p>}
      </div>
    </>
  );
}
