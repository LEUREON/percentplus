import { describe, it, expect } from "vitest";
import { matchesBankSearch, normalizeBankSearch } from "./bank-aliases";
describe("precise bank and product name searches", () => {
  it("recognizes aliases for the shorter directory slugs as well as canonical slugs", () => {
    for (const slug of ["gpb", "gazprombank"])
      for (const query of ["гпб", "gazprom", "ГАЗПРОМ"])
        expect(matchesBankSearch({ slug, name: "Газпромбанк" }, query)).toBe(true);
    expect(matchesBankSearch({ slug: "alfa", name: "Альфа" }, "alfabank")).toBe(true);
  });
  it("does not ignore unmatched words just because a query contains a bank alias", () => {
    const bank = { slug: "vtb", name: "ВТБ" };
    expect(matchesBankSearch(bank, "втб вклад без подписки")).toBe(false);
    expect(matchesBankSearch(bank, "несуществующийвтб")).toBe(false);
    expect(matchesBankSearch(bank, "банк втб")).toBe(true);
  });
  it("handles Russian spelling variants, whitespace and nonbreaking hyphens consistently", () => {
    expect(normalizeBankSearch("  Накопительный   СЧЁТ ")).toBe("накопительный счет");
    expect(matchesBankSearch({ slug: "t-bank", name: "Т-Банк" }, "т‑банк")).toBe(true);
  });
});
