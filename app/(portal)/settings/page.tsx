import type { Metadata } from "next";
import Link from "next/link";
import { PasswordForm } from "@/components/portal/password";
import { requireMe } from "@/lib/session";
import "../portal.css";

export const metadata: Metadata = { title: "Settings · Print Cell" };

const band = { "--band": "var(--k)" } as React.CSSProperties;

export default async function Settings() {
  const me = await requireMe();
  return (
    <main className="portal page">
      <header className="bar"><h1>Settings</h1></header>
      <section className="sheet narrow" style={band}>
        <h2>Password</h2>
        <PasswordForm />
      </section>
      {me.is_admin && (
        <section className="sheet narrow" style={band}>
          <h2>Administration</h2>
          <nav className="row-links" aria-label="Administration">
            <Link href="/people"><span>People</span><small>Add people, set passwords, and choose which apps each person can open</small></Link>
            <Link href="/activity"><span>Activity</span><small>Sign-ins and apps opened, newest first</small></Link>
          </nav>
        </section>
      )}
    </main>
  );
}
