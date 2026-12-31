import "server-only";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { canOpen, type Me } from "./access.ts";
import type { AppKey } from "./apps.ts";
import { supabaseServer } from "./supabase/server";

/** The signed-in, active person. Asked of the database once per request; redirects otherwise. */
export const requireMe = cache(async (): Promise<Me> => {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("portal_me");
  if (error) redirect("/login?problem=load");
  const me = data as Me | null;
  if (!me?.active) redirect("/login?problem=inactive");
  return me;
});

/** Call at the top of every app page and server action. No access looks like "not found". */
export async function requireApp(app: AppKey): Promise<Me> {
  const me = await requireMe();
  if (!canOpen(me, app)) notFound();
  return me;
}
