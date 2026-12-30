import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { canOpen, type Me } from "@/lib/access";
import { requireApp } from "@/lib/session";
import { supabaseServer } from "@/lib/supabase/server";

// Stock access levels, set per person in the portal.
export type Role = NonNullable<Me["stock"]>["role"];
export const ROLE_LABEL: Record<Role, string> = {
  stock: "Stock and reorder only",
  view: "All reports, view only",
  full: "Full access",
};
export type StockUser = { id: string; name: string; role: Role };

const RANK: Record<Role, number> = { stock: 0, view: 1, full: 2 };
const toUser = (me: Me): StockUser => ({ id: me.id, name: me.full_name, role: me.stock!.role });

export function allows(user: StockUser | null, need: Role): boolean {
  return !!user && RANK[user.role] >= RANK[need];
}

/** The signed-in person's Stock access, or null. For API routes, which must not redirect. */
export const currentUser = cache(async (): Promise<StockUser | null> => {
  const sb = await supabaseServer();
  const { data } = await sb.rpc("portal_me");
  const me = data as Me | null;
  return me && canOpen(me, "stock") ? toUser(me) : null;
});

/** For pages: no Stock access is "not found", too low a level goes to the Stock page. */
export async function requirePage(need: Role): Promise<StockUser> {
  const user = toUser(await requireApp("stock"));
  if (!allows(user, need)) redirect("/stock");
  return user;
}

/** Call at the top of every server action: actions can be posted to directly. */
export async function requireRole(need: Role): Promise<StockUser> {
  const user = await currentUser();
  if (!allows(user, need)) throw new Error("You don't have access to do this.");
  return user!;
}
