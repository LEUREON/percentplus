import { describe, it, expect, vi, afterEach } from "vitest";
import { getBanks, getDeposits, type DepositFilters } from "./catalog";
afterEach(() => vi.unstubAllGlobals());
const filters: DepositFilters = {
  amount: "500000",
  currency: "RUB",
  sort: "rate_desc",
  termDays: "",
  termFromDays: "",
  termToDays: "",
  productType: "",
  openingChannel: "",
  bankSlugs: [],
  rateFrom: "",
  rateTo: "",
  autoRenewal: false,
  capitalization: false,
  earlyTerminationRule: "",
  interestPaymentFrequency: "",
  nonResident: false,
  partialWithdrawal: false,
  replenishment: false
};
describe("complete catalog pagination", () => {
  it("does not truncate more than 100 banks", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          items: Array.from({ length: 100 }, (_, i) => ({ slug: `bank-${i}` })),
          pageInfo: { hasNextPage: true, nextCursor: "100" }
        })
      )
      .mockResolvedValueOnce(
        Response.json({
          items: [{ slug: "bank-100" }],
          pageInfo: { hasNextPage: false, nextCursor: null }
        })
      );
    vi.stubGlobal("fetch", fetcher);
    expect(await getBanks()).toHaveLength(101);
    expect(fetcher.mock.calls[1]?.[0]).toContain("cursor=100");
  });
  it("loads 1250 products across all upstream pages", async () => {
    const fetcher = vi.fn().mockImplementation((url: string) => {
      const offset = Number(new URL(url).searchParams.get("cursor")) || 0;
      const end = Math.min(offset + 100, 1250);
      return Promise.resolve(
        Response.json({
          items: Array.from({ length: end - offset }, (_, i) => ({
            publicId: `offer-${offset + i}`,
            product: { productType: "deposit" },
            offer: {
              minAmount: "1000",
              matchedRate: "10",
              matchedTermDays: 90,
              capitalizationAvailable: false,
              includeCapitalizationInRate: false,
              rates: [
                {
                  conditionGroup: "base",
                  rateKind: "base",
                  nominalRate: "10",
                  effectiveRate: null,
                  termFromDays: 90,
                  termToDays: 90,
                  amountFrom: "1000",
                  amountTo: null
                }
              ]
            }
          })),
          pageInfo: { hasNextPage: end < 1250, nextCursor: end < 1250 ? String(end) : null }
        })
      );
    });
    vi.stubGlobal("fetch", fetcher);
    expect((await getDeposits(filters))?.items).toHaveLength(1250);
    expect(fetcher).toHaveBeenCalledTimes(13);
  });
  it("refuses partial or looping pages rather than silently presenting an incomplete catalog", async () => {
    for (const nextCursor of [null, "same"]) {
      vi.stubGlobal(
        "fetch",
        vi
          .fn()
          .mockResolvedValue(
            Response.json({ items: [], pageInfo: { hasNextPage: true, nextCursor } })
          )
      );
      expect(await getDeposits(filters)).toBeNull();
      expect(await getBanks()).toEqual([]);
    }
  });
});
