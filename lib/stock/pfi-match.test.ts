import { describe, expect, it } from "vitest";
import { itemKey, lotBalance, matchLine, normalize, rankProducts, similarity, type MapEntry } from "./pfi-match";

const products = [
  { product_code: "1870", product_name: "PS. Plates Kodak : Sonora XTRN 945MM x 700MM x 0.27 - (30Sht)", unit: "PKT." },
  { product_code: "2111", product_name: "PS.Plates Fujito : D50 945MM X 700MM X 0.27 - (50Sht)", unit: "PKT." },
  { product_code: "1876", product_name: "PS.Plates Fujito : D50 910MM X 665MM X 0.27 - (50Sht)", unit: "PKT." },
  { product_code: "2021", product_name: "PS.Plates Fujito : CTCP D25 1030MM X 820MM X 0.30 - (40Sht)", unit: "PKT." },
  { product_code: "521", product_name: "Blanket : Green 534mm X 483mm X 1.96mm 4 Ply - (non bar)", unit: "PCS." },
  { product_code: "412", product_name: "Blanket : Blue 941mm X 681mm X 1.96mm 4 Ply - (with bar)", unit: "PCS." },
  { product_code: "878", product_name: "Offset Sheetfed Ink MXG - Cyan (1 kg)", unit: "KG" },
];

describe("normalize", () => {
  it("splits sizes into numbers and drops units", () => {
    expect(normalize("945MM X 700MM X .27")).toBe("945 700 0.27");
    expect(normalize("1,030 x 820mm")).toBe("1030 820");
  });
});

describe("similarity", () => {
  it("ignores the order of a size", () => {
    expect(similarity("Fujito D50 plate 700 x 945 x 0.27", products[1].product_name)).toBeGreaterThan(
      similarity("Fujito D50 plate 700 x 945 x 0.27", products[2].product_name),
    );
  });
  it("treats 0.30 and 0.3 as the same thickness", () => {
    expect(similarity("CTCP D25 1030 x 820 x 0.3", products[3].product_name)).toBeGreaterThan(0.5);
  });
});

describe("matchLine", () => {
  it("prefers a remembered link", () => {
    const remembered = new Map<string, MapEntry>([[itemKey("FJ-D50-945", null), { supplier_item_code: "code:fj d50 945", product_code: "2111", factor: 50 }]]);
    const m = matchLine({ item_code: "FJ-D50-945", description: "anything" }, products, remembered);
    expect(m).toMatchObject({ product_code: "2111", factor: 50, how: "remembered" });
  });
  it("uses an item code equal to our product code", () => {
    expect(matchLine({ item_code: "878", description: "Cyan ink" }, products, new Map()).how).toBe("code");
  });
  it("picks a clear name match", () => {
    const m = matchLine({ item_code: null, description: "Fujito CTCP Plate D25 1030 x 820 x 0.30 mm" }, products, new Map());
    expect(m).toMatchObject({ product_code: "2021", how: "name" });
  });
  it("leaves a close call to the user", () => {
    // Kodak and Fujito both come in 945 x 700 x 0.27; without a brand the line is ambiguous.
    const m = matchLine({ item_code: null, description: "Plate 945 x 700 x 0.27" }, products, new Map());
    expect(m.product_code).toBeNull();
    expect(m.candidates.slice(0, 2).map((c) => c.product_code).sort()).toEqual(["1870", "2111"]);
  });
  it("tells blankets apart by size", () => {
    expect(rankProducts("Blanket 941 x 681 x 1.96 4 ply with bar", products)[0].product_code).toBe("412");
  });
});

describe("lotBalance", () => {
  it("compares the lots with the line total in our units", () => {
    expect(lotBalance(500, [{ qty: 300 }, { qty: 200 }])).toBe(0);
    expect(lotBalance(2500, [{ qty: 2000 }])).toBe(500);
    expect(lotBalance(35.52, [{ qty: 17.76 }, { qty: 17.76 }])).toBe(0);
  });
});
