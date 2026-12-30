"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function Tabs({ links }: { links: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav className="tabs" aria-label="Stock views">
      {links.map((l) => {
        const on = l.href === "/stock" ? path === "/stock" : path === l.href || path.startsWith(l.href + "/");
        return <Link key={l.href} href={l.href} aria-current={on ? "page" : undefined}>{l.label}</Link>;
      })}
    </nav>
  );
}
