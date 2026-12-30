import Link from "next/link";
import { canOpen } from "@/lib/access";
import { APPS } from "@/lib/apps";
import { PORTAL_ORIGIN } from "@/lib/config";
import { requireMe } from "@/lib/session";

export default async function Home() {
  const me = await requireMe();
  const mine = APPS.filter((a) => canOpen(me, a.key));
  return (
    <main>
      <header className="bar"><h1>Today</h1></header>
      <section className="sheet narrow" style={{ "--band": "var(--k)" } as React.CSSProperties}>
        <h2>Your apps</h2>
        <div className="pending">
          {mine.length ? (
            <ul>{mine.map((a) => <li key={a.key}><Link href={`/${a.key}`}>{a.name}</Link></li>)}</ul>
          ) : (
            <p>You don&apos;t have any apps yet. Ask an admin to add you.</p>
          )}
          <p>
            Today&apos;s work, search{me.is_admin ? ", People and Activity" : ""} and password changes are still on{" "}
            <a href={PORTAL_ORIGIN}>the current portal</a>.
          </p>
        </div>
      </section>
    </main>
  );
}
