import { describe, expect, it } from "vitest";

import { depositTermDayRange } from "./catalog-term.js";

describe("deposit term matching", () => {
  it("treats 90 and 91 days as the same three-month term", () => {
    expect(depositTermDayRange(90)).toEqual({ fromDays: 76, toDays: 106 });
    expect(depositTermDayRange(91)).toEqual({ fromDays: 76, toDays: 106 });
  });

  it("matches a tariff range that is displayed as six months", () => {
    expect(depositTermDayRange(181)).toEqual({ fromDays: 168, toDays: 197 });
  });

  it("treats 365 and 367 days as the same twelve-month term", () => {
    expect(depositTermDayRange(365)).toEqual({ fromDays: 350, toDays: 379 });
    expect(depositTermDayRange(367)).toEqual({ fromDays: 350, toDays: 379 });
  });

  it("keeps genuinely day-based short terms exact", () => {
    expect(depositTermDayRange(14)).toEqual({ fromDays: 14, toDays: 14 });
  });
});
