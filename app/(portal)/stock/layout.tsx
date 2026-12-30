import type { Metadata } from "next";
import { Tabs } from "@/components/stock/tabs";
import { monthIndexLabel } from "@/lib/stock/bs";
import { getContext } from "@/lib/stock/queries";
import { allows, requirePage, ROLE_LABEL, type Role } from "@/lib/stock/session";
import "./stock.css";

export const metadata: Metadata = { title: "Stock · Stock, sales and reorder" };

const LINKS: { href: string; label: string; need: Role }[] = [
  { href: "/stock", label: "Stock", need: "stock" },
  { href: "/stock/reorder", label: "Reorder", need: "stock" },
  { href: "/stock/pipeline", label: "Pipeline", need: "stock" },
  { href: "/stock/sales-pattern", label: "Sales pattern", need: "view" },
  { href: "/stock/sales", label: "Sales dashboard", need: "view" },
  { href: "/stock/setup", label: "Import and setup", need: "full" },
];

/** Where the numbers come from: the latest posting date loaded. */
async function asOf() {
  const ctx = await getContext().catch(() => null);
  if (!ctx) return "Database not connected";
  if (!ctx.currentFy) return "No data imported yet";
  return `FY ${ctx.currentFy}, ${monthIndexLabel(ctx.currentMonth!)}. Posted to ${ctx.asOfMiti} BS`;
}

export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await requirePage("stock");
  if (!process.env.DATABASE_URL) {
    return (
      <div className="stock">
        <p className="notice">
          Stock isn&apos;t set up here yet. Add <code>DATABASE_URL</code> (the same value the old Stock site uses) to
          <code> web/.env.local</code>, then restart the app.
        </p>
      </div>
    );
  }
  const links = LINKS.filter((l) => allows(user, l.need)).map(({ href, label }) => ({ href, label }));
  return (
    <div className="stock">
      <Tabs links={links} />
      <p className="asof">{await asOf()} · {ROLE_LABEL[user.role]}</p>
      {children}
    </div>
  );
}
