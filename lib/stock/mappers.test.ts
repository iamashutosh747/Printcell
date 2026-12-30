import { describe, expect, it } from "vitest";
import { monthIndexLabel, monthIndex, toFiscalMonth } from "./bs";
import { detectFiscalYear, mapClassification, mapTransaction } from "./mappers";

const sc = {
  V_No: "SC-0009", V_Date: "2026-07-20 00:00:00.000", V_Miti: "04/04/2083", Gl_Code: "565", S_no: "2",
  ProductCode: "2025", Quantity: "20.000000", StockQty: "20.000000", Rate: "9649.34", Netamt: "192986.8",
  Transaction_type: "O", source: "SC", RefV_No: "SB-0009",
};
const ob = { ...sc, V_No: "31", V_Miti: "32/03/2083", Gl_Code: "NULL", Transaction_type: "I", source: "OB", S_no: "0" };

describe("mapTransaction", () => {
  it("maps a sales challan as stock out in Shrawan", () => {
    const r = mapTransaction(sc, "2083-84");
    expect("record" in r && r.record).toMatchObject({ direction: -1, fiscal_month: 1, bs_month: 4, qty: 20, gl_code: "565", amount: 192986.8, v_date: "2026-07-20" });
  });
  it("puts the opening balance in month 0 and treats NULL as missing", () => {
    const r = mapTransaction(ob, "2083-84");
    expect("record" in r && r.record).toMatchObject({ direction: 1, fiscal_month: 0, gl_code: null });
  });
  it("rejects rows without a direction", () => {
    expect(mapTransaction({ ...sc, Transaction_type: "X" }, "2083-84")).toHaveProperty("error");
  });
});

describe("calendar", () => {
  it("maps BS months to fiscal months", () => {
    expect(toFiscalMonth(4)).toBe(1);
    expect(toFiscalMonth(3)).toBe(12);
    expect(toFiscalMonth(1)).toBe(10);
  });
  it("labels months across the BS new year", () => {
    expect(monthIndexLabel(monthIndex("2083-84", 5))).toBe("Mangsir 2083");
    expect(monthIndexLabel(monthIndex("2083-84", 10))).toBe("Baisakh 2084");
    expect(monthIndexLabel(monthIndex("2083-84", 13))).toBe("Shrawan 2084");
  });
  it("detects the fiscal year ignoring the opening balance", () => {
    expect(detectFiscalYear([ob, sc, sc])).toBe("2083-84");
    expect(detectFiscalYear([{ ...sc, V_Miti: "10/02/2083" }])).toBe("2082-83");
  });
});

describe("mapClassification", () => {
  it("reads the template columns", () => {
    const r = mapClassification({ "Product Code": "871", "Product Name": "x", Group: "Paper", "Sub Group": "Newsprint", MOQ: "" });
    expect("record" in r && r.record).toMatchObject({ product_code: "871", group_name: "Paper", sub_group: "Newsprint", moq: null });
  });
});
