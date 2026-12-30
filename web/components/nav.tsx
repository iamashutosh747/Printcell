"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { AppKey } from "@/lib/apps";
import { APPS } from "@/lib/apps";
import { useChipStatus } from "./portal/chip-status";

export function Nav({ keys }: { keys: AppKey[] }) {
  const path = usePathname();
  const status = useChipStatus();
  const items = [
    { href: "/", name: "Today", ink: "var(--k)", status: { text: "Home", late: undefined } },
    ...APPS.filter((a) => keys.includes(a.key)).map((a) => ({ href: `/${a.key}`, name: a.name, ink: a.ink, status: status[a.key] })),
  ];
  return (
    <nav className="chips" aria-label="Apps">
      {items.map((item) => (
        <Link key={item.href} href={item.href} className="chip" aria-current={(item.href === "/" ? path === "/" : path === item.href || path.startsWith(item.href + "/")) ? "page" : undefined}
          style={{ "--i": item.ink } as React.CSSProperties}>
          <i />
          <span>
            <b>{item.name}</b>
            {item.status && <small>{item.status.text}{item.status.late && <> · <span className="late">{item.status.late}</span></>}</small>}
          </span>
        </Link>
      ))}
    </nav>
  );
}
