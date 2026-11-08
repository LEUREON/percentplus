import { describe, expect, it } from "vitest";
import {
  canonicalProductUrl,
  discoveryEvidence,
  confirmedClosure,
  emptyAutomationValues,
  inventoryPrompts,
  parseAutomationJson,
  normalizeProductName,
  nonProductCatalogOffer,
  publicationBlockers,
  sameBankHost
} from "./catalog-automation-policy.js";
import { parseEditorValues } from "../crm-catalog/product-editor.input.js";
import type { AiProductDraftResponse } from "@bank-scanner/contracts/product-editor";
import type { AiAuditVerdict } from "@bank-scanner/contracts/ai-rate-auditor";

describe("autonomous source and publication boundaries", () => {
  it("repairs duplicated PSB personal paths without rewriting other banks", () => {
    expect(canonicalProductUrl("https://www.psbank.ru/personal/personal/savingsaccount/impuls"))
      .toBe("https://www.psbank.ru/personal/savingsaccount/impuls");
    expect(canonicalProductUrl("https://psbank.ru/personal/personal/saving/stabilnyi-dokhod"))
      .toBe("https://psbank.ru/personal/saving/stabilnyi-dokhod");
    expect(canonicalProductUrl("https://bank.example/personal/personal/saving/test"))
      .toBe("https://bank.example/personal/personal/saving/test");
  });
  it("excludes an account bonus while retaining the account itself", () => {
    expect(
      nonProductCatalogOffer(
        "Накопительный спринт",
        "https://alfabank.ru/make-money/savings-account/alfa-sprint"
      )
    ).toBe(true);
    expect(
      nonProductCatalogOffer(
        "Накопительный Альфа-Счёт",
        "https://alfabank.ru/make-money/savings-account/alfa"
      )
    ).toBe(false);
  });
  it("excludes an insurance information page regardless of its link label", () => {
    const notice = "https://bank.example/privately/deposits/deposit_insurance";
    expect(nonProductCatalogOffer("Ваш вклад застрахован", notice)).toBe(true);
    expect(nonProductCatalogOffer("Вклад", notice)).toBe(true);
    expect(nonProductCatalogOffer("Ваш вклад застрахован", "https://bank.example/info/")).toBe(
      true
    );
    expect(
      nonProductCatalogOffer("Вклад с защитой", "https://bank.example/deposits/protected")
    ).toBe(false);
  });
  it("accepts short product names in official anchors while retaining URL binding", () => {
    const pages = [
      {
        text: "Каталог",
        links: [
          { url: "https://bank.example/deposits/turbo/", title: "Турбо" },
          { url: "https://bank.example/deposits/max/", title: "Абсолютный максимум +" }
        ]
      }
    ];
    expect(discoveryEvidence("Турбо", "https://bank.example/deposits/turbo", "Турбо", pages)).toBe(
      true
    );
    expect(
      discoveryEvidence(
        "Абсолютный максимум +",
        "https://bank.example/deposits/max",
        "Название",
        pages
      )
    ).toBe(true);
    expect(discoveryEvidence("Турбо", "https://bank.example/deposits/other", "Турбо", pages)).toBe(
      false
    );
    expect(
      discoveryEvidence("Сезонный", "https://bank.example/season", 'Вклад "Сезонный"', [
        { url: "https://bank.example/season", text: "Вклад «Сезонный»", links: [] }
      ])
    ).toBe(true);
  });
  it("maps Sber retail pages to the public catalog without trusting lookalike or login hosts", () => {
    expect(
      canonicalProductUrl(
        "https://www.sberbank.com/ru/person/contributions/deposits/nakopi?utm_source=catalog"
      )
    ).toBe("https://digital.sber.ru/ru/person/contributions/deposits/nakopi");
    expect(
      sameBankHost(
        "https://digital.sber.ru/ru/person/contributions/deposits",
        "https://www.sberbank.ru/"
      )
    ).toBe(true);
    for (const url of [
      "https://digital.sber.ru.other.example/deposits",
      "https://online.sberbank.ru/deposits",
      "https://digital.sber.ru:9443/deposits"
    ])
      expect(sameBankHost(url, "https://www.sberbank.ru/")).toBe(false);
  });
  it("accepts complete JSON wrappers from proxies and rejects incomplete responses", () => {
    expect(parseAutomationJson('```json\n{"products":[]}\n```')).toEqual({ products: [] });
    expect(parseAutomationJson('  {"checks":[]}  ')).toEqual({ checks: [] });
    expect(() => parseAutomationJson('explanation\n```json\n{"products":[]}\n```')).toThrow();
    expect(() => parseAutomationJson('```json\n{"products":[')).toThrow();
  });
  it("splits large catalogs into bounded prompts while retaining every link and text fragment", () => {
    const lines = Array.from(
      { length: 50 },
      (_, index) => `Строка ${index} уникального каталога со ставками.`
    );
    const links = Array.from({ length: 15 }, (_, index) => ({
      url: `https://bank.example/deposit/${index}`,
      title: `Вклад ${index}`
    }));
    const prompts = [
      ...inventoryPrompts([{ url: "https://bank.example", text: lines.join("\n"), links }], 1500)
    ];
    expect(prompts.length).toBeGreaterThan(1);
    expect(prompts.every((prompt) => prompt.length <= 1500)).toBe(true);
    const pages = prompts.flatMap((prompt) => JSON.parse(prompt).pages) as Array<{
      text: string;
      links: typeof links;
    }>;
    for (const line of lines) expect(pages.some((page) => page.text.includes(line))).toBe(true);
    for (const link of links)
      expect(pages.some((page) => page.links.some((item) => item.url === link.url))).toBe(true);
  });
  it("preserves meaningful query arguments but removes tracking and anchors", () => {
    expect(canonicalProductUrl("https://bank.example/deposit?term=180&utm_source=ad#rates")).toBe(
      "https://bank.example/deposit?term=180"
    );
    expect(() => canonicalProductUrl("https://user:secret@bank.example/deposit")).toThrow();
    expect(() => canonicalProductUrl("http://bank.example/deposit")).toThrow();
  });
  it("permits bank subdomains and rejects lookalike names", () => {
    expect(sameBankHost("https://docs.bank.example/tariff.pdf", "https://www.bank.example")).toBe(
      true
    );
    expect(sameBankHost("https://bank.example.evil.test/tariff", "https://bank.example")).toBe(
      false
    );
    expect(sameBankHost("https://evilbank.example/tariff", "https://bank.example")).toBe(false);
  });
  it("normalizes typography without merging distinct products", () => {
    expect(normalizeProductName(" Счёт «Доход» ")).toBe(normalizeProductName('Счет "Доход"'));
    expect(normalizeProductName("Доход плюс")).not.toBe(normalizeProductName("Доход"));
  });
  it("requires closure for the exact product with a grounded past effective date", () => {
    const quote = "Вклад «Доход» недоступен для открытия с 01.01.2020.";
    expect(confirmedClosure("Доход", quote, quote, "2020-01-01")).toBe(true);
    expect(confirmedClosure("Другой", quote, quote, "2020-01-01")).toBe(false);
    expect(confirmedClosure("Доход", quote, quote, "2020-02-01")).toBe(false);
    expect(
      confirmedClosure("Доход", quote, "Вклад Доход доступен для открытия", "2020-01-01")
    ).toBe(false);
    const future = "Вклад Доход недоступен для открытия с 01.01.2099.";
    expect(confirmedClosure("Доход", future, future, "2099-01-01")).toBe(false);
    expect(
      confirmedClosure(
        "Доход",
        "Страница не найдена, ошибка 404",
        "Страница не найдена, ошибка 404",
        "2020-01-01"
      )
    ).toBe(false);
  });
  it("does not archive similar names, one channel, temporary closures or invalid dates", () => {
    const variant = "Вклад «Доход плюс» недоступен для открытия с 01.01.2020.";
    expect(confirmedClosure("Доход", variant, variant, "2020-01-01")).toBe(false);
    const account = "Накопительный счёт «Доход» недоступен для открытия с 01.01.2020.";
    expect(confirmedClosure("Доход", account, account, "2020-01-01", "deposit")).toBe(false);
    expect(confirmedClosure("Доход", account, account, "2020-01-01", "savings_account")).toBe(true);
    const fragment = "Вклад «Доход» недоступен для открытия с 01.01.2020";
    expect(confirmedClosure("Доход", fragment, `${fragment} в офисах банка.`, "2020-01-01")).toBe(
      false
    );
    const temporary = `${fragment} временно.`;
    expect(confirmedClosure("Доход", fragment, temporary, "2020-01-01")).toBe(false);
    const impossible = fragment.replace("01.01.2020", "31.02.2020");
    expect(confirmedClosure("Доход", impossible, impossible, "2020-02-31")).toBe(false);
    const prose = "Приём новых вкладов «Доход» прекращён с 1 января 2020 года.";
    expect(confirmedClosure("Доход", prose, prose, "2020-01-01")).toBe(true);
    const otherDate = "Вклад «Доход» недоступен для открытия с 11 января 2020 года.";
    expect(confirmedClosure("Доход", otherDate, otherDate, "2020-01-01")).toBe(false);
  });
  it("creates a valid editor input with empty factual fields", () => {
    const values = emptyAutomationValues(
      "b46294ac-8996-4c29-a725-10143f5680b1",
      "Доход",
      "https://bank.example/deposit",
      "deposit"
    );
    expect(parseEditorValues(values).rates[0]?.ratePercent).toBeNull();
    expect(values.minAmountOnline).toBeNull();
  });
  it("blocks publication after failed independent verification", () => {
    const result: AiProductDraftResponse = {
      values: emptyAutomationValues(
        "b46294ac-8996-4c29-a725-10143f5680b1",
        "Доход",
        "https://bank.example/deposit",
        "deposit"
      ),
      warnings: [],
      evidence: ["basics", "payment", "operations", "closure"].map((section) => ({
        section,
        sourceId: "S1",
        quote: "Источник подтверждения"
      })),
      sources: [],
      styleExamples: []
    };
    const verdict = {
      status: "matched",
      comparisons: [
        { status: "matched", confidence: "high", comparable: true, evidenceVerified: true }
      ]
    } as AiAuditVerdict;
    expect(publicationBlockers(result, verdict)).toEqual([]);
    const atm = structuredClone(result);
    atm.values.rates[0]!.variantName = "В банкомате на 91 день";
    atm.values.rates[0]!.openingChannel = "branch";
    expect(publicationBlockers(atm, verdict)).toContain(
      "Укажите канал «Банкомат» для ставки с открытием через банкомат."
    );
    atm.values.rates[0]!.openingChannel = "atm";
    expect(publicationBlockers(atm, verdict)).toEqual([]);
    expect(
      publicationBlockers(
        {
          ...result,
          warnings: [
            "Страница прочитана после выполнения JavaScript в браузере.",
            "PDF получен после проверки доступа в браузере.",
            "Общий справочный документ пропущен: Типовой договор. Для проверки этого документа укажите его ссылку явно."
          ]
        },
        verdict
      )
    ).toEqual([]);
    expect(publicationBlockers(result, { ...verdict, comparisons: [] })).not.toEqual([]);
    expect(
      publicationBlockers({ ...result, warnings: ["Сумма не подтверждена"] }, verdict)
    ).toContain("Сумма не подтверждена");
    expect(publicationBlockers({ ...result, evidence: [] }, verdict)).toContain(
      "Не подтверждён раздел basics"
    );
  });
});
