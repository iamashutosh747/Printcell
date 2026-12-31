import { Nav } from "@/components/nav";
import { TopBar } from "@/components/top-bar";
import { SignOut } from "@/components/sign-out";
import { canOpen } from "@/lib/access";
import { APPS } from "@/lib/apps";
import { requireMe } from "@/lib/session";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  const keys = APPS.filter((a) => canOpen(me, a.key)).map((a) => a.key);
  return (
    <div className="shell">
      <aside className="rail">
        <div className="brand">PrintCell</div>
        <div className="who">
          <strong>{me.full_name}</strong>
          <span>{me.is_admin ? "Portal admin" : keys.length === 1 ? "1 app" : `${keys.length} apps`}</span>
        </div>
        <Nav keys={keys} />
        <div className="rail-end"><SignOut admin={me.is_admin} /></div>
      </aside>
      <div className="page"><TopBar /><div className="main">{children}</div></div>
    </div>
  );
}
