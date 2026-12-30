import Link from "next/link";
import type { Period } from "@/lib/coverage/rules";

// A row of figures drawn as swatches: an ink field over a label strip.
export function Swatches({ items }: { items: { value: string; label: string; ink: string }[] }) {
  return (
    <div className="deck" style={{ "--n": items.length } as React.CSSProperties}>
      {items.map((s) => (
        <div key={s.label} className="sw">
          <i style={{ background: s.ink }} />
          <span><b>{s.value}</b><small>{s.label}</small></span>
        </div>
      ))}
    </div>
  );
}

const PERIODS: Record<Period, string> = { last: "Last year", current: "This year", both: "Both" };
export function Periods({ options, on, href }: { options: Period[]; on: Period; href: (p: Period) => string }) {
  return (
    <nav className="seg" aria-label="Period">
      {options.map((p) => <Link key={p} href={href(p)} aria-current={on === p ? "page" : undefined}>{PERIODS[p]}</Link>)}
    </nav>
  );
}

export function NotSetUp() {
  return (
    <p className="note">
      Coverage isn&apos;t set up here yet. Add <code>DASH_TOKEN</code> (the same value the old Coverage site uses) to
      <code> web/.env.local</code>, then restart the app.
    </p>
  );
}
