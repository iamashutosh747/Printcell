import { Nav } from "@/components/nav";
import { TopBar } from "@/components/top-bar";
import { SignOut } from "@/components/sign-out";
import { canOpen } from "@/lib/access";
import { APPS } from "@/lib/apps";
import { requireMe } from "@/lib/session";
import { BIZ_VIEWS, BIZ_VIEW_LABELS, ROLE_VIEWS, VIEW_LABELS } from "@/lib/dpr/views";
import { Suspense } from "react";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  const keys = APPS.filter((a) => canOpen(me, a.key)).map((a) => a.key);
  const subs = {
    "/dpr": me.dpr ? ROLE_VIEWS[me.dpr.role].map((view) => ({ view, label: VIEW_LABELS[view] })) : [],
    "/dpr_biz": me.dpr_biz ? BIZ_VIEWS[me.dpr_biz.role].map((view) => ({ view, label: BIZ_VIEW_LABELS[view] })) : [],
  };
  return (
    <div className="shell">
      <aside className="rail">
        <div className="brand">PrintCell</div>
        <div className="who">
          <strong>{me.full_name}</strong>
          <span>{me.is_admin ? "Portal admin" : keys.length === 1 ? "1 app" : `${keys.length} apps`}</span>
        </div>
        <Suspense><Nav keys={keys} subs={subs} /></Suspense>
        <div className="rail-end"><SignOut admin={me.is_admin} /></div>
      </aside>
      <div className="page"><TopBar /><div className="main">{children}</div></div>
    </div>
  );
}
