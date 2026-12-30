"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/coverage/dispatch", label: "Supplied vs used" },
  { href: "/coverage", label: "Usage by machine" },
];

export function Tabs() {
  const path = usePathname();
  return (
    <nav className="views" aria-label="Coverage views">
      {LINKS.map((l) => {
        const on = l.href === "/coverage" ? path === "/coverage" || path.startsWith("/coverage/machine") : path.startsWith(l.href);
        return <Link key={l.href} href={l.href} aria-current={on ? "page" : undefined}>{l.label}</Link>;
      })}
    </nav>
  );
}
