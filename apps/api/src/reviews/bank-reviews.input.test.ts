import { describe, expect, it } from "vitest";
import {
  parseBankReview,
  parseBankReviewUpdate,
  parseComment,
  parseReaction,
  parseReviewListQuery
} from "./bank-reviews.input.js";

const valid = {
  title: "  Удобно  ",
  body: "Да",
  productRating: 5,
  openingRating: 4,
  serviceRating: 3,
  digitalRating: 5,
  transparencyRating: 4
};
describe("public review inputs", () => {
  it("validates sorting and bounded page numbers", () => {
    expect(parseReviewListQuery(undefined, undefined)).toEqual({ sort: "newest" });
    for (const sort of ["newest", "positive", "negative", "most_rated"]) {
      expect(parseReviewListQuery(sort, "2")).toEqual({ sort, page: 2 });
    }
    for (const sort of ["unknown", ["newest"], "", null])
      expect(() => parseReviewListQuery(sort, "1")).toThrow();
    for (const page of ["0", "-1", "1.5", "1abc", "100001", ["1"], ""])
      expect(() => parseReviewListQuery("newest", page)).toThrow();
  });
  it("requires a version and rejects protected fields on customer update", () => {
    const update = { ...valid, updatedAt: "2026-09-23T18:00:00.000Z" };
    expect(parseBankReviewUpdate(update)).toMatchObject({
      body: "Да",
      updatedAt: update.updatedAt
    });
    expect(() => parseBankReviewUpdate(valid)).toThrow();
    expect(() => parseBankReviewUpdate({ ...update, updatedAt: "invalid" })).toThrow();
    expect(() => parseBankReviewUpdate({ ...update, status: "published" })).toThrow();
    expect(() => parseBankReviewUpdate({ ...update, customerId: "123" })).toThrow();
  });
  it("trims every text field and rejects invalid ratings", () => {
    expect(
      parseBankReview({
        ...valid,
        body: " Удобное приложение ",
        pros: " Понятные условия ",
        cons: " Долгое ожидание "
      })
    ).toMatchObject({
      title: "Удобно",
      body: "Удобное приложение",
      pros: "Понятные условия",
      cons: "Долгое ожидание"
    });
    expect(() => parseBankReview({ ...valid, transparencyRating: 6 })).toThrow();
    expect(() => parseBankReview({ ...valid, productRating: 1.5 })).toThrow();
  });
  it("accepts short comments and trims titles", () => {
    expect(parseBankReview(valid)).toMatchObject({ title: "Удобно", body: "Да" });
    expect(parseBankReview({ ...valid, title: "a".repeat(40) }).title).toHaveLength(40);
  });
  it.each([{ title: "a".repeat(41) }, { title: " " }, { body: " " }, { body: "a".repeat(10001) }])(
    "rejects invalid text %j",
    (fields) => {
      expect(() => parseBankReview({ ...valid, ...fields })).toThrow();
    }
  );
  it("validates replies and reactions", () => {
    expect(parseComment({ body: " Я " })).toEqual({ body: "Я" });
    expect(() => parseComment({ body: " " })).toThrow();
    expect(() => parseComment({ body: "Да", parentId: "wrong" })).toThrow();
    expect(parseReaction({ type: "none" })).toBe("none");
    expect(() => parseReaction({ type: "other" })).toThrow();
  });
});
