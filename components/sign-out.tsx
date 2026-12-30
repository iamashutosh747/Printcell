"use client";

import { signOut } from "@/app/login/actions";
import { forgetCsrc } from "@/lib/csrc/session";
import { forgetTasks } from "@/lib/tasks/session";

export function SignOut() {
  async function leave() {
    try { await Promise.all([forgetCsrc(), forgetTasks()]); } catch { /* sign out even if the device's storage fails */ }
    await signOut();
  }
  return (
    <form action={leave} className="rail-foot">
      <button>Sign out</button>
    </form>
  );
}
