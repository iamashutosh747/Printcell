// What to order now and soon, and counts by status, for the Stock card on the Today page.
import { NextResponse } from "next/server";
import { monthIndexLabel } from "@/lib/stock/bs";
import { getContext, loadPlans } from "@/lib/stock/queries";
import type { ReorderStatus } from "@/lib/stock/reorder";
import { currentUser } from "@/lib/stock/session";

const STATUSES: ReorderStatus[] = ["Order now", "Order soon", "OK", "Overstock", "Occasional", "No movement"];
const LIMIT = 40;

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  try {
    if (!(await currentUser())) return reply({ error: "No Stock access" }, 403);
    if (!process.env.DATABASE_URL) return reply({ error: "Stock isn't set up on this server yet." }, 503);
    const ctx = await getContext();
    if (!ctx.currentFy || ctx.currentMonth === null) return reply({ as_of: null, counts: {}, items: [], total: 0 });
    const now = ctx.currentMonth;
    const plans = await loadPlans({}, ctx);
    const counts: Record<string, number> = Object.fromEntries(STATUSES.map((s) => [s, 0]));
    for (const p of plans) counts[p.plan.status] = (counts[p.plan.status] ?? 0) + 1;

    const action = plans
      .filter((p) => p.plan.status === "Order now" || p.plan.status === "Order soon")
      .sort((a, b) => (a.plan.orderByMonth ?? 1e9) - (b.plan.orderByMonth ?? 1e9) || b.plan.suggestedQty - a.plan.suggestedQty);
    const items = action.slice(0, LIMIT).map((p) => ({
      code: p.product_code,
      name: p.product_name,
      unit: p.unit,
      group: p.group_name,
      sub: p.sub_group,
      status: p.plan.status,
      stock: p.stock,
      qty: p.plan.suggestedQty,
      need: p.plan.needMonth === null ? null : monthIndexLabel(p.plan.needMonth),
      order_by: p.plan.orderByMonth === null ? null : monthIndexLabel(p.plan.orderByMonth),
      months_late: p.plan.orderByMonth === null ? 0 : Math.max(0, now - p.plan.orderByMonth),
    }));
    return reply({ as_of: ctx.asOfMiti, counts, items, total: action.length });
  } catch (e) {
    console.error(e);
    return reply({ error: "Stock couldn't load. Try again shortly." }, 503);
  }
}
