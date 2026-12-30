import { describe, expect, it } from "vitest";
import { monthIndex } from "./bs";
import { planReorder, seasonality } from "./reorder";

const settings = { leadTimeMonths: 2, safetyMonths: 1, coverMonths: 3, moq: 50, overstockMonths: 9 };
const cm = monthIndex("2083-84", 5); // Mangsir 2083

function flatSales(perMonth: number) {
  // Six complete months before the current one; last year too sparse for seasonality.
  return new Map(Array.from({ length: 6 }, (_, i) => [cm - 1 - i, perMonth] as [number, number]));
}

describe("planReorder", () => {
  it("projects stock with pipeline and finds need month, order-by month and quantity", () => {
    const plan = planReorder({
      stock: 500, sales: flatSales(100), pipeline: new Map([[cm + 2, 300]]),
      currentMonth: cm, soldThisMonth: 0, settings,
    });
    expect(plan.baseRate).toBeCloseTo(100);
    expect(plan.months.slice(0, 8).map((m) => Math.round(m.closing))).toEqual([400, 300, 500, 400, 300, 200, 100, 0]);
    expect(plan.safetyStock).toBeCloseTo(100);
    expect(plan.needMonth).toBe(cm + 7);
    expect(plan.orderByMonth).toBe(cm + 5);
    // 3 months cover (300) + safety (100) - stock just before need month (100) = 300
    expect(plan.suggestedQty).toBe(300);
    expect(plan.status).toBe("OK");
  });

  it("says order now when stock runs out within the lead time", () => {
    const plan = planReorder({ stock: 50, sales: flatSales(100), pipeline: new Map(), currentMonth: cm, soldThisMonth: 0, settings });
    expect(plan.needMonth).toBe(cm);
    expect(plan.status).toBe("Order now");
    // cover 300 + safety 100 - 50 = 350
    expect(plan.suggestedQty).toBe(350);
  });

  it("takes what is already sold this month off the current month's forecast", () => {
    const plan = planReorder({ stock: 1000, sales: flatSales(100), pipeline: new Map(), currentMonth: cm, soldThisMonth: 60, settings });
    expect(plan.months[0].forecast).toBeCloseTo(40);
  });

  it("flags overstock and no movement", () => {
    expect(planReorder({ stock: 1000, sales: flatSales(100), pipeline: new Map(), currentMonth: cm, soldThisMonth: 0, settings }).status).toBe("Overstock");
    expect(planReorder({ stock: 10, sales: new Map(), pipeline: new Map(), currentMonth: cm, soldThisMonth: 0, settings }).status).toBe("No movement");
  });

  it("marks one-off sales as occasional", () => {
    const plan = planReorder({ stock: 0, sales: new Map([[cm - 2, 5]]), pipeline: new Map(), currentMonth: cm, soldThisMonth: 0, settings });
    expect(plan.status).toBe("Occasional");
  });

  it("rounds the suggested quantity up to the MOQ", () => {
    const plan = planReorder({ stock: 0, sales: flatSales(10), pipeline: new Map(), currentMonth: cm, soldThisMonth: 0, settings });
    expect(plan.suggestedQty).toBe(50); // 30 + 10 = 40, rounded up to 50
  });
});

describe("seasonality", () => {
  const lyStart = monthIndex("2082-83", 1);
  it("is flat when last year had fewer than 6 selling months", () => {
    expect(seasonality(new Map([[lyStart, 100]]), lyStart)).toEqual(Array(12).fill(1));
  });
  it("is each month over the yearly average, clamped to 0.5 to 2", () => {
    const sales = new Map<number, number>();
    for (let i = 0; i < 12; i++) sales.set(lyStart + i, 100);
    sales.set(lyStart + 8, 1000); // Chaitra spike
    sales.set(lyStart + 2, 0);
    const s = seasonality(sales, lyStart);
    expect(s[8]).toBe(2);
    expect(s[2]).toBe(0.5);
    expect(s[0]).toBeCloseTo(100 / (2000 / 12));
  });
  it("lifts the forecast in a seasonal peak month", () => {
    const sales = new Map<number, number>();
    for (let i = 0; i < 12; i++) sales.set(lyStart + i, i === 5 ? 200 : 100); // Poush peak last year
    for (let i = 1; i <= 6; i++) sales.set(cm - i, 100);
    const plan = planReorder({ stock: 10000, sales, pipeline: new Map(), currentMonth: cm, soldThisMonth: 0, settings });
    const poush = plan.months.find((m) => m.month === monthIndex("2083-84", 6))!;
    const mangsir = plan.months[0];
    expect(poush.forecast).toBeGreaterThan(mangsir.forecast * 1.5);
  });
});
