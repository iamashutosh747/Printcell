"use client";

// Today, across every app this person can use, on one screen.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { APPS, type AppKey } from "@/lib/apps";
import { hhmm, num1, plural, short } from "@/lib/portal/format";
import { covGroups, taskState, type DprCustomer, type Home, type StockItem, type StockState, type TaskOcc } from "@/lib/portal/home";
import { fetchReport } from "@/lib/dpr/data";
import { ChequesByMonth, spark, useTrends } from "../trends";
import type { Report } from "@/lib/dpr/rules";
import { supabaseBrowser } from "@/lib/supabase/client";
import { diffDays, fmtADShort, fmtBS, todayNepal, weekday, WEEKDAYS } from "@/lib/tasks/rules";
import { ageBars, Card, HBars, Kpis, salespersonBars, type Kpi } from "../dash";
import { setChipStatus, type ChipText } from "./chip-status";
import { callPanel, chequePanel, costCentrePanel, customerPanel, statusPanel, STATUSES, STOCK_INK, stockPanel, watchPanel, type Open } from "./drilldown";
import { Panel, Toast, usePanel, useToast } from "./panel";
import { Search, type Entry } from "./search";

const LIST_CAP = 8; // rows per list; the rest only count towards "more"
type Cover = { key: string; label: string; months: number; now: boolean; soon: boolean; order: number };
const AD_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MORE_TEXT: Record<string, (n: number) => string> = {
  tasks: (n) => `${plural(n, "more task", "more tasks")} in Tasks`,
  csrc: (n) => `${plural(n, "more call", "more calls")} in CSRC`,
  coverage: (n) => `${plural(n, "more customer", "more customers")} in Coverage`,
  stock: (n) => `${plural(n, "more product", "more products")} in Stock`,
};

const appOf = (k: AppKey) => APPS.find((a) => a.key === k)!;

function Area({ k, title, sum, foot, error, children }: { k: AppKey; title: string; sum: React.ReactNode; foot?: React.ReactNode; error?: string; children: React.ReactNode }) {
  const app = appOf(k);
  return (
    <section className="area" data-app={k} aria-labelledby={`h-${k}`}>
      <div className="area-head">
        <h2 id={`h-${k}`}>{title}</h2><span className="sum">{sum}</span>
        <Link className="link open" href={`/${k}`}>Open {app.name}</Link>
      </div>
      <p className="area-err" role="alert">{error}</p>
      <div className="area-body">{children}</div>
      {foot && <div className="area-foot">{foot}</div>}
    </section>
  );
}
const More = ({ app, base }: { app: AppKey; base: number }) => (base > 0 ? <Link className="more" href={`/${app}`}>{MORE_TEXT[app](base)}</Link> : null);

const occKey = (o: TaskOcc) => `${o.task.id}|${o.due}`;
function taskMeta(o: TaskOcc, isLate: boolean, today: string) {
  if (o.completion?.status === "returned") return `Sent back${o.completion.admin_note ? `: ${o.completion.admin_note}` : ""}`;
  const co = o.task.company ?? "";
  if (isLate) return [co, `was due ${fmtBS(o.due, false)}`].filter(Boolean).join(" · ");
  return [co, o.due > today ? `due by ${fmtBS(o.due, false)}` : ""].filter(Boolean).join(" · ");
}

function TaskPanel({ o, isLate, today, sent, send }: { o: TaskOcc; isLate: boolean; today: string; sent: boolean; send: () => Promise<boolean> }) {
  const [done, setDone] = useState(sent);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <dl className="facts">
        <dt>Due</dt><dd className={isLate ? "bad" : undefined}>{fmtBS(o.due)}{isLate && `, ${plural(diffDays(today, o.due), "day", "days")} late`}</dd>
        {o.task.company && <><dt>Company</dt><dd>{o.task.company}</dd></>}
        <dt>Status</dt><dd>{done ? "Sent for approval" : taskMeta(o, isLate, today).split(" · ").pop() || "To do"}</dd>
      </dl>
      <div className="actions">
        {!done && (
          <button type="button" className="btn" disabled={busy} onClick={async () => { setBusy(true); const ok = await send(); setBusy(false); if (ok) setDone(true); }}>Send for approval</button>
        )}
        <Link className="btn quiet" href="/tasks">Open Tasks</Link>
      </div>
    </>
  );
}

