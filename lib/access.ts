import type { AppKey } from "./apps.ts";

/** What the portal_me() database function returns. An app field is null when there is no access. */
export type Me = {
  id: string;
  username: string;
  full_name: string;
  is_admin: boolean;
  active: boolean;
  tasks: { role: string } | null;
  csrc: { role: string } | null;
  dpr: { role: "full" | "pdc" | "agent"; agent_name: string | null; can_export: boolean } | null;
  dpr_biz: { role: "full" | "pdc" } | null;
  coverage: { username: string } | null;
  stock: { role: "stock" | "view" | "full" } | null;
  tbo: { role: "viewer" | "editor" | "admin" } | null;
};

/** Portal admin is not a pass into the apps: each app is granted on its own, as in the current portal. */
export function canOpen(me: Me | null | undefined, app: AppKey): boolean {
  return Boolean(me?.active && me[app]);
}
