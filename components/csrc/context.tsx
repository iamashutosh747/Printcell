"use client";

import { createContext, useContext } from "react";
import type { Customer, CsrcMe, Engineer } from "@/lib/csrc/types";

export type Csrc = {
  me: CsrcMe;
  owner: string; // portal user id: tags this device's offline data
  customers: Customer[];
  engineers: Engineer[];
  reload: () => Promise<void>; // customers and engineers
  version: number; // bumps when saved data changes, so views fetch again
  changed: () => void;
  online: boolean;
  humanDate: (iso: string | null | undefined) => string;
  toast: (message: string, undo?: () => void) => void;
  refreshPending: () => Promise<void>;
};

export const CsrcContext = createContext<Csrc | null>(null);
export const useCsrc = () => useContext(CsrcContext)!;
export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
