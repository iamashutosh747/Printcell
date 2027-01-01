"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { AppKey } from "@/lib/apps";
import { APPS } from "@/lib/apps";
import { useChipStatus } from "./portal/chip-status";

const ICONS: Record<string, string> = {
  "/": "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  "/tasks": "M9 6h11M9 12h11M9 18h11M3.5 6l1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2",
  "/csrc": "M14.5 6.5a4 4 0 0 0-5.3 5.3L4 17v3h3l5.2-5.2a4 4 0 0 0 5.3-5.3l-2.6 2.6-2.8-.7-.7-2.8z",
  "/dpr": "M3 7h18v10H3zM14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z",
  "/dpr_biz": "M3 7h18v10H3zM14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z",
  "/coverage": "M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z",
  "/stock": "M12 3 4 7v10l8 4 8-4V7zM4 7l8 4 8-4M12 11v10",
  "/tbo": "M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z",
};

/** The pages inside an app that has more than one, keyed by its address. */
export type Subs = Record<string, { view: string; label: string }[]>;

export function Nav({ keys, subs }: { keys: AppKey[]; subs: Subs }) {
  const path = usePathname();
  const view = useSearchParams().get("view");
  // Where the DPR menu drops; on a phone the chip row scrolls, so the menu is placed against the screen.
  const [drop, setDrop] = useState<{ href: string; top: number; left: number } | null>(null);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!drop) return;
    const close = () => setDrop(null);
    const outside = (e: PointerEvent) => { if (!menu.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", close);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", key); window.removeEventListener("resize", close); };
  }, [drop]);
  const status = useChipStatus();
  const items = [
    { href: "/", name: "Overview", ink: "var(--k)", status: undefined },
    ...APPS.filter((a) => keys.includes(a.key)).map((a) => ({ href: `/${a.key}`, name: a.name, ink: a.ink, status: status[a.key] })),
  ];
  return (
    <nav className="chips" aria-label="Apps">
      {items.map((item) => {
        const current = (item.href === "/" ? path === "/" : path === item.href || path.startsWith(item.href + "/")) ? ("page" as const) : undefined;
        const style = { "--i": item.ink } as React.CSSProperties;
        const body = (
          <>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[item.href]} /></svg>
            <b>{item.name}</b>
            {parseInt(item.status?.text ?? "", 10) > 0 && <span className="n" title={[item.status!.text, item.status!.late].filter(Boolean).join(", ")}>{parseInt(item.status!.text, 10)}</span>}
          </>
        );
        const pages = subs[item.href] ?? [];
        if (pages.length < 2) return <Link key={item.href} href={item.href} className="chip" aria-current={current} style={style}>{body}</Link>;
        return (
          <div key={item.href} className="has-sub" ref={drop?.href === item.href ? menu : undefined}>
            <button type="button" className="chip" aria-current={current} aria-expanded={drop?.href === item.href} style={style}
              onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setDrop(drop?.href === item.href ? null : { href: item.href, top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - 200)) }); }}>
              {body}<span className="caret" aria-hidden="true">▾</span>
            </button>
            {drop?.href === item.href && (
              <div className="sub" style={{ "--top": `${drop.top}px`, "--left": `${drop.left}px` } as React.CSSProperties}>
                {pages.map((v) => (
                  <Link key={v.view} href={`${item.href}?view=${v.view}`} aria-current={current && view === v.view ? "page" : undefined} onClick={() => setDrop(null)}>{v.label}</Link>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
