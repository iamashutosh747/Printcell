"use client";

import { createContext, useContext, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import type { Completion, Person, Task } from "@/lib/tasks/data";
import type { Cal } from "@/lib/tasks/rules";

/** View choices that stay put while you move between views. */
export type Ui = {
  todayFor: string;
  cal: Cal; calYM: { y: number; m: number }; calSel: string; calFor: string; calCo: string;
  q: string; who: string; co: string; freq: string; retired: boolean; sort: "name" | "maker" | "frequency" | "next"; dir: 1 | -1;
};

export type TasksState = {
  me: Person; admin: boolean; canExport: boolean;
  people: Person[]; tasks: Task[]; today: string; version: number;
  ui: Ui; setUi: Dispatch<SetStateAction<Ui>>;
  personName: (id: string) => string;
  completions: (from: string, to: string) => Promise<Completion[]>;
  /** Runs a change, reloads, and says what happened. Returns undefined if it failed. */
  act: <T>(fn: () => Promise<T>, okText?: string, undo?: () => void) => Promise<{ value: T } | undefined>;
  openPanel: (title: string, body: (close: () => void) => React.ReactNode) => void;
};

export const TasksContext = createContext<TasksState | null>(null);
export const useTasks = () => useContext(TasksContext)!;

/** Loads data again whenever `key` or anything in the database changes. */
export function useLoad<T>(key: string, load: () => Promise<T>) {
  const { version } = useTasks();
  const [state, setState] = useState<{ key: string; data?: T; failed?: boolean }>({ key });
  useEffect(() => {
    let live = true;
    load().then(
      (data) => { if (live) setState({ key, data }); },
      () => { if (live) setState({ key, failed: true }); },
    );
    return () => { live = false; };
    // `load` is described by `key`.
  }, [key, version]); // eslint-disable-line react-hooks/exhaustive-deps
  return state.key === key ? state : { key };
}
