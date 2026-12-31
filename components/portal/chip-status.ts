// The short line under each app's chip in the rail ("3 open"), filled in by the Today page.
"use client";

import { useSyncExternalStore } from "react";
import type { AppKey } from "@/lib/apps";

export type ChipText = { text: string; late?: string };
type All = Partial<Record<AppKey, ChipText>>;
const EMPTY: All = {};
let all: All = EMPTY;
const listeners = new Set<() => void>();

export function setChipStatus(next: All) {
  all = next;
  listeners.forEach((l) => l());
}
export const useChipStatus = () => useSyncExternalStore(
  (l) => { listeners.add(l); return () => listeners.delete(l); },
  () => all,
  () => EMPTY,
);
