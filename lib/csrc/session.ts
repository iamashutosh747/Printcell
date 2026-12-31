// CSRC's database rules know each person by their CSRC account, not their portal login.
// So this page holds a second session, for that account, obtained through the same
// portal-launch hand-off the current portal uses. It is stored under its own key.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_KEY, SUPABASE_URL } from "@/lib/config";
import { supabaseBrowser } from "@/lib/supabase/client";
import { cacheGet, cacheSet, clearCache } from "./offline";
import type { CsrcMe } from "./types";

const AUTH_KEY = "printcell-csrc-auth";
const OWNER_KEY = "printcell-csrc-owner";

let client: SupabaseClient | null = null;
export function csrcDb() {
  client ??= createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { storageKey: AUTH_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return client;
}

async function mintSession() {
  const { data, error } = await supabaseBrowser().functions.invoke<{ url?: string }>("portal-launch", { body: { app: "csrc" } });
  if (error || !data?.url) {
    const body = await error?.context?.json?.().catch(() => null);
    throw new Error(body?.error ?? "Could not open CSRC. Check your connection and try again.");
  }
  const hash = new URLSearchParams(new URL(data.url).hash.slice(1));
  const { error: setError } = await csrcDb().auth.setSession({
    access_token: hash.get("access_token")!, refresh_token: hash.get("refresh_token")!,
  });
  if (setError) throw new Error("Could not open CSRC. Try again in a minute.");
}

async function loadProfile(portalUserId: string): Promise<CsrcMe> {
  const sb = csrcDb();
  const { data: { session } } = await sb.auth.getSession();
  const { data: profile, error } = await sb.from("csrc_app_users").select("*").eq("id", session!.user.id).single();
  if (error) throw new Error("Could not load your CSRC account. Try again.");
  if (profile.role !== "manager" && profile.role !== "engineer") {
    await forgetCsrc();
    throw new Error("This login no longer has access.");
  }
  const me: CsrcMe = { id: profile.id, username: profile.username, role: profile.role, full_name: profile.full_name, engineer_id: profile.engineer_id };
  await cacheSet(portalUserId, "me", me);
  return me;
}

/** Signs this page in as the person's CSRC account. Works offline after one visit online. */
export async function connect(portalUserId: string): Promise<CsrcMe> {
  const sb = csrcDb();
  const sameOwner = localStorage.getItem(OWNER_KEY) === portalUserId;
  if (!sameOwner) await forgetCsrc();

  const signedIn = async () => {
    const { data: { session } } = await sb.auth.getSession();
    if (session) return;
    await mintSession();
    localStorage.setItem(OWNER_KEY, portalUserId);
  };

  const cached = sameOwner ? await cacheGet<CsrcMe>(portalUserId, "me") : null;
  if (!cached) {
    await signedIn();
    return loadProfile(portalUserId);
  }
  // Open on the saved profile without waiting on a weak network. The database still checks every
  // request; a changed role is picked up in the background and applies on the next load.
  const ready = signedIn().then(() => loadProfile(portalUserId)).catch(() => {});
  await Promise.race([ready, new Promise((resolve) => setTimeout(resolve, navigator.onLine ? 3000 : 0))]);
  return cached;
}

/** Removes the CSRC session and cached pages from this device (unsent reports stay). */
export async function forgetCsrc() {
  if (localStorage.getItem(AUTH_KEY)) await csrcDb().auth.signOut({ scope: "local" });
  localStorage.removeItem(AUTH_KEY);
  localStorage.removeItem(OWNER_KEY);
  await clearCache();
  if ("caches" in window) {
    for (const name of await caches.keys()) if (name.startsWith("csrc-")) await caches.delete(name);
  }
}
