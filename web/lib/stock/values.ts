// Helpers for reading loosely typed rows exported from SQL Server.
export type RawRow = Record<string, unknown>;

/** Case-insensitive lookup trying several column names; SQL "NULL" and blanks count as missing. */
export function pick(row: RawRow, ...names: string[]): unknown {
  const lower = new Map(Object.keys(row).map((k) => [k.replace(/^﻿/, "").trim().toLowerCase(), k]));
  for (const n of names) {
    const key = lower.get(n.toLowerCase());
    if (key === undefined) continue;
    const v = row[key];
    if (v === null || v === undefined) continue;
    const s = String(v).trim();
    if (s === "" || s.toUpperCase() === "NULL") continue;
    return v;
  }
  return null;
}

export function asText(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).replace(/\s+/g, " ").trim();
  return s === "" ? null : s;
}

export function asNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

export function asDate(v: unknown): string | null {
  const m = String(v ?? "").match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}
