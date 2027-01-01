"use client";

import { api } from "@/lib/tasks/data";
import { addDays, occurrences, state } from "@/lib/tasks/rules";
import { useLoad, useTasks } from "./context";
import { TaskTrends } from "./dash";
import { ExportPanel } from "./export";
import { Group, OccList, PersonSelect, plural } from "./parts";

export function Today() {
  const { me, tasks, today, canExport, ui, setUi, personName, completions, openPanel } = useTasks();
  const from = addDays(today, -45), to = addDays(today, 7);
  const { data: comps, failed } = useLoad(`${from}|${to}`, () => completions(from, to));
  if (failed) return <p className="msg error">Couldn’t load tasks. Check your connection and try again.</p>;
  if (!comps) return <p className="loading">Loading today’s tasks…</p>;

  const who = ui.todayFor;
  const ts = tasks.filter((t) => who === "all" || t.maker_ids.includes(who));
  const occ = occurrences(ts, comps, from, to);
  const late: typeof occ = [], due: typeof occ = [], waiting: typeof occ = [], done: typeof occ = [], soon: typeof occ = [];
  for (const o of occ) {
    const s = state(o, today);
    if (o.due < today) { if (s === "overdue" || s === "returned") late.push(o); else if (s === "submitted") waiting.push(o); }
    else if (o.from <= today) { if (s === "approved") done.push(o); else if (s === "submitted") waiting.push(o); else due.push(o); }
    else if (o.due <= addDays(today, 3) && s !== "approved") soon.push(o);
  }
  late.sort((a, b) => a.due.localeCompare(b.due));
  const byKey = new Map(comps.map((c) => [`${c.task_id}|${c.due_date}`, c]));
  const adhoc = ts.filter((t) => t.active && t.rule.type === "adhoc")
    .map((t) => ({ task: t, due: today, from: today, completion: byKey.get(`${t.id}|${today}`) ?? null }));
  const open = late.length + due.length;
  const title = who === me.id ? "Your tasks today" : who === "all" ? "Everyone’s tasks today" : `${personName(who)}’s tasks today`;

  const swatch = (id: string, n: number, label: string, ink: string, hatched?: boolean) => (
    <button type="button" className={`sw${n ? "" : " zero"}`} onClick={() => {
      const g = document.getElementById(`g-${id}`);
      if (!g) return;
      g.scrollIntoView({ behavior: "smooth", block: "start" });
      g.classList.add("flash");
      setTimeout(() => g.classList.remove("flash"), 1200);
    }}>
      <i className={hatched ? "hatched" : undefined} style={{ backgroundColor: ink }} />
      <span><b>{n}</b><small>{label}</small></span>
    </button>
  );

  return (
    <>
      <header className="bar">
        <div>
          <h1>{title}</h1>
          <p className="lede">{open ? `${plural(open, "task", "tasks")} to finish${late.length ? `, ${late.length} of them late` : ""}.` : "Nothing left to do today."}</p>
        </div>
        <div className="bar-tools">
          <PersonSelect value={who} onChange={(todayFor) => setUi((u) => ({ ...u, todayFor }))} />
          {canExport && <button type="button" className="btn quiet" onClick={() => openPanel("Export overdue and the next day’s tasks", () => <ExportPanel comps={comps} />)}>Export PDF</button>}
        </div>
      </header>
      <div className="deck">
        {swatch("late", late.length, "Late", "var(--bad)", true)}
        {swatch("due", due.length, "Due today", "var(--m)")}
        {swatch("waiting", waiting.length, "Waiting for approval", "var(--amber)")}
        {swatch("soon", soon.length, "Coming up in 3 days", "var(--g)")}
        {swatch("done", done.length, "Approved today", "var(--ok)")}
      </div>
      <TaskTrends tasks={ts} who={who} />
      <Group key={`late-${who}`} id="late" title="Late" items={late} tone="late" showDue />
      <Group key={`due-${who}`} id="due" title="Due today" items={due} empty={late.length ? "Nothing else is due today." : "All clear. Nothing is due today."} />
      <Group key={`waiting-${who}`} id="waiting" title="Waiting for approval" items={waiting} showDue />
      <Group key={`soon-${who}`} id="soon" title="Coming up in the next 3 days" items={soon} showDue />
      <Group key={`done-${who}`} id="done" title="Approved today" items={done} />
      <Group key={`adhoc-${who}`} id="adhoc" title="As needed" items={adhoc} />
    </>
  );
}

// ---------- Review ----------
export function Review() {
  const { tasks, today, act, completions } = useTasks();
  const { data, failed } = useLoad(`review|${today}`, () => Promise.all([api.submitted(), completions(addDays(today, -14), addDays(today, 31))]));
  if (failed) return <p className="msg error">Couldn’t load. Check your connection and try again.</p>;
  if (!data) return <p className="loading">Loading…</p>;
  const [waiting, recent] = data;
  const toOcc = (c: (typeof waiting)[number]) => {
    const t = tasks.find((x) => x.id === c.task_id);
    return t ? [{ task: t, due: c.due_date, from: c.due_date, completion: c }] : [];
  };
  const w = waiting.flatMap(toOcc).sort((a, b) => a.due.localeCompare(b.due));
  const r = recent.filter((c) => c.status !== "submitted" && c.reviewed_at)
    .sort((a, b) => (b.reviewed_at ?? "").localeCompare(a.reviewed_at ?? "")).slice(0, 25).flatMap(toOcc);
  const approveAll = () => {
    const ids = w.map((o) => o.completion.id);
    act(async () => { for (const id of ids) await api.review(id, "approved", ""); }, `Approved ${plural(ids.length, "task", "tasks")}.`,
      () => act(async () => { for (const id of ids) await api.reopen(id); }, "Back to waiting for approval."));
  };
  return (
    <>
      <header className="bar">
        <div>
          <h1>Review</h1>
          <p className="lede">{w.length ? `${plural(w.length, "task", "tasks")} marked done and waiting for you.` : "Nothing waiting. Every finished task has been reviewed."}</p>
        </div>
        {w.length > 1 && <button type="button" className="btn approve" onClick={approveAll}>Approve all {w.length}</button>}
      </header>
      {w.length ? <section className="group"><div className="sheet"><OccList items={w} showDue /></div></section>
        : <section className="group"><div className="sheet"><p className="empty"><b>You’re caught up.</b> When someone marks a task done it lands here.</p></div></section>}
      <Group id="recent" title="Recently reviewed" items={r} showDue />
    </>
  );
}
