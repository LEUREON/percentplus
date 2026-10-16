import { describe, expect, it } from "vitest";
import {
  groupProductRates,
  normalizeProductEditorValues,
  rateSectionTitles
} from "./product-editor.js";
import type { ProductEditorValues, ProductRateRow } from "./product-editor.js";

const row = (id: string, sectionTitle?: string) =>
  ({
    id,
    ...(sectionTitle === undefined ? {} : { sectionTitle }),
    rateKind: "base",
    conditions: []
  }) as unknown as ProductRateRow;

describe("rate sections", () => {
  it("preserves editorial order and accepts old products without headings", () => {
    const rows = [row("b"), row("a")];
    expect(groupProductRates(rows)).toEqual([{ id: "b", title: "", rows }]);
  });
  it("starts a new section even when the preceding section has an odd number of rows", () => {
    const rows = [
      row("a", " Для всех клиентов "),
      row("b"),
      row("c"),
      row("d", "С подпиской Only"),
      row("e")
    ];
    expect(groupProductRates(rows).map((g) => [g.title, g.rows.map((r) => r.id)])).toEqual([
      ["Для всех клиентов", ["a", "b", "c"]],
      ["С подпиской Only", ["d", "e"]]
    ]);
    expect(rateSectionTitles(rows).get("e")).toBe("С подпиской Only");
  });
  it("keeps the section heading if its first rate is excluded by filters and hides empty sections", () => {
    const rows = [row("a", "Общие"), row("b"), row("c", "Only"), row("d")];
    expect(groupProductRates(rows, [rows[3]!])).toEqual([
      { id: "c", title: "Only", rows: [rows[3]] }
    ]);
  });
  it("keeps equal named sections separate and ignores empty titles", () => {
    const rows = [row("a", "Only"), row("b", " "), row("c", "Only")];
    expect(groupProductRates(rows)).toHaveLength(2);
  });
  it("does not create conditions when normalizing section headings", () => {
    const values = {
      rates: [row("a", "Для всех клиентов")],
      productType: "savings_account",
      conditions: { enabled: false, items: [] }
    } as unknown as ProductEditorValues;
    const normalized = normalizeProductEditorValues(values);
    expect(normalized.rates[0]?.sectionTitle).toBe("Для всех клиентов");
    expect(normalized.rates[0]?.conditions).toEqual([]);
  });
});
