"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/app/login/actions";
import { forgetCsrc } from "@/lib/csrc/session";
import { forgetTasks } from "@/lib/tasks/session";

export function SignOut({ admin }: { admin: boolean }) {
  const path = usePathname();
  const link = (href: string, label: string, key: string) => <Link href={href} data-nav={key} aria-current={path === href ? "page" : undefined}>{label}</Link>;
  async function leave() {
    try { await Promise.all([forgetCsrc(), forgetTasks()]); } catch { /* sign out even if the device's storage fails */ }
    await signOut();
  }
  return (
    <nav className="rail-foot" aria-label="Account">
      {link("/settings", "Settings", "settings")}
      {admin && link("/people", "People", "admin")}
      {admin && link("/activity", "Activity", "activity")}
      <form action={leave}><button>Sign out</button></form>
    </nav>
  );
}
