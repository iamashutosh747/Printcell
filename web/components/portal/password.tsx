"use client";

import { useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

export function PasswordForm() {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <>
      <form className="stack" noValidate onSubmit={async (e) => {
        e.preventDefault();
        if (a.length < 8) return setMsg({ ok: false, text: "Use at least 8 characters." });
        if (a !== b) return setMsg({ ok: false, text: "The two passwords don't match." });
        setBusy(true);
        const { error } = await supabaseBrowser().auth.updateUser({ password: a });
        setBusy(false);
        if (error) return setMsg({ ok: false, text: `Couldn't change it: ${error.message}` });
        setA(""); setB("");
        setMsg({ ok: true, text: "Password changed. Use it next time you sign in." });
      }}>
        <div><label htmlFor="pw-new">New password</label>
          <input id="pw-new" type="password" autoComplete="new-password" maxLength={72} value={a} onChange={(e) => setA(e.target.value)} /></div>
        <div><label htmlFor="pw-again">Type it again</label>
          <input id="pw-again" type="password" autoComplete="new-password" maxLength={72} value={b} onChange={(e) => setB(e.target.value)} /></div>
        <div><button className="btn" disabled={busy}>Change password</button></div>
      </form>
      <p className={`msg ${msg ? (msg.ok ? "ok" : "error") : ""}`} role="status">{msg?.text}</p>
    </>
  );
}
