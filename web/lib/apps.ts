// One entry per app. "key" matches the field in portal_me() and the portal-launch app name.
export const APPS = [
  { key: "tasks", name: "Tasks", ink: "var(--m)" },
  { key: "csrc", name: "CSRC", ink: "var(--c)" },
  { key: "dpr", name: "DPR - Print Cell", ink: "var(--y)" },
  { key: "dpr_biz", name: "DPR - Biz Print", ink: "var(--o)" },
  { key: "coverage", name: "Coverage", ink: "var(--g)" },
  { key: "stock", name: "Stock", ink: "var(--o)" },
  { key: "tbo", name: "Digital TBO", ink: "var(--v)" },
] as const;

export type AppKey = (typeof APPS)[number]["key"];
