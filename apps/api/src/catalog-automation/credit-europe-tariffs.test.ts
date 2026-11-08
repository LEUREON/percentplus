import { describe, expect, it, vi } from "vitest";
import type { ParsedDocumentResult } from "../ai-rate-auditor/document-parser.service.js";
import { DRAFT_RATE_TEMPLATE } from "../ai-rate-auditor/product-draft-prompt.js";
import { emptyAutomationValues } from "./catalog-automation-policy.js";
import { rateMatrixBlockers } from "./catalog-automation-rate-matrix.js";
import { creditEuropeNames, readCreditEuropeTariffs } from "./credit-europe-tariffs.js";
import {
  creditDocuments,
  creditFile,
  creditIndex,
  creditProduct
} from "./fixtures/credit-europe.js";

function parserFor(documents: Map<string, ParsedDocumentResult>) {
  return {
    parseFromUrl: vi.fn(async (address: string) => {
      const document = documents.get(address);
      if (!document) throw new Error("Не найден документ");
      return document;
    })
  };
}
const signal = new AbortController().signal;
const today = "2026-11-08";

describe("official Credit Europe deposit scopes", () => {
  it("matches six RUB terms to their own tariff and conditions without loading USD documents", async () => {
    const parser = parserFor(creditDocuments());
    const doc = await readCreditEuropeTariffs(
      parser,
      creditProduct,
      "RUB",
      signal,
      undefined,
      today
    );
    const rates = doc.tariffScope!.rates;
    expect(rates.map(({ termDays }) => termDays)).toEqual([91, 181, 368, 550, 730, 1098]);
    expect(doc.sources).toHaveLength(11);
    expect(parser.parseFromUrl.mock.calls.some(([url]) => url.includes("usd"))).toBe(false);
    expect(rates.at(-1)?.earlyClosure).toEqual({ rates: [0.01, 4, 4.75], days: [368, 369, 730] });

    const values = emptyAutomationValues("bank", creditEuropeNames.RUB, creditProduct, "deposit");
    values.rates = rates.map(({ termDays, minimum, ratePercent }) => ({
      ...DRAFT_RATE_TEMPLATE,
      id: String(termDays),
      termMode: "exact",
      termFromDays: termDays,
      amountFrom: minimum,
      ratePercent
    }));
    const evidence = rates.flatMap(({ termDays, sourceId, termsSourceId }) =>
      [sourceId, termsSourceId].map((id) => ({
        section: `rates:${termDays}`,
        sourceId: id,
        quote: ""
      }))
    );
    expect(rateMatrixBlockers(values, doc, evidence)).toEqual([
      expect.stringContaining("1098 дн.: перенесите")
    ]);
    values.earlyClosure.kind = "custom";
    values.rates.at(-1)!.conditions = [
      {
        id: "closure",
        title: "Досрочное закрытие",
        description:
          "До 368 дней включительно — 0,01%; с 369 по 730 день — 4%; с 731 по 1097 день — 4,75%."
      }
    ];
    expect(rateMatrixBlockers(values, doc, evidence)).toEqual([]);
    expect(rateMatrixBlockers(values, doc, evidence.slice(1))).toEqual([
      expect.stringContaining("91 дн.: нужны цитаты именно")
    ]);
    expect(rateMatrixBlockers({ ...values, currencyCode: "USD" }, doc, evidence)).toEqual([
      expect.stringContaining("только по вкладу в RUB")
    ]);
  });

  it("reports the USD 550-day disagreement even when every published rate agrees", async () => {
    const parser = parserFor(creditDocuments());
    await expect(
      readCreditEuropeTariffs(parser, creditProduct, "USD", signal, undefined, today)
    ).rejects.toThrow("USD, 550 дн.: минимум 3000 USD в тарифе и 1000 USD в условиях банка");
    expect(parser.parseFromUrl.mock.calls.some(([url]) => url === creditFile("passport"))).toBe(
      true
    );
    const matching = parserFor(creditDocuments("", 1000));
    const result = await readCreditEuropeTariffs(
      matching,
      creditProduct,
      "USD",
      signal,
      undefined,
      today
    );
    expect(result.tariffScope?.rates).toHaveLength(6);
    expect(result.tariffScope?.rates.every(({ minimum }) => minimum === 1000)).toBe(true);
  });

  it("follows a renamed document from its official heading", async () => {
    const documents = creditDocuments();
    const original = creditFile("optimal91");
    const replacement = creditFile("new-name-2026");
    documents.set(replacement, { ...documents.get(original)!, sourceUrl: replacement });
    documents.delete(original);
    const link = documents.get(creditIndex)!.links!.find(({ url }) => url === original)!;
    link.url = replacement;
    const doc = await readCreditEuropeTariffs(
      parserFor(documents),
      creditProduct,
      "RUB",
      signal,
      undefined,
      today
    );
    expect(doc.sources?.find(({ id }) => id === doc.tariffScope?.rates[0]?.sourceId)?.url).toBe(
      replacement
    );
  });

  it("reports a missing scoped document and rejects a mismatched PDF instead of using the storefront", async () => {
    const documents = creditDocuments();
    documents.delete(creditFile("optimal181_rub_usloviya"));
    const parser = parserFor(documents);
    await expect(
      readCreditEuropeTariffs(parser, creditProduct, "RUB", signal, undefined, today)
    ).rejects.toThrow("RUB, 181 дн.: Не найден документ");
    const wrong = creditDocuments();
    const original = creditFile("optimal181");
    wrong.set(original, { ...wrong.get(creditFile("optimal181_usd"))!, sourceUrl: original });
    await expect(
      readCreditEuropeTariffs(parserFor(wrong), creditProduct, "RUB", signal, undefined, today)
    ).rejects.toThrow("RUB, «Оптимальный на 181 день»: В тарифе не подтверждены");
  });
});
