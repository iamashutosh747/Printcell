"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api, type Completion, type Person, type Task } from "@/lib/tasks/data";
import { BS_MONTHS, calDate, fmtADShort, NP_MONTHS, npDigits, toBS, todayNepal, weekday, WEEKDAYS, type Cal } from "@/lib/tasks/rules";
import { connect } from "@/lib/tasks/session";
import { Calendar } from "./calendar";
import { TasksContext, type TasksState, type Ui } from "./context";
import { Editor } from "./editor";
import { AllTasks } from "./list";
import { People } from "./people";
import { Icon } from "./parts";
import { Review, Today } from "./today";

const subscribeHash = (notify: () => void) => {
  addEventListener("hashchange", notify);
  return () => removeEventListener("hashchange", notify);
};
type Data = { people: Person[]; tasks: Task[]; waiting: number };
type Panel = { title: string; body: (close: () => void) => React.ReactNode };

async function loadData(admin: boolean): Promise<Data> {
  const [people, tasks, waiting] = await Promise.all([api.people(), api.tasks(), admin ? api.submitted().then((w) => w.length).catch(() => 0) : 0]);
  return { people, tasks, waiting };
}

export function TasksApp({ portalUserId }: { portalUserId: string }) {
  const [me, setMe] = useState<Person | null>(null);
  const [data, setData] = useState<Data | null>(null);
  const [ui, setUi] = useState<Ui | null>(null);
  const [problem, setProblem] = useState("");
  const [today, setToday] = useState(todayNepal);
  const [version, setVersion] = useState(0);
  const [toastState, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const cache = useRef(new Map<string, Promise<Completion[]>>());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const opener = useRef<HTMLElement | null>(null);
  const hash = useSyncExternalStore(subscribeHash, () => location.hash, () => "");
  const [route = "today", id] = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const admin = me?.role === "admin";

  const toast = useCallback((text: string, undo?: () => void) => {
    clearTimeout(timer.current);
    setToast({ text, undo });
    timer.current = setTimeout(() => setToast(null), undo ? 7000 : 4500);
  }, []);

  useEffect(() => {
    let live = true;
    (async () => {
      const profile = await connect(portalUserId);
      const loaded = await loadData(profile.role === "admin");
      if (!live) return;
      const everyone = profile.role === "admin" ? "all" : profile.id;
      const cal: Cal = localStorage.getItem("tasks-cal") === "AD" ? "AD" : "BS";
      const now = todayNepal(), c = calDate(cal, now);
      setUi({ todayFor: everyone, cal, calYM: { y: c.y, m: c.m }, calSel: now, calFor: everyone, calCo: "all",
        q: "", who: everyone, co: "all", freq: "all", retired: false, sort: "next", dir: 1 });
      setData(loaded);
      setMe(profile);
    })().catch((e) => { if (live) setProblem(e instanceof Error ? e.message : "Couldn’t load your tasks. Try again in a minute."); });
    return () => { live = false; };
  }, [portalUserId]);

  // The date rolls over at midnight in Kathmandu.
  useEffect(() => {
    const t = setInterval(() => setToday((old) => { const now = todayNepal(); if (now !== old) cache.current.clear(); return now; }), 60000);
    return () => clearInterval(t);
  }, []);

  const closePanel = useCallback(() => {
    setPanel(null);
    if (opener.current?.isConnected) opener.current.focus({ preventScroll: true });
  }, []);

  // A new view starts at the top, with no panel left open.
  useEffect(() => {
    const onChange = () => { setPanel(null); window.scrollTo(0, 0); };
    addEventListener("hashchange", onChange);
    return () => removeEventListener("hashchange", onChange);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "");
      if (e.key === "Escape" && panel) { e.preventDefault(); closePanel(); return; }
      const search = document.querySelector<HTMLInputElement>("[data-task-search]");
      if (e.key === "/" && !typing && search) { e.preventDefault(); search.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [panel, closePanel]);

  if (problem) return <div className="tasks"><div className="sheet"><p className="empty">{problem}</p></div></div>;
  if (!me || !data || !ui) return <div className="tasks"><p className="loading">Loading Tasks…</p></div>;

  const value: TasksState = {
    me, admin, canExport: admin || me.can_export, people: data.people, tasks: data.tasks, today, version, ui,
    setUi: (next) => setUi((old) => (typeof next === "function" ? next(old!) : next)),
    personName: (pid) => data.people.find((p) => p.id === pid)?.full_name ?? "Unknown",
    completions: (from, to) => {
      const k = `${from}|${to}`;
      let hit = cache.current.get(k);
      if (!hit) {
        hit = api.completions(from, to);
        cache.current.set(k, hit);
        hit.catch(() => cache.current.delete(k));
      }
      return hit;
    },
    act: async (fn, okText, undo) => {
      try {
        const result = await fn();
        cache.current.clear();
        setData(await loadData(admin));
        setVersion((v) => v + 1);
        if (okText) toast(okText, undo);
        return { value: result };
      } catch (e) {
        toast(e instanceof Error ? e.message : "That didn’t work. Try again.");
      }
    },
    openPanel: (title, body) => { opener.current = document.activeElement as HTMLElement; setPanel({ title, body }); },
  };

  const view = route === "calendar" ? <Calendar />
    : route === "tasks" && id && admin ? <Editor key={id} id={id} />
    : route === "tasks" ? <AllTasks />
    : route === "review" && admin ? <Review />
    : route === "people" && admin ? <People />
    : <Today />;
  const links: [string, string, number?][] = [["today", "Today"], ["calendar", "Calendar"], ["tasks", "All tasks"],
    ...(admin ? [["review", "Review", data.waiting], ["people", "People"]] as [string, string, number?][] : [])];
  const current = links.some(([to]) => to === route) ? route : "today";
  const b = toBS(today);

  return (
    <TasksContext.Provider value={value}>
      <div className="tasks">
        <div className="tasks-bar">
          <nav className="views" aria-label="Tasks views">
            {links.map(([to, label, count]) => (
              <a key={to} href={`#/${to}`} aria-current={to === current ? "page" : undefined}>
                <span>{label}</span>{!!count && <b className="count" aria-label={`${count} waiting`}>{count}</b>}
              </a>
            ))}
          </nav>
          <p className="today-date">
            <span className="np">{NP_MONTHS[b.m - 1]} {npDigits(b.y)}</span> <b>{b.d}</b> {BS_MONTHS[b.m - 1]} · {WEEKDAYS[weekday(today)]}, {fmtADShort(today)}
          </p>
        </div>
        <main>{view}</main>
        {panel && (
          <>
            <div className="scrim" onClick={closePanel} />
            <aside className="panel" role="dialog" aria-modal="true" aria-labelledby="tasks-panel-title">
              <header className="panel-head">
                <h2 id="tasks-panel-title">{panel.title}</h2>
                <button type="button" className="icon-btn" aria-label="Close" onClick={closePanel}><Icon name="close" /></button>
              </header>
              <div className="panel-body">{panel.body(closePanel)}</div>
            </aside>
          </>
        )}
        {toastState && (
          <div className="toast" role="status" aria-live="polite">
            <span>{toastState.text}</span>
            {toastState.undo && <button type="button" onClick={() => { const undo = toastState.undo!; setToast(null); undo(); }}>Undo</button>}
          </div>
        )}
      </div>
    </TasksContext.Provider>
  );
}
