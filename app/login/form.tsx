"use client";

import { useActionState } from "react";
import { signIn } from "./actions";

export function SignInForm({ problem }: { problem: string }) {
  const [state, action, busy] = useActionState(signIn, { error: problem, username: "" });
  return (
    <form action={action} className="sheet signin-sheet">
      <div className="inks" aria-hidden="true">
        {["k", "m", "c", "y", "g", "o"].map((i) => <i key={i} style={{ "--i": `var(--${i})` } as React.CSSProperties} />)}
      </div>
      <div className="signin-body">
        <h1>Print Cell</h1>
        <p className="lede">Sign in once for all your apps.</p>
        <label htmlFor="username">Username</label>
        <input id="username" name="username" defaultValue={state.username} autoComplete="username" autoCapitalize="none" spellCheck={false} required />
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
        <button className="btn wide" disabled={busy}>Sign in</button>
        <p className="msg error" role="alert">{state.error}</p>
      </div>
    </form>
  );
}
