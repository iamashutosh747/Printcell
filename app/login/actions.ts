"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { EMAIL_DOMAIN } from "@/lib/config";
import { supabaseServer } from "@/lib/supabase/server";

export type SignInState = { error: string; username: string };

export async function signIn(_: SignInState, form: FormData): Promise<SignInState> {
  const username = String(form.get("username") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const fail = (error: string) => ({ error, username });
  if (!username || !password) return fail("Type your username and password.");

  const sb = await supabaseServer();
  const { error } = await sb.auth.signInWithPassword({ email: `${username}@${EMAIL_DOMAIN}`, password });
  if (error) {
    return fail(/invalid/i.test(error.message)
      ? "That username and password don't match. Check both and try again."
      : "Can't sign in right now. Try again in a minute.");
  }
  const { data: me, error: meError } = await sb.rpc("portal_me");
  if (meError || !me?.active) {
    await sb.auth.signOut({ scope: "local" });
    return fail(meError ? "Can't load your account. Try again in a minute." : "This login can't use the portal. Ask an admin.");
  }
  await sb.rpc("portal_log_sign_in", { p_user_agent: (await headers()).get("user-agent") });
  redirect("/");
}

export async function signOut() {
  const sb = await supabaseServer();
  // "local": end this browser's session only, not the person's sessions on other devices.
  await sb.auth.signOut({ scope: "local" });
  redirect("/login");
}
