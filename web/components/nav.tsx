"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { AppKey } from "@/lib/apps";
import { APPS } from "@/lib/apps";

export function Nav({ keys }: { keys: AppKey[] }) {
  const path = usePathname();
  const items = [
    { href: "/", name: "Today", ink: "var(--k)" },
    ...APPS.filter((a) => keys.includes(a.key)).map((a) => ({ href: `/${a.key}`, name: a.name, ink: a.ink })),
  ];
  return (
    <nav className="chips" aria-label="Apps">
      {items.map((item) => (
        <Link key={item.href} href={item.href} className="chip" aria-current={(item.href === "/" ? path === "/" : path === item.href || path.startsWith(item.href + "/")) ? "page" : undefined}
          style={{ "--i": item.ink } as React.CSSProperties}>
          <i />
          <span><b>{item.name}</b></span>
        </Link>
      ))}
    </nav>
  );
}
