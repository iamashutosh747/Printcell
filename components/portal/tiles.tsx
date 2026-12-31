// Home: one tile for each section the person can open, with its headline figure and main warning.
import Link from "next/link";
import { APPS, type AppKey } from "@/lib/apps";

export type Tile = { figure: string; label: string; warn?: string };

export function Tiles({ apps, tiles }: { apps: AppKey[]; tiles: Partial<Record<AppKey, Tile>> }) {
  return (
    <nav className="tiles" aria-label="Sections">
      {APPS.filter((a) => apps.includes(a.key)).map((a) => {
        const t = tiles[a.key];
        return (
          <Link key={a.key} href={`/${a.key}`} className="tile" style={{ "--i": a.ink } as React.CSSProperties}>
            <span className="tile-name">{a.name}</span>
            <b>{t?.figure ?? "–"}</b>
            <span className="tile-label">{t?.label ?? "Loading…"}</span>
            {t && <span className={t.warn ? "tile-warn" : "tile-calm"}>{t.warn ?? "Nothing needs attention"}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
