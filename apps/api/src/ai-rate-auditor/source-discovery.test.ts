import { afterEach, describe, expect, it, vi } from "vitest";
import { discoverLinks, promptUrls, sourceLinkScore } from "./source-discovery.js";
import { DocumentParserService } from "./document-parser.service.js";
import { safeHttp } from "./safe-http.js";
vi.mock("./safe-http.js", () => ({ safeHttp: vi.fn() }));
afterEach(() => vi.restoreAllMocks());
describe("official page discovery", () => {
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
