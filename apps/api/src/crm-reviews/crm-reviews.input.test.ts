import { describe, expect, it } from "vitest";
import { parseReviewUpdate } from "./crm-reviews.input.js";

const valid = { title: "  Good review  ", body: "Full review text with enough characters for validation.",
  pros: "", cons: null, openingRating: 5, productRating: 4, serviceRating: 3, digitalRating: 2,
  transparencyRating: 1, updatedAt: "2026-09-23T12:00:00.000Z" };
describe("CRM review editing", () => {
  it("normalizes text and clears optional fields", () => {
    const value = parseReviewUpdate(valid);
    expect(value.title).toBe("Good review");
    expect(value.pros).toBeUndefined();
    expect(value.cons).toBeUndefined();
  });
  it.each([
    { updatedAt: undefined }, { updatedAt: "invalid" }, { status: "published" }, { customerId: "123" },
    { title: " " }, { title: "a".repeat(41) }, { body: " " }, { body: "a".repeat(10001) }, { pros: "ab" }, { serviceRating: 6 }, { productRating: 1.5 }
  ])("rejects invalid or protected fields: %j", fields => {
    expect(() => parseReviewUpdate({ ...valid, ...fields })).toThrow();
  });
});