export function Today({ apps }: { apps: AppKey[] }) {
  const [home, setHome] = useState<Home | null>(null);
  const [failed, setFailed] = useState(false);
  const [stock, setStock] = useState<StockState>({ loading: true });
  const [sent, setSent] = useState<Set<string>>(new Set()); // ticked on this screen
  const [saving, setSaving] = useState("");
  const [taskError, setTaskError] = useState("");
  const [report, setReport] = useState<Report | null>(null); // bills and cheques, for the DPR charts
  const [tbo, setTbo] = useState<Cover[] | null>(null);
  const { panel, open, close } = usePanel();
  const { toast, show, hide } = useToast();
  const today = todayNepal();
  const hasStock = apps.includes("stock");

  const load = useCallback(async () => {
    const { data, error } = await supabaseBrowser().rpc("portal_home");
    if (error || !data) { setFailed(true); return; }
    setFailed(false);
    setHome(data as Home);
    setSent(new Set());
  }, []);
  const loadStock = useCallback(async () => {
    setStock((s) => ("items" in s ? s : { loading: true }));
    try {
      const res = await fetch("/stock/api/home", { cache: "no-store" });
      const out = await res.json().catch(() => ({}));
      setStock(res.ok ? out : { error: out.error || `Stock couldn't load (${res.status}).` });
    } catch { setStock({ error: "Can't reach Stock. Check your connection and try again." }); }
  }, []);

  useEffect(() => {
    if (!apps.length) return;
    load();
    if (hasStock) loadStock();
  }, [apps.length, hasStock, load, loadStock]);

  // The charts need more than portal_home() returns. Both reads check the person's own access.
  const hasDpr = !!home?.dpr?.statuses;
  useEffect(() => { if (hasDpr) fetchReport().then(setReport).catch(() => setReport(null)); }, [hasDpr]);
  const trends = useTrends(!!hasDpr);
  const hasTbo = apps.includes("tbo");
  useEffect(() => {
    if (!hasTbo) return;
    (async () => {
      const [{ loadDataset }, { compute, statusOf }] = await Promise.all([import("@/lib/tbo/data"), import("@/lib/tbo/forecast")]);
      const r = compute(await loadDataset(supabaseBrowser()), "blend", 12);
      setTbo(r.items.map((i) => {
        const use = i.F.slice(0, 3).reduce((s, n) => s + n, 0) / 3, st = statusOf(i, r.cfg.Lair);
        return { key: i.key, label: i.label, months: use > 0 ? i.stock / use : Infinity, now: st === "now", soon: st === "soon", order: i.rec.total };
      }));
    })().catch(() => setTbo([]));
  }, [hasTbo]);

  // Submit or withdraw one task occurrence.
  const setTask = useCallback(async (o: TaskOcc, on: boolean, quiet = false): Promise<boolean> => {
    const key = occKey(o);
    setSaving(key); setTaskError("");
    const { data, error } = await supabaseBrowser().rpc(on ? "portal_task_submit" : "portal_task_unsubmit", { p_task: o.task.id, p_due: o.due });
    setSaving("");
    const problem = error
      ? (/assigned to someone|Already approved|can't be submitted/i.test(error.message) ? error.message : "Couldn't save. Check your connection and try again.")
      : !on && data === false ? "It has already been reviewed, so it can't be unticked here. Open Tasks." : "";
    if (problem) { setTaskError(problem); show(problem); return false; }
    setSent((old) => { const next = new Set(old); if (on) next.add(key); else next.delete(key); return next; });
    if (on && !quiet) show("Sent for approval", () => { setTask(o, false, true); });
    return true;
  }, [show]);

  const tasks = useMemo(() => (home?.tasks ? taskState(home.tasks, home.today) : null), [home]);
  const cov = useMemo(() => (home?.coverage ? covGroups(home.coverage.rows ?? []) : null), [home]);
  const calls = useMemo(() => (home?.csrc ? [...(home.csrc.calls ?? [])].sort((a, b) => ((a.from || "99") < (b.from || "99") ? -1 : (a.from || "99") > (b.from || "99") ? 1 : 0)) : null), [home]);
  const stockItems: StockItem[] = useMemo(() => ("items" in stock ? stock.items : []), [stock]);

  const all = tasks ? [...tasks.due, ...tasks.late] : [];
  const ticked = all.filter((o) => sent.has(occKey(o)));
  const openN = all.length - ticked.length;
  const lateN = tasks ? tasks.late.filter((o) => !sent.has(occKey(o))).length : 0;

  // The short line on each app's chip in the rail.
  const redStatus = home?.dpr?.statuses?.filter((s) => ["Black", "Gray", "Blue", "Red"].includes(s.status)).reduce((n, s) => n + s.n, 0) ?? 0;
  useEffect(() => {
    if (!home) return;
    const next: Partial<Record<AppKey, ChipText>> = {};
    if (tasks) next.tasks = openN ? { text: `${openN} open`, late: lateN ? `${lateN} late` : undefined } : { text: "All done" };
    if (calls) { const left = calls.filter((x) => x.status !== "completed").length; next.csrc = { text: calls.length ? `${plural(left, "call", "calls")} left` : "No calls" }; }
    if (home.dpr) {
      const d = home.dpr;
      next.dpr = { text: !d.statuses ? `${plural((d.cheques?.overdue ?? 0) + (d.cheques?.today ?? 0), "cheque", "cheques")} due`
        : redStatus ? `${redStatus} past terms` : plural(d.statuses.reduce((n, s) => n + s.n, 0), "customer", "customers") };
    }
    if (cov) next.coverage = { text: cov.red.length ? `${plural(cov.red.length, "customer", "customers")} over` : "All in line" };
    if ("counts" in stock) {
      const n = (stock.counts["Order now"] || 0) + (stock.counts["Order soon"] || 0);
      next.stock = { text: n ? `${n} to order` : "Nothing to order" };
    }
    setChipStatus(next);
  }, [home, tasks, calls, cov, stock, openN, lateN, redStatus]);

  const keys = apps.filter((k) => k === "stock" || (home && (home as unknown as Record<string, unknown>)[k]));

  const taskPanel = (o: TaskOcc, isLate: boolean) => open({
    key: `task-${occKey(o)}`, title: o.task.name, band: "var(--m)",
    body: <TaskPanel o={o} isLate={isLate} today={home!.today} sent={sent.has(occKey(o))} send={() => setTask(o, true)} />,
  });
  const onCustomer = (c: DprCustomer) => customerPanel(open as Open, c);

  const index: Entry[] = [];
  if (tasks) for (const o of all) {
    const isLate = tasks.late.includes(o);
    index.push({ app: "tasks", text: `${o.task.name} ${o.task.company ?? ""}`, label: o.task.name, hint: isLate ? "Late" : "Today", go: () => taskPanel(o, isLate) });
  }
  for (const x of calls ?? []) index.push({ app: "csrc", text: `${x.customer} ${x.engineers ?? ""} ${x.address ?? ""}`, label: x.customer,
    hint: hhmm(x.from) + (x.engineers ? ` · ${x.engineers}` : ""), go: () => callPanel(open, x) });
  if (cov) for (const g of [...cov.red, ...cov.watch]) index.push({ app: "coverage", text: `${g.name} ${g.rows.map((r) => r.part).join(" ")}`, label: g.name,
    hint: g.red.length ? "Over-supplied" : "To watch", go: () => costCentrePanel(open, g) });
  for (const x of stockItems) index.push({ app: "stock", text: `${x.name} ${x.code} ${x.group ?? ""}`, label: x.name,
    hint: x.months_late > 0 ? "Order now, late" : x.status, go: () => stockPanel(open, x) });

  function tasksArea() {
    const t = home!.tasks!;
    const { late, due, waiting } = tasks!;
    const shownDue = due.slice(0, LIST_CAP), shownLate = late.slice(0, Math.max(0, LIST_CAP - shownDue.length));
    const row = (o: TaskOcc, isLate: boolean) => {
      const key = occKey(o), done = sent.has(key);
      const meta = done ? "Sent for approval" : taskMeta(o, isLate, home!.today);
      return (
        <li className="fit" key={key}>
          <label className={`row tick${done ? " done" : ""}${saving === key ? " saving" : ""}`}>
            <input type="checkbox" checked={done} disabled={saving === key} onChange={(e) => setTask(o, e.target.checked)} />
            <span className="t"><span>{o.task.name}</span><small className={done ? "sent" : undefined}>{meta}</small></span>
            {isLate && <span className="late-mark">{plural(diffDays(home!.today, o.due), "day", "days")} late</span>}
          </label>
        </li>
      );
    };
    return (
      <Area k="tasks" key="tasks" title="Tasks" error={taskError}
        sum={openN ? plural(openN, "to do", "to do") + (lateN ? `, ${lateN} late` : "") : "nothing left today"}
        foot={<><span><b>{waiting.length + ticked.length}</b> waiting for approval</span>{t.is_admin && t.to_review != null && <span><b>{t.to_review}</b> for you to review</span>}</>}>
        {!all.length ? <p className="empty-note">{waiting.length ? "Everything is ticked off. " : "Nothing is due. "}Open Tasks to see the week ahead.</p> : (
          <>
            {shownDue.length > 0 && <div className="fit-group"><p className="group">Today</p><ul className="rows">{shownDue.map((o) => row(o, false))}</ul></div>}
            {shownLate.length > 0 && <div className="fit-group"><p className="group">Late</p><ul className="rows">{shownLate.map((o) => row(o, true))}</ul></div>}
            <More app="tasks" base={all.length - shownDue.length - shownLate.length} />
          </>
        )}
      </Area>
    );
  }

  function csrcArea() {
    const c = home!.csrc!, list = calls!;
    const done = list.filter((x) => x.status === "completed").length;
    const shown = list.slice(0, LIST_CAP);
    return (
      <Area k="csrc" key="csrc" title="Calls today" sum={list.length ? `${plural(list.length, "call", "calls")}, ${done} done` : "none booked"}
        foot={(c.overdue_calls || c.visits_due != null) ? (
          <>
            {!!c.overdue_calls && <span><b>{c.overdue_calls}</b> earlier {c.overdue_calls === 1 ? "call" : "calls"} still open</span>}
            {c.visits_due != null && <span><b>{c.visits_due}</b> due a scheduled visit</span>}
          </>
        ) : null}>
        {shown.length ? (
          <>
            <ul className="rows">
              {shown.map((x) => (
                <li className="fit" key={x.id}>
                  <button type="button" className="row" onClick={() => callPanel(open, x)}>
                    <span className="time">{hhmm(x.from) || "–"}</span>
                    <span className="t"><span>{x.customer}</span><small>{x.type === "SCH" ? "Scheduled" : "On call"} · {x.engineers || "No engineer assigned"}</small></span>
                    {x.status === "completed" && <span className="tag ok">Done</span>}
                  </button>
                </li>
              ))}
            </ul>
            <More app="csrc" base={list.length - shown.length} />
          </>
        ) : <p className="empty-note">{c.role === "manager" ? "No calls are booked for today." : "You have no calls today."}</p>}
      </Area>
    );
  }

  function dprArea() {
    const d = home!.dpr!;
    const asOf = d.report_date ? `report of ${fmtADShort(d.report_date, false)}` : "";
    const ch = d.cheques;
    const foot = ch ? (
      <>
        <button type="button" className={`fig${ch.overdue ? " bad" : ""}`} onClick={() => chequePanel(open, "overdue")}><b>{ch.overdue}</b> {ch.overdue === 1 ? "cheque" : "cheques"} overdue</button>
        <button type="button" className="fig" onClick={() => chequePanel(open, "today")}><b>{ch.today}</b> due today</button>
        <button type="button" className="fig" onClick={() => chequePanel(open, "tomorrow")}><b>{ch.tomorrow}</b> tomorrow</button>
      </>
    ) : null;
    if (!d.statuses) { // PDC-only access: cheques are the whole story
      return <Area k="dpr" key="dpr" title="Cheques" sum={asOf} foot={foot}><p className="empty-note">Pick a figure below to see the cheques.</p></Area>;
    }
    const by = new Map(d.statuses.map((s) => [s.status, s]));
    const total = d.statuses.reduce((s, r) => s + r.n, 0);
    const sum = plural(total, "customer", "customers") + (d.role === "agent" && d.agent ? ` of ${d.agent}` : "") + (asOf ? `, ${asOf}` : "");
    return (
      <Area k="dpr" key="dpr" title="Customer dues" sum={sum} foot={foot}>
        <HBars rows={STATUSES.map(([status, ink, what]) => {
          const n = by.get(status)?.n ?? 0, due = by.get(status)?.due ?? 0;
          return { label: status, value: n, swatch: ink, text: `${n} · Rs ${short(due)}`, onClick: n ? () => statusPanel(open, status) : undefined };
        })} />
      </Area>
    );
  }

  function coverageArea() {
    const c = home!.coverage!, { red, watch } = cov!;
    const cut = c.cutoff ? `issued up to ${fmtADShort(c.cutoff, false)}` : "";
    const shown = red.slice(0, LIST_CAP);
    return (
      <Area k="coverage" key="coverage" title="Over-supplied toner"
        sum={red.length ? `${plural(red.length, "customer", "customers")} sent too much` : "nothing over"}
        foot={<>
          {watch.length > 0 && <button type="button" className="fig" onClick={() => watchPanel(open, watch)}><b>{watch.length}</b> more to watch</button>}
          <span>FY {String(c.fy).replace("-", "/")}{cut ? `, ${cut}` : ""}</span>
        </>}>
        {shown.length ? (
          <>
            <ul className="rows">
              {shown.map((g) => (
                <li className="fit" key={g.name}>
                  <button type="button" className="row" onClick={() => costCentrePanel(open, g)}>
                    <span className="t"><span>{g.name}</span><small>{plural(g.red.length, "part", "parts")} over</small></span>
                    <span className="parts">{[...g.red].sort((a, b) => b.excess - a.excess).slice(0, 2).map((r) => <span className="part" key={r.part}>{r.part} <b>+{num1(r.excess)}</b></span>)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <More app="coverage" base={red.length - shown.length} />
          </>
        ) : <p className="empty-note">Toner issued matches usage{cut ? `, ${cut}` : ""}.</p>}
      </Area>
    );
  }

  function stockArea() {
    const s = stock;
    const props = { k: "stock" as const, title: "Stock to order" };
    if ("loading" in s) return <Area {...props} key="stock" sum="Loading…"><p className="empty-note">Loading the reorder plan…</p></Area>;
    if ("error" in s) return <Area {...props} key="stock" sum=""><p className="empty-note">{s.error} <button type="button" className="link" onClick={loadStock}>Try again</button></p></Area>;
    const now = s.counts["Order now"] || 0, soon = s.counts["Order soon"] || 0;
    if (!s.as_of) return <Area {...props} key="stock" sum="no data yet"><p className="empty-note">Nothing imported yet. Open Stock and import the CSV files.</p></Area>;
    const items = s.items.slice(0, LIST_CAP);
    return (
      <Area {...props} key="stock" sum={now || soon ? `${now} now, ${soon} soon` : "nothing due"}
        foot={<><span><b>{s.counts.Overstock || 0}</b> overstock</span><span>posted to {s.as_of} BS</span></>}>
        {items.length ? (
          <>
            <ul className="rows">
              {items.map((x) => (
                <li className="fit" key={x.code}>
                  <button type="button" className="row" onClick={() => stockPanel(open, x)}>
                    <span className="t"><span>{x.name}</span>
                      <small className="stock-meta">
                        {x.months_late > 0 ? <span className="late-mark">{plural(x.months_late, "month", "months")} late</span>
                          : <span className="st" style={{ "--s": STOCK_INK[x.status] } as React.CSSProperties}>{x.status}</span>}
                        {x.need && <span>need {x.need}</span>}
                      </small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <More app="stock" base={(s.total || 0) - items.length} />
          </>
        ) : <p className="empty-note">Nothing needs ordering this month or next.</p>}
      </Area>
    );
  }

  const make = { tasks: tasksArea, csrc: csrcArea, dpr: dprArea, coverage: coverageArea, stock: stockArea } as const;
  const [, month, day] = today.split("-").map(Number);

  // Headline figures and the "needs attention" list, from whatever this person can see.
  const kpis: Kpi[] = [], attention: { item: string; app: AppKey; figure: string; status: string; tone: "bad" | "warn" }[] = [];
  const d = home?.dpr;
  const overdueRs = report?.pdcs.filter((p) => (p.age ?? 0) > 0).reduce((s, p) => s + Number(p.amount), 0) ?? 0;
  if (d?.statuses) {
    const due = d.statuses.reduce((s, r) => s + Number(r.due), 0), n = d.statuses.reduce((s, r) => s + r.n, 0);
    kpis.push({ label: "Outstanding (DPR)", value: `Rs ${short(due)}`, note: plural(n, "customer", "customers"), href: "/dpr", spark: spark(trends, "total") });
  }
  if (d?.cheques) {
    kpis.push({ label: "Cheques overdue", value: d.cheques.overdue, note: overdueRs ? `Rs ${short(overdueRs)} · ${d.cheques.today} due today` : `${d.cheques.today} due today`, tone: d.cheques.overdue ? "bad" : undefined, href: "/dpr", spark: spark(trends, "overdue", false) });
    if (d.cheques.overdue) attention.push({ item: plural(d.cheques.overdue, "cheque past its date", "cheques past their date"), app: "dpr", figure: String(d.cheques.overdue), status: "Overdue", tone: "bad" });
  }
  if (calls) {
    const left = calls.filter((x) => x.status !== "completed"), none = left.filter((x) => !x.engineers);
    kpis.push({ label: "Service calls today", value: calls.length, note: none.length ? `${none.length} without an engineer` : `${left.length} still open`, tone: none.length ? "warn" : undefined, href: "/csrc" });
    for (const x of none) attention.push({ item: x.customer, app: "csrc", figure: hhmm(x.from) || "Today", status: "No engineer", tone: "warn" });
  }
  if (tasks) {
    kpis.push({ label: "Tasks to do", value: openN, note: lateN ? `${lateN} late` : "none late", tone: lateN ? "bad" : undefined, href: "/tasks" });
    // One line per task: a daily task missed for weeks is one thing to deal with, not thirty.
    const byTask = new Map<string, TaskOcc[]>();
    for (const o of tasks.late.filter((o) => !sent.has(occKey(o)))) byTask.set(o.task.id, [...(byTask.get(o.task.id) ?? []), o]);
    for (const list of byTask.values()) {
      const oldest = diffDays(home!.today, list[list.length - 1].due);
      attention.push({ item: list[0].task.name, app: "tasks", figure: list.length > 1 ? `${list.length} missed` : plural(oldest, "day", "days"), status: "Late", tone: "bad" });
    }
  }
  if ("counts" in stock) {
    const now = stock.counts["Order now"] || 0, soon = stock.counts["Order soon"] || 0;
    kpis.push({ label: "Stock items to order", value: now + soon, note: `${now} to order now`, tone: now ? "warn" : undefined, href: "/stock" });
    for (const x of stockItems.filter((x) => x.status === "Order now").slice(0, 3)) attention.push({ item: x.name, app: "stock", figure: x.need ?? "", status: "Order now", tone: "bad" });
  }
  const tboOrder = tbo?.filter((i) => i.order > 0) ?? [];
  if (tbo) {
    const now = tboOrder.filter((i) => i.now);
    kpis.push({ label: "Digital TBO to order", value: tboOrder.length, note: `${now.length} to order now`, tone: now.length ? "warn" : undefined, href: "/tbo" });
    for (const i of now.slice(0, 3)) attention.push({ item: i.label, app: "tbo", figure: `${num1(i.order)} pieces`, status: "Order now", tone: "bad" });
  }
  if (cov) {
    kpis.push({ label: "Over-supplied toner", value: cov.red.length, note: `${cov.watch.length} more to watch`, tone: cov.red.length ? "warn" : undefined, href: "/coverage" });
    for (const g of cov.red.slice(0, 3)) attention.push({ item: g.name, app: "coverage", figure: `+${num1(g.excess)}`, status: "Over-supplied", tone: "warn" });
  }

  const charts: React.ReactNode[] = [];
  if (report && report.role !== "agent") charts.push(<ChequesByMonth key="cheques" today={report.today} />);
  if (report && report.role !== "pdc") {
    charts.push(<Card key="age" title="Receivables by bill age" href="/dpr"><HBars rows={ageBars(report.bills)} empty="No open bills." /></Card>);
    if (report.role === "full") charts.push(<Card key="who" title="Outstanding by salesperson" href="/dpr"><HBars rows={salespersonBars(report.customers, 6)} /></Card>);
  }
  if (stockItems.length) charts.push(
    <Card key="stock" title="Stock against need" href="/stock">
      <HBars max={100} rows={stockItems.slice(0, 6).map((x) => ({ label: x.name, value: (Math.max(0, x.stock) / Math.max(1, x.stock + x.qty)) * 100, text: `${num1(x.stock)} of ${num1(x.stock + x.qty)}`, color: x.status === "Order now" ? "var(--bad)" : "var(--series-2)" }))} />
    </Card>,
  );
  if (tbo?.length) charts.push(
    <Card key="tbo" title="Digital TBO months of cover" href="/tbo">
      <HBars max={8} rows={[...tbo].filter((i) => Number.isFinite(i.months)).sort((a, b) => a.months - b.months).slice(0, 6)
        .map((i) => ({ label: i.label, value: i.months, text: `${i.months.toFixed(1)} mo`, color: i.now ? "var(--bad)" : i.soon ? "var(--series-2)" : undefined }))} />
    </Card>,
  );
  if (cov?.red.length) charts.push(
    <Card key="cov" title="Toner supplied against usage" href="/coverage">
      <HBars rows={cov.red.slice(0, 6).map((g) => {
        const used = g.red.reduce((s, r) => s + Number(r.expected), 0), extra = g.red.reduce((s, r) => s + Number(r.excess), 0);
        return { label: g.name, value: used, extra, text: `+${num1(extra)} extra`, onClick: () => costCentrePanel(open, g) };
      })} />
      <p className="d-legend"><span><i style={{ background: "var(--series)" }} />Explained by usage</span><span><i style={{ background: "var(--series-2)" }} />Extra supplied</span></p>
    </Card>,
  );

  return (
    <main className="portal home">
      <header className="bar">
        <span className="np" suppressHydrationWarning>{WEEKDAYS[weekday(today)]}, {day} {AD_LONG[month - 1]}</span>
        <Search index={index} dpr={!!home?.dpr?.statuses} onCustomer={onCustomer} />
      </header>
      {!apps.length ? (
        <p className="empty-note">You don’t have any apps yet. Ask an admin to add you.</p>
      ) : !home ? (
        !failed && <p className="boot">Loading…</p>
      ) : (
        <>
          <Kpis items={kpis} />
          <div className="d-cards">
            <Card title="Needs attention" main>
              {attention.length ? (
                <div className="d-attn-wrap">
                  <table className="d-attn">
                    <thead><tr><th>Item</th><th>Section</th><th className="num">Figure</th><th>Status</th></tr></thead>
                    <tbody>
                      {attention.map((a, i) => (
                        <tr key={i}><td><Link href={`/${a.app}`}>{a.item}</Link></td><td>{appOf(a.app).name}</td><td className="num">{a.figure}</td><td><span className={`d-pill ${a.tone}`}>{a.status}</span></td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="empty-note">Nothing needs attention right now.</p>}
            </Card>
            {charts}
          </div>
          <div className="areas">
            {keys.filter((k) => k in make).map((k) => make[k as keyof typeof make]())}
          </div>
        </>
      )}
      {failed && <p className="msg error" role="alert">Couldn’t load today’s work. <button type="button" className="link" onClick={load}>Try again</button></p>}
      <Panel panel={panel} close={close} />
      <Toast toast={toast} hide={hide} />
    </main>
  );
}
