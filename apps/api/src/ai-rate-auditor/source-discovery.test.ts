import { afterEach, describe, expect, it, vi } from "vitest";
import {
  discoverLinks,
  discoverCatalogLinks,
  promptUrls,
  sourceLinkScore
} from "./source-discovery.js";
import { DocumentParserService } from "./document-parser.service.js";

it("finds the product tariff after a long list of unrelated links from the bank menu", async () => {
  const page = "https://bank.example/deposits/income";
  const tariff = "https://bank.example/income.pdf";
  const menu = Array.from(
    { length: 150 },
    (_, index) => `<a href="/menu/${index}">Тарифы</a>`
  ).join("");
  const links = discoverLinks(`<div>${menu}</div><a href="${tariff}">Тариф вклада Доход</a>`, page);
  const parser = new DocumentParserService();
  vi.spyOn(parser, "parseFromUrl").mockImplementation(async (url) => ({
    text: "Действующие правила и ставки по вкладу Доход.",
    format: url === page ? "html" : "pdf",
    rawBytesSize: 100,
    extractedLength: 44,
    tablesFound: 0,
    sourceUrl: url,
    links: url === page ? links : []
  }));
  const result = await parser.parseSources(page, "", "Вклад Доход", undefined, true);
  expect(result.incomplete).toBe(false);
  expect(result.sources?.map(({ url }) => url)).toEqual([page, tariff]);
});
import { safeHttp } from "./safe-http.js";
vi.mock("./safe-http.js", () => ({ safeHttp: vi.fn() }));
afterEach(() => vi.restoreAllMocks());
describe("official page discovery", () => {
  it("associates an opaque link with its own card heading and ignores metrics and campaign links", () => {
    const page = "https://bank.example/products";
    const html = `<main><article><h2>Вклад «Сезон»</h2><h3>До 15%</h3><h3>10 000 ₽</h3>
      <a href="/promo/deposits/prize">Участвует в акции</a>
      <a href="/public/p-184">Подробнее</a>
      <a href="https://login.bank.example/apply">Открыть вклад</a>
      </article><article><div class="product-card__title">Накопительный счёт «Копилка»</div>
      <a href="/public/acc-20">Подробнее</a></article></main>`;
    expect(discoverCatalogLinks(html, page)).toEqual(
      expect.arrayContaining([
        {
          url: "https://bank.example/public/p-184",
          title: "Вклад «Сезон»",
          productType: "deposit"
        },
        {
          url: "https://bank.example/public/acc-20",
          title: "Накопительный счёт «Копилка»",
          productType: "savings_account"
        }
      ])
    );
    expect(
      discoverCatalogLinks(html, page).find(({ url }) => url.endsWith("/prize"))
    ).not.toHaveProperty("productType");
    expect(
      discoverCatalogLinks(html, page).some(({ url }) => url.includes("login.bank.example"))
    ).toBe(false);
  });

  it("follows a tariff index and selects only documents under the requested product", async () => {
    const url = "https://bank.example/retail/deposits/income";
    const index = "https://bank.example/retail/deposits/tariffs/";
    const tariff = "https://bank.example/income.pdf";
    const pages = new Map([
      [url, `<h1>Вклад «Доход»</h1><a href="${index}">Тарифы и документы</a>`],
      [
        index,
        `<main><div><div class="docs-list-card__title">«Доход»</div>
        <a href="${tariff}">Тарифы</a></div><div><div class="docs-list-card__title">«Сезон»</div>
        <a href="/season.pdf">Тарифы</a></div></main>`
      ]
    ]);
    const parser = new DocumentParserService();
    const read = vi.spyOn(parser, "parseFromUrl").mockImplementation(async (sourceUrl) => {
      const html = pages.get(sourceUrl);
      return html
        ? { ...parser.parseHtml(html), sourceUrl, links: discoverLinks(html, sourceUrl) }
        : {
            ...parser.parseHtml("<p>Подробные условия вклада Доход</p>"),
            format: "pdf",
            sourceUrl
          };
    });
    const result = await parser.parseSources(url, "", "Вклад «Доход»", undefined, true);
    expect(result.incomplete).toBe(false);
    expect(read.mock.calls.map(([requested]) => requested)).toEqual([url, index, tariff]);
  });

  it("binds Sber's generic button to its own card and skips regional landing pages", () => {
    const catalog = "https://digital.sber.ru/ru/person/contributions/deposits";
    const html = `
      <main>
        <div>
          <div data-test-id="ZeroBlockTextWidget">Накопительный счёт</div>
          <div><a href="${catalog}/nakopi">Подробнее</a></div>
        </div>
        <a href="${catalog}/vklady-v-moskve">Вклады в Москве</a>
      </main>`;
    expect(discoverCatalogLinks(html, catalog)).toEqual([
      { url: `${catalog}/nakopi`, title: "Накопительный счёт" }
    ]);
  });

  it("reads Alfa Sprint as an account source without crawling its navigation", async () => {
    const account = "https://alfabank.ru/make-money/savings-account/alfa/";
    const sprint = "https://alfabank.ru/make-money/savings-account/alfa-sprint/";
    const html = `<main><a href="${sprint}">Накопительный спринт</a></main>`;
    const links = discoverLinks(html, account);
    expect(links).toEqual([{ url: sprint, title: "Накопительный спринт" }]);
    expect(discoverLinks(html, "https://alfabank.ru/make-money/deposits/")).toEqual([]);
    const parser = new DocumentParserService();
    const parse = vi.spyOn(parser, "parseFromUrl").mockImplementation(async (url) => ({
      text: "Условия Альфа-Счёта и накопительного спринта",
      format: "html",
      sourceUrl: url,
      rawBytesSize: 100,
      extractedLength: 43,
      tablesFound: 0,
      links: url === account ? links : [{ url: "https://alfabank.ru/other.pdf", title: "Тариф" }]
    }));
    expect(
      (await parser.parseSources(account, "", "Альфа-Счёт")).sources?.map((s) => s.url)
    ).toEqual([account, sprint]);
    expect(parse).toHaveBeenCalledTimes(2);
  });
  it("reads separately linked promotion terms from any official bank without following unrelated redirects", async () => {
    const page = "https://bank.example/savings";
    const terms = "https://bank.example/bonus";
    const links = discoverLinks(
      '<main><a href="/bonus">Правила получения надбавки</a><a href="https://other.example/promo">Условия акции</a></main>',
      page
    );
    expect(links).toEqual([{ url: terms, title: "Правила получения надбавки" }]);
    const parser = new DocumentParserService();
    const read = vi.spyOn(parser, "parseFromUrl").mockImplementation(async (url) => ({
      text: "Условия начисления процентов и надбавки накопительного счёта",
      format: "html",
      sourceUrl: url,
      rawBytesSize: 100,
      extractedLength: 60,
      tablesFound: 0,
      links: url === page ? links : []
    }));
    expect(
      (await parser.parseSources(page, "", "Накопительный счёт")).sources?.map(
        (source) => source.url
      )
    ).toEqual([page, terms]);
    expect(read).toHaveBeenCalledTimes(2);
  });
  it("accepts a tariff linked from Alfa's page but rejects an untrusted redirect", async () => {
    const page = "https://alfabank.ru/make-money/savings-account/alfa/";
    const tariff = "https://alfabank.servicecdn.ru/site-upload/cb/c0/2363/alfa_new_31102026.pdf";
    const parser = new DocumentParserService();
    const load = vi.spyOn(parser, "parseFromUrl").mockImplementation(async (url) => ({
      text: "Тариф накопительного Альфа-Счёта",
      format: url === tariff ? "pdf" : "html",
      sourceUrl: url,
      rawBytesSize: 100,
      extractedLength: 33,
      tablesFound: 0,
      links:
        url === page
          ? [
              { url: tariff, title: "Подробные условия Альфа-Счёта" },
              {
                url: "https://alfabank.ru/about/annual_report/riskinfo/",
                title: "Информация о процентных ставках по договорам банковского вклада"
              }
            ]
          : []
    }));
    const result = await parser.parseSources(page, "", "Накопительный Альфа-Счёт");
    expect(result.incomplete).toBe(false);
    expect(result.sources?.map(({ url }) => url)).toEqual([page, tariff]);
    const pdf = await load(tariff);
    load.mockResolvedValueOnce({ ...result.documents![0]!.document });
    load.mockResolvedValueOnce({
      ...pdf,
      sourceUrl: "https://alfabank.servicecdn.ru.other.example/other.pdf"
    });
    expect(await parser.parseSources(page, "", "Накопительный Альфа-Счёт")).toMatchObject({
      incomplete: true,
      sources: [{ status: "loaded" }, { status: "failed" }]
    });
  });
  it("defers generic banking contracts but reads them when explicitly requested for recovery", async () => {
    const contract = {
      url: "https://bank.example/contract.pdf",
      title: "Типовой Договор Комплексного Обслуживания физических лиц в АКБ «Банк»"
    };
    expect(sourceLinkScore(contract, "Сезонный")).toBeLessThanOrEqual(0);
    expect(
      sourceLinkScore(
        { url: "https://bank.example/form.pdf", title: "Завещательное распоряжение" },
        "Сезонный"
      )
    ).toBeLessThanOrEqual(0);
    expect(
      sourceLinkScore({ ...contract, title: `${contract.title} по вкладу Сезонный` }, "Сезонный")
    ).toBeGreaterThan(0);
    const parser = new DocumentParserService();
    vi.spyOn(parser, "parseFromUrl").mockImplementation(async (url) => ({
      text: "Условия продукта Сезонный со ставками и правилами выплаты процентов",
      format: url.endsWith(".pdf") ? "pdf" : "html",
      rawBytesSize: 100,
      extractedLength: 70,
      tablesFound: 0,
      links: url.endsWith(".pdf") ? [] : [contract]
    }));
    expect(
      (await parser.parseSources("https://bank.example/product", "", "Сезонный")).documents
    ).toHaveLength(1);
    expect(
      (await parser.parseSources("https://bank.example/product", contract.url, "Сезонный"))
        .documents
    ).toHaveLength(2);
  });
  it("discovers product navigation separately from tariff references", () => {
    const html =
      '<header><a href="/deposits">Вклады</a></header><main><a href="/deposits/profit">Доходный вклад</a><a href="javascript:alert(1)">Вклад</a></main>';
    expect(discoverCatalogLinks(html, "https://bank.example")).toEqual([
      { url: "https://bank.example/deposits", title: "Вклады" },
      { url: "https://bank.example/deposits/profit", title: "Доходный вклад" }
    ]);
    expect(discoverLinks(html, "https://bank.example")).toEqual([]);
  });
  it("keeps account conditions and skips regulatory indexes and unrelated risk reports", async () => {
    const productName = "Накопительный ВТБ-Счет";
    const conditions = {
      url: "https://bank.example/personal/account/conditions.pdf",
      title: "Условия по накопительному счету"
    };
    const disclosure = {
      url: "https://bank.example/ir/disclosure/regulation/",
      title: "Информация о процентных ставках по договорам банковского вклада с физическими лицами"
    };
    const risk = {
      url: "https://bank.example/reports/2021.pdf",
      title:
        "Информация о принимаемых рисках, процедурах их оценки, управления рисками и капиталом Группы ВТБ за 2021 год"
    };
    expect(sourceLinkScore(disclosure, productName)).toBeLessThanOrEqual(0);
    expect(sourceLinkScore(risk, productName)).toBeLessThanOrEqual(0);
    for (const title of [
      "Отчетность МСФО за 2021 год",
      "РСБУ за 2021 год",
      "Годовой отчет Банка ВТБ"
    ])
      expect(
        sourceLinkScore({ url: "https://bank.example/report.pdf", title }, productName)
      ).toBeLessThanOrEqual(0);
    expect(sourceLinkScore(conditions, productName)).toBeGreaterThan(0);
    expect(
      sourceLinkScore(
        {
          url: "https://bank.example/ir/current-rates.pdf",
          title: `Процентные ставки продукта «${productName}»`
        },
        productName
      )
    ).toBeGreaterThan(0);
    const parser = new DocumentParserService();
    vi.spyOn(parser, "parseFromUrl").mockImplementation(async (url) => ({
      text: "Полные условия: базовая ставка 8%, повышенная 14,2%, срок и ограничения",
      format: url.endsWith(".pdf") ? "pdf" : "html",
      rawBytesSize: 100,
      extractedLength: 70,
      tablesFound: 0,
      links: url.endsWith(".pdf") ? [] : [conditions, disclosure, risk]
    }));
    const doc = await parser.parseSources(
      "https://bank.example/personal/account/",
      "",
      productName
    );
    expect(doc.documents).toHaveLength(2);
    expect(doc.incomplete).toBe(false);
    expect(parser.parseFromUrl).toHaveBeenCalledTimes(2);
    expect(doc.text).toContain("8%, повышенная 14,2%, срок и ограничения");
    expect(
      doc.warnings?.filter((warning) => warning.includes("справочный документ пропущен"))
    ).toHaveLength(2);
    const explicit = await parser.parseSources(
      "https://bank.example/personal/account/",
      disclosure.url,
      productName
    );
    expect(explicit.sources?.some((source) => source.url === disclosure.url)).toBe(true);
  });
  it("does not mistake a shared bank acronym for the product name in package tariffs", async () => {
    const pack = {
      url: "https://bank.example/premium.pdf",
      title:
        "Тариф Банка ГПБ (АО) на предоставление физическим лицам Пакета услуг «Газпромбанк. Премиум» (действует с 01.10.2026)"
    };
    const rates = {
      url: "https://bank.example/rates.pdf",
      title: "Процентные ставки по накопительным счетам"
    };
    const passport = {
      url: "https://bank.example/passport.pdf",
      title: "Паспорт продукта «Банковский текущий счет «ГПБ-счет»»"
    };
    expect(sourceLinkScore(pack, "ГПБ-счет")).toBeLessThanOrEqual(0);
    expect(sourceLinkScore(rates, "ГПБ-счет")).toBeGreaterThan(0);
    expect(sourceLinkScore(passport, "ГПБ-счет")).toBeGreaterThan(0);
    expect(sourceLinkScore(pack, "Премиум")).toBeGreaterThan(0);
    const parser = new DocumentParserService();
    vi.spyOn(parser, "parseFromUrl").mockImplementation(async (url) => ({
      text: "Ставка 13% годовых по ГПБ-счету",
      format: url.endsWith(".pdf") ? "pdf" : "html",
      rawBytesSize: 100,
      extractedLength: 29,
      tablesFound: 0,
      links: url.endsWith(".pdf") ? [] : [pack, rates, passport]
    }));
    const result = await parser.parseSources("https://bank.example/account", "", "ГПБ-счет");
    expect(result.documents).toHaveLength(3);
    expect(result.incomplete).toBe(false);
    expect(result.sources?.some((source) => source.url === pack.url)).toBe(false);
    expect(result.warnings?.some((warning) => warning.includes(pack.title))).toBe(true);
    const explicit = await parser.parseSources(
      "https://bank.example/account",
      pack.url,
      "ГПБ-счет"
    );
    expect(explicit.sources?.some((source) => source.url === pack.url)).toBe(true);
  });
  it("skips unrelated general service PDFs but keeps product tariffs and explicit sources", async () => {
    const parser = new DocumentParserService();
    const product = {
      url: "https://bank.example/rates.pdf",
      title: "Процентные ставки по вкладу «Ключевой момент»"
    };
    const general = {
      url: "https://bank.example/general.pdf",
      title: "Правила комплексного банковского обслуживания физических лиц"
    };
    const pack = {
      url: "https://bank.example/package.pdf",
      title: "Тариф на предоставление физическим лицам Пакета услуг Премиум"
    };
    vi.spyOn(parser, "parseFromUrl").mockImplementation(async (url) => ({
      text: "Ставка 15% годовых",
      format: url.endsWith(".pdf") ? "pdf" : "html",
      rawBytesSize: 100,
      extractedLength: 20,
      tablesFound: 0,
      links: url.endsWith(".pdf") ? [] : [general, pack, product]
    }));
    const result = await parser.parseSources("https://bank.example/product", "", "Ключевой момент");
    expect(result.documents).toHaveLength(2);
    expect(parser.parseFromUrl).not.toHaveBeenCalledWith(general.url, expect.anything());
    expect(result.incomplete).toBe(false);
    expect(result.warnings?.filter((w) => w.includes("справочный документ пропущен"))).toHaveLength(
      2
    );
    const explicit = await parser.parseSources(
      "https://bank.example/product",
      general.url,
      "Ключевой момент"
    );
    expect(explicit.sources?.some((s) => s.url === general.url)).toBe(true);
    expect(sourceLinkScore(pack, "Премиум")).toBeGreaterThan(0);
  });
  it("resolves changing filenames and extensionless tariffs, excluding archives and unsafe protocols", () => {
    expect(
      discoverLinks(
        '<a href="/docs/renamed-2026.pdf">Тариф</a><a href="download?id=17#tariff">Процентные ставки</a><a href="/archive/old.pdf">Архив</a><a href="javascript:alert(1)">Тарифы</a>',
        "https://bank.example/deposits/"
      )
    ).toEqual([
      { url: "https://bank.example/docs/renamed-2026.pdf", title: "Тариф" },
      { url: "https://bank.example/deposits/download?id=17", title: "Процентные ставки" }
    ]);
  });
  it("excludes site-wide menus before the document limit and reads download-card titles", () => {
    const menu = Array.from(
      { length: 120 },
      (_, i) => `<a href="/business/tariff-${i}/">Тариф РКО</a>`
    ).join("");
    const html = `<header>${menu}</header><nav><a href="/private/tariffs/">Тарифы</a></nav><div role="navigation"><a href="/tariffs/">Тарифы</a></div><footer><a href="/all.pdf">Все тарифы</a></footer><form><a href="/consent.pdf">Согласие</a></form><section><div><span>Процентные ставки по накопительным счетам</span><a href="/renamed.pdf">Скачать 5MB</a></div><div><span>Паспорт продукта ГПБ-счёт</span><a href="/passport.pdf">Скачать</a></div></section>`;
    const links = discoverLinks(html, "https://bank.example/accounts/product/");
    expect(links).toHaveLength(2);
    expect(links[0]?.title).toContain("Процентные ставки");
    expect(links[1]?.title).toContain("Паспорт продукта");
    expect(sourceLinkScore(links[0]!, "ГПБ-счёт")).toBeGreaterThan(
      sourceLinkScore(
        { url: "https://bank.example/other.pdf", title: "Пример начисления" },
        "ГПБ-счёт"
      )
    );
  });
  it("does not borrow a neighbouring document title for a generic link", () => {
    const links = discoverLinks(
      '<div><p>Тарифы</p><a href="/a.pdf">Скачать</a><a href="/b.pdf">Скачать</a></div>',
      "https://bank.example/"
    );
    expect(links.map((l) => l.title)).toEqual(["Скачать", "Скачать"]);
  });
  it("ignores onboarding reference documents but retains product rules and closed accordions", () => {
    const links = discoverLinks(
      '<a href="/tax.pdf">налоговый резидент</a><a href="/sign.pdf">соглашения об использовании простой электронной подписи</a><details><summary>Документы</summary><a href="/rates.pdf">Тарифы накопительного счёта</a></details>',
      "https://bank.example/"
    );
    expect(links).toEqual([
      { url: "https://bank.example/rates.pdf", title: "Тарифы накопительного счёта" }
    ]);
  });
  it("reads links in prompt and strips markdown punctuation", () => {
    expect(
      promptUrls("Смотри [тариф](https://bank.example/rates). Ещё https://bank.example/rates#top")
    ).toEqual(["https://bank.example/rates"]);
  });
  it("resolves links relative to the actual redirect target", async () => {
    vi.mocked(safeHttp).mockResolvedValue({
      status: 200,
      headers: new Headers({ "content-type": "text/html" }),
      buffer: Buffer.from('<p>Тарифы банка</p><a href="new.pdf">Тариф</a>'),
      url: "https://bank.example/new/"
    });
    expect(
      (await new DocumentParserService().parseFromUrl("https://bank.example/old")).links?.[0]?.url
    ).toBe("https://bank.example/new/new.pdf");
  });
  it("visits fresh links each run and retains all source evidence", async () => {
    const parser = new DocumentParserService();
    vi.spyOn(parser, "parseFromUrl").mockImplementation(async (u) => ({
      text: u.endsWith(".pdf") ? "Базовая ставка 9%, надбавка 2 п.п." : "Официальная страница",
      format: u.endsWith(".pdf") ? "pdf" : "html",
      rawBytesSize: 100,
      extractedLength: 30,
      tablesFound: 0,
      sourceUrl: u,
      links: u.endsWith(".pdf")
        ? []
        : [{ url: "https://bank.example/new-name.pdf", title: "Тарифы вклада" }]
    }));
    const doc = await parser.parseSources("https://bank.example/product", "", "Вклад");
    expect(doc.sources).toHaveLength(2);
    expect(doc.documents?.[1]?.document.text).toContain("надбавка");
    expect(doc.incomplete).toBe(false);
  });
  it("does not follow external links automatically and never hides missing coverage", async () => {
    const parser = new DocumentParserService();
    vi.spyOn(parser, "parseFromUrl").mockResolvedValue({
      text: "Тарифы",
      format: "html",
      rawBytesSize: 100,
      extractedLength: 6,
      tablesFound: 0,
      links: [{ url: "https://foreign.example/file.pdf", title: "Ставки" }]
    });
    expect((await parser.parseSources("https://bank.example/", "", "Вклад")).incomplete).toBe(true);
    expect(parser.parseFromUrl).toHaveBeenCalledTimes(1);
  });
  it("accepts explicitly supplied external document URLs but records failures", async () => {
    const parser = new DocumentParserService();
    vi.spyOn(parser, "parseFromUrl").mockImplementation(async (u) => {
      if (u.includes("foreign")) throw new Error("HTTP 404");
      return {
        text: "Тарифы",
        format: "html",
        rawBytesSize: 100,
        extractedLength: 6,
        tablesFound: 0
      };
    });
    const doc = await parser.parseSources(
      "https://bank.example/",
      "https://foreign.example/tariff.pdf",
      "Вклад"
    );
    expect(doc.sources?.[1]).toMatchObject({ status: "failed", error: "HTTP 404" });
    expect(doc.incomplete).toBe(true);
  });
  it("associates document links with their product title despite indentation in the markup", () => {
    const html = `<div><p>«Оптимальный на 550 дней в долларах США»</p>
      <div>${" ".repeat(1000)}<a href="/upload/tariff.pdf">Тарифы</a>
      <a href="/upload/conditions.pdf">Условия вклада</a></div></div>`;
    expect(discoverLinks(html, "https://bank.example/deposits/tariffs/")).toMatchObject([
      { title: "«Оптимальный на 550 дней в долларах США» — Тарифы" },
      { title: "«Оптимальный на 550 дней в долларах США» — Условия вклада" }
    ]);
  });

  it("caps traversal and marks a partial crawl", async () => {
    const parser = new DocumentParserService();
    vi.spyOn(parser, "parseFromUrl").mockImplementation(async (u) => ({
      text: "Тарифы",
      format: "html",
      rawBytesSize: 100,
      extractedLength: 6,
      tablesFound: 0,
      links: Array.from({ length: 20 }, (_, i) => ({
        url: `https://bank.example/${i}.pdf`,
        title: "Тариф"
      })),
      sourceUrl: u
    }));
    expect((await parser.parseSources("https://bank.example/", "", "Вклад")).incomplete).toBe(true);
    expect(parser.parseFromUrl).toHaveBeenCalledTimes(8);
  });
});
