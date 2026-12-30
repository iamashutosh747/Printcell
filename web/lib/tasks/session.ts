// The Tasks database rules know each person by their Tasks account, not their portal login.
// So this page holds a second session, for that account, obtained through the same
// portal-launch hand-off the current portal uses. It is stored under its own key.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/config";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Person } from "./data";

const AUTH_KEY = "printcell-tasks-auth";
const OWNER_KEY = "printcell-tasks-owner";

let client: SupabaseClient | null = null;
export function tasksDb() {
  client ??= createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { storageKey: AUTH_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return client;
}

async function mintSession() {
  const { data, error } = await supabaseBrowser().functions.invoke<{ url?: string }>("portal-launch", { body: { app: "tasks" } });
  if (error || !data?.url) {
    const body = await error?.context?.json?.().catch(() => null);
    throw new Error(body?.error ?? "Could not open Tasks. Check your connection and try again.");
  }
  const hash = new URLSearchParams(new URL(data.url).hash.slice(1));
  const { error: setError } = await tasksDb().auth.setSession({
    access_token: hash.get("access_token")!, refresh_token: hash.get("refresh_token")!,
  });
  if (setError) throw new Error("Could not open Tasks. Try again in a minute.");
}

/** Signs this page in as the person's Tasks account and returns their profile there. */
export async function connect(portalUserId: string): Promise<Person> {
  if (localStorage.getItem(OWNER_KEY) !== portalUserId) await forgetTasks();
  let { data: { session } } = await tasksDb().auth.getSession();
  if (!session) {
    await mintSession();
    localStorage.setItem(OWNER_KEY, portalUserId);
    ({ data: { session } } = await tasksDb().auth.getSession());
  }
  const { data: profile, error } = await tasksDb().from("task_list_profiles").select("*").eq("id", session!.user.id).maybeSingle();
  if (error) throw new Error("Could not load your Tasks account. Try again.");
  if (!profile || !profile.active) {
    await forgetTasks();
    throw new Error(profile ? "This Tasks account has been turned off." : "This login isn’t on the task list.");
  }
  return profile as Person;
}

/** Removes the Tasks session from this device. */
export async function forgetTasks() {
  if (localStorage.getItem(AUTH_KEY)) await tasksDb().auth.signOut({ scope: "local" });
  localStorage.removeItem(AUTH_KEY);
  localStorage.removeItem(OWNER_KEY);
}
