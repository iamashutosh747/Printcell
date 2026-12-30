"use client";

import { signOut } from "@/app/login/actions";
import { forgetCsrc } from "@/lib/csrc/session";

export function SignOut() {
  async function leave() {
    try { await forgetCsrc(); } catch { /* sign out even if the device's storage fails */ }
    await signOut();
  }
  return (
    <form action={leave} className="rail-foot">
      <button>Sign out</button>
    </form>
  );
}
