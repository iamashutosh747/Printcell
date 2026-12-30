import { describe, expect, it } from "vitest";
import { parseDate, parseLines, parseRow, parseText, toNumber } from "./pfi-text";

describe("parseRow", () => {
  it("reads a typical PDF table row", () => {
    expect(parseRow("1\tFJ-D50-1030\tThermal CTP Plate D50 1030 x 820 x 0.30mm\t1,200\tSQM\t3.85\t4,620.00")).toEqual({
      item_code: "FJ-D50-1030", description: "Thermal CTP Plate D50 1030 x 820 x 0.30mm", quantity: 1200, unit: "SQM", unit_price: 3.85,
    });
  });
  it("reads quantity and unit in one cell, and rows split by spaces", () => {
    expect(parseRow("2   Offset Ink Process Cyan 2.5kg can    480 KG    6.10    2,928.00")).toMatchObject({
      description: "Offset Ink Process Cyan 2.5kg can", quantity: 480, unit: "KG", unit_price: 6.1, item_code: null,
    });
  });
  it("reads a pasted Excel row with only description, quantity and unit", () => {
    expect(parseRow("CTP Developer D50 25L\t40\tCAN")).toMatchObject({ description: "CTP Developer D50 25L", quantity: 40, unit: "CAN" });
  });
  it("skips totals, freight and taxes", () => {
    expect(parseRow("Total\t6,100\tSQM\t\t22,450.00")).toBeNull();
    expect(parseRow("Freight charges\t1\tLOT\t350")).toBeNull();
    expect(parseRow("S.No\tDescription\tQty\tUnit\tRate\tAmount")).toBeNull();
  });
});

describe("parseLines", () => {
  it("joins a wrapped description onto its line", () => {
    const lines = parseLines("1\tBlanket 941 x 681 x 1.96mm 4 ply\t20\tPCS\t42.00\t840.00\n\twith aluminium bar\n2\tBlanket 772 x 627 x 1.96\t10\tPCS\t38\t380");
    expect(lines.map((l) => l.description)).toEqual(["Blanket 941 x 681 x 1.96mm 4 ply with aluminium bar", "Blanket 772 x 627 x 1.96"]);
  });
});

describe("parseText", () => {
  it("reads the header", () => {
    const t = parseText("Fujito Graphic Co., Ltd.\nPROFORMA INVOICE\nPI No: FJT/PI/2026/118\tDate: 20-Nov-2026\nCurrency USD\n1\tCTCP Plate D25 1030x820x0.30\t2,400\tSQM\t3.40\t8,160.00\nTotal Quantity\t2,400 SQM");
    expect(t).toMatchObject({ supplier_name: "Fujito Graphic Co., Ltd.", invoice_no: "FJT/PI/2026/118", invoice_date: "2026-11-20", currency: "USD", printed_total_qty: 2400 });
    expect(t.lines).toHaveLength(1);
  });
});

describe("helpers", () => {
  it("parses numbers and dates", () => {
    expect(toNumber("1,234.50")).toBe(1234.5);
    expect(toNumber("USD 12")).toBe(12);
    expect(toNumber("12A")).toBeNull();
    expect(parseDate("20/11/2026")).toBe("2026-11-20");
    expect(parseDate("Nov 20, 2026")).toBe("2026-11-20");
    expect(parseDate("2026-11-20")).toBe("2026-11-20");
  });
});

describe("rows with single spaces between columns", () => {
  it("reads quantity with unit, item code and Indian-format amounts", () => {
    expect(parseRow("1 Offset Ink Process Cyan (1 kg tin) 480 KG 610.00 2,92,800.00")).toEqual({
      item_code: null, description: "Offset Ink Process Cyan (1 kg tin)", quantity: 480, unit: "KG", unit_price: 610 });
    expect(parseRow("4 DEV-D50-25 CTP Developer D50, 25 L can 40 CAN 30.00 1,200.00")).toMatchObject({
      item_code: "DEV-D50-25", description: "CTP Developer D50, 25 L can", quantity: 40, unit: "CAN" });
  });
  it("reads quantity x rate = amount without a unit, and keeps wrapped descriptions", () => {
    const lines = parseLines("1 D50-1030820 Thermal CTP Plate 1030 x 820 x\t1,200 3.85 4,620.00\n0.30mm, 40 sheets per box\nTotal 1,200 4,620.00");
    expect(lines).toEqual([{ item_code: "D50-1030820", description: "Thermal CTP Plate 1030 x 820 x 0.30mm, 40 sheets per box", quantity: 1200, unit: null, unit_price: 3.85 }]);
  });
  it("reads a plain Total row as the printed quantity", () => {
    expect(parseText("Supplier Co\nTotal 5,140 19,380.00").printed_total_qty).toBe(5140);
    expect(parseText("Supplier Co\nTotal Qty 2040 KG").printed_total_qty).toBe(2040);
    expect(parseText("Supplier Co\nTotal 19,380.00").printed_total_qty).toBeNull();
  });
});
