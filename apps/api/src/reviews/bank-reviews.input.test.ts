import { describe, expect, it } from "vitest";

import { parseBankReview } from "./bank-reviews.input.js";

describe("bank review input", () => {
  it("trims a valid review", () => {
    expect(
      parseBankReview({
        body: "  Удобное приложение, вклад открыл быстро и без визита в офис.  ",
        cons: "  Не сразу нашёл историю операций. ",
        digitalRating: 5,
        openingRating: 5,
        productRating: 5,
        pros: "  Понятные условия и быстрое открытие. ",
        serviceRating: 4,
        title: "  Всё понятно  ",
        transparencyRating: 5
      })
    ).toEqual({
      body: "Удобное приложение, вклад открыл быстро и без визита в офис.",
      cons: "Не сразу нашёл историю операций.",
      digitalRating: 5,
      openingRating: 5,
      productRating: 5,
      pros: "Понятные условия и быстрое открытие.",
      serviceRating: 4,
      title: "Всё понятно",
      transparencyRating: 5
    });
  });

  it("rejects invalid rating and short text", () => {
    expect(() =>
      parseBankReview({
        body: "Коротко",
        digitalRating: 5,
        openingRating: 5,
        productRating: 5,
        serviceRating: 5,
        title: "Нет",
        transparencyRating: 6
      })
    ).toThrow();
  });
});
