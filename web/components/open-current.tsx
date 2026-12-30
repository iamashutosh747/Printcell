"use client";

import { useState } from "react";
import type { AppKey } from "@/lib/apps";
import { PORTAL_ORIGIN } from "@/lib/config";
import { supabaseBrowser } from "@/lib/supabase/client";

/** Opens the app as it runs today, using the same portal-launch hand-off as the current portal. */
export function OpenCurrent({ app, name }: { app: AppKey; name: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function open() {
    setBusy(true);
    setError("");
    const sb = supabaseBrowser();
    const { data, error } = await sb.functions.invoke<{ url?: string; post?: string }>("portal-launch", { body: { app } });
    if (error || !data) {
      const body = await error?.context?.json?.().catch(() => null);
      setError(body?.error ?? "Could not open it. Try again in a minute.");
      setBusy(false);
      return;
    }
    if (data.url) return location.assign(data.url);
    if (!data.post) return;
    // Coverage, Stock and Digital TBO only accept the hand-off from the portal's own address.
    if (location.origin !== PORTAL_ORIGIN) return location.assign(new URL(data.post).origin);
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return location.assign("/login");
    const form = document.createElement("form");
    form.method = "post";
    form.action = data.post;
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = "access_token";
    input.value = session.access_token;
    form.append(input);
    document.body.append(form);
    form.submit();
  }

  return (
    <>
      <button type="button" className="btn" onClick={open} disabled={busy}>Open current {name}</button>
      <p className="msg error" role="alert">{error}</p>
    </>
  );
}
