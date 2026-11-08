import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentParserService } from "./document-parser.service.js";
import { AuditRequestError } from "./audit-request-error.js";
import { safeHttp } from "./safe-http.js";
import {
  browserExecutablePath,
  renderBankDocument,
  renderBankPage
} from "./browser-reader.service.js";
vi.mock("./safe-http.js", () => ({ safeHttp: vi.fn() }));
vi.mock("./browser-reader.service.js", () => ({
  browserExecutablePath: vi.fn(),
  renderBankDocument: vi.fn(),
  renderBankPage: vi.fn()
}));
afterEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
});
describe("source collection deadlines", () => {
  it.each([200, 302])(
    "uses a directly cited external PDF only when the exact URL delivers it (%s)",
    async (status) => {
      const url = "https://bank.example/deposits/income";
      const external = "https://files.example/bank/tariff.pdf";
      const parser = new DocumentParserService();
      const parse = parser.parseFromBuffer.bind(parser);
      vi.spyOn(parser, "parseFromBuffer").mockImplementation(
        async (buffer, mime, filename, signal) =>
          buffer.toString().startsWith("%PDF")
            ? {
                text: "Ставки по вкладу 15 процентов",
                format: "pdf",
                extractedLength: 28,
                rawBytesSize: 10,
                tablesFound: 0
              }
            : parse(buffer, mime, filename, signal)
      );
      vi.mocked(safeHttp)
        .mockResolvedValueOnce({
          status: 200,
          url,
          headers: new Headers({ "content-type": "text/html" }),
          buffer: Buffer.from(
            `<h1>Вклад «Доход»</h1><a href="${external}">Подробные условия вклада</a>`
          )
        })
        .mockResolvedValueOnce({
          status,
          url: external,
          headers: new Headers({
            location: "https://another.example/file.pdf",
            "content-type": "application/pdf"
          }),
          buffer: Buffer.from("%PDF-test")
        });
      const result = await parser.parseSources(url, "", "Вклад «Доход»", undefined, true);
      expect(result.incomplete).toBe(status !== 200);
      expect(result.sources?.at(-1)).toMatchObject({
        url: external,
        status: status === 200 ? "loaded" : "failed"
      });
      expect(safeHttp).toHaveBeenLastCalledWith(
        external,
        expect.objectContaining({ followRedirects: false })
      );
      expect(safeHttp).toHaveBeenCalledTimes(2);
    }
  );

  it("uses a complete product page from the current attempt and fetches its linked tariff", async () => {
    const parser = new DocumentParserService();
    const url = "https://bank.example/deposits/income";
    const tariff = "https://bank.example/tariff.pdf";
    const text = "Срок и ставки по действующему вкладу";
    const page = {
      text,
      format: "html" as const,
      sourceUrl: url,
      extractedLength: text.length,
      tablesFound: 0,
      rawBytesSize: 100,
      links: [{ url: tariff, title: "Официальный тариф вклада" }]
    };
    const load = vi.spyOn(parser, "parseFromUrl").mockResolvedValue({
      ...page,
      format: "pdf",
      sourceUrl: tariff,
      links: []
    });
    const result = await parser.parseSources(url, "", "Вклад", undefined, true, page);
    expect(result.incomplete).toBe(false);
    expect(result.sources?.map((source) => source.url)).toEqual([url, tariff]);
    expect(load.mock.calls.map(([requested]) => requested)).toEqual([tariff]);
  });

  it("treats Sber's HTTP 200 access page as a failed source until browser content is available", async () => {
    const url = "https://digital.sber.ru/ru/person/contributions/deposits/nakopi";
    const blocked =
      "<html><body>Возникла проблема при открытии сайта Сбербанка в этом браузере.</body></html>";
    vi.mocked(safeHttp).mockResolvedValue({
      status: 200,
      url,
      headers: new Headers({ "content-type": "text/html" }),
      buffer: Buffer.from(blocked)
    });
    const parser = new DocumentParserService();
    expect(await parser.parseFromUrl(url)).toMatchObject({ incomplete: true });
    vi.mocked(browserExecutablePath).mockReturnValue("/test/chromium");
    vi.mocked(renderBankPage).mockResolvedValueOnce({ url, html: blocked });
    expect(await parser.parseFromUrl(url)).toMatchObject({ incomplete: true });
    vi.mocked(renderBankPage).mockResolvedValueOnce({
      url,
      html: `<h1>Накопительный счёт</h1><p>${"Условия и начисление процентов. ".repeat(5)}</p><h3>Документы и ссылки</h3><div data-test-id="DocumentsList"><a href="/terms.pdf">Условия счёта</a></div>`
    });
    const doc = await parser.parseFromUrl(url);
    expect(doc.incomplete).toBeUndefined();
    expect(doc.links).toEqual([
      { url: "https://digital.sber.ru/terms.pdf", title: "Условия счёта" }
    ]);
  });

  it("keeps Sber's source incomplete when its document popup URL changes before the list loads", async () => {
    vi.mocked(browserExecutablePath).mockReturnValue("/test/chromium");
    const url = "https://digital.sber.ru/ru/person/contributions/deposits/nakopi";
    vi.mocked(renderBankPage).mockResolvedValue({
      url: `${url}?popup=usloviya`,
      html: `<h1>Накопительный счёт</h1><p>${"Условия и начисление процентов. ".repeat(45)}</p><h3>Документы и ссылки</h3>`
    });
    expect(await new DocumentParserService().parseFromUrl(url)).toMatchObject({
      incomplete: true,
      retryableAccess: true,
      warnings: expect.arrayContaining([expect.stringContaining("не загрузил список документов")])
    });
  });
  it("reads an HTML challenge at a PDF URL through the document reader", async () => {
    vi.mocked(browserExecutablePath).mockReturnValue("/test/chromium");
    vi.mocked(safeHttp).mockResolvedValue({
      status: 200,
      headers: new Headers({ "content-type": "text/html" }),
      buffer: Buffer.from("<!DOCTYPE html><html>Checking your browser</html>")
    });
    const buffer = Buffer.from("%PDF-test");
    vi.mocked(renderBankDocument).mockResolvedValue({
      buffer,
      url: "https://bank.example/tariff.pdf",
      mimeType: "application/pdf"
    });
    const parser = new DocumentParserService();
    const parse = vi.spyOn(parser, "parseFromBuffer").mockResolvedValue({
      text: "Ставка 16% годовых",
      format: "pdf",
      rawBytesSize: buffer.length,
      extractedLength: 18,
      tablesFound: 0
    });
    const doc = await parser.parseFromUrl("https://bank.example/tariff.pdf");
    expect(renderBankDocument).toHaveBeenCalledOnce();
    expect(parse.mock.calls[0]?.[0]).toBe(buffer);
    expect(doc.sourceUrl).toBe("https://bank.example/tariff.pdf");
    expect(doc.text).toContain("16%");
    expect(renderBankPage).not.toHaveBeenCalled();
  });
  it("uses only the linked Sber FAQ answer as evidence of eligible purchases", async () => {
    vi.mocked(browserExecutablePath).mockReturnValue("/test/chromium");
    const url = "https://digital.sber.ru/ru/person/help/debet_cards_faq/7882?question=59092";
    const question = "<p>Какие покупки не&nbsp;учитываются при анализе активности?</p>";
    const parser = new DocumentParserService();
    vi.mocked(renderBankPage).mockResolvedValueOnce({
      url,
      html: `<h1>Справка о картах</h1>${question}`
    });
    expect(await parser.parseFromUrl(url)).toMatchObject({
      incomplete: true,
      retryableAccess: true
    });
    vi.mocked(renderBankPage).mockResolvedValueOnce({
      url,
      html: `<h1>Справка о картах</h1>${question}<p>Исключаются операции снятия денег и обмена валюты.</p><p>Был ли ответ полезен?</p><p>Код безопасности карты</p>`
    });
    const parsed = await parser.parseFromUrl(url);
    expect(parsed.incomplete).toBeUndefined();
    expect(parsed.text).toContain("обмена валюты");
    expect(parsed.text).not.toMatch(/справка|код безопасности/i);
  });
  it("explains the access challenge instead of reporting a corrupt PDF", async () => {
    vi.mocked(safeHttp).mockResolvedValue({
      status: 200,
      headers: new Headers({ "content-type": "text/html" }),
      buffer: Buffer.from("<html>Checking your browser</html>")
    });
    await expect(
      new DocumentParserService().parseFromUrl("https://bank.example/tariff.pdf")
    ).rejects.toThrow("Вместо PDF банк вернул страницу проверки доступа");
  });
  it("recovers a browser challenge through the bounded reader", async () => {
    vi.mocked(browserExecutablePath).mockReturnValue("/test/chromium");
    vi.mocked(safeHttp).mockResolvedValue({
      status: 403,
      headers: new Headers(),
      buffer: Buffer.from("challenge")
    });
    vi.mocked(renderBankPage).mockResolvedValue({
      url: "https://bank.example/product",
      html: `<h1>Доходный вклад</h1><p>${"Условия вклада и ставка 16% годовых. ".repeat(5)}</p>`
    });
    const doc = await new DocumentParserService().parseFromUrl("https://bank.example/product");
    expect(doc.text).toContain("16% годовых");
    expect(doc.incomplete).toBeUndefined();
    expect(renderBankPage).toHaveBeenCalledOnce();
  });
  it.each([403, 429])(
    "records an HTTP %s refusal in the source and report diagnostics",
    async (status) => {
      vi.mocked(safeHttp).mockResolvedValue({
        status,
        headers: new Headers(),
        buffer: Buffer.from("upstream response")
      });
      await expect(
        new DocumentParserService().parseSources("https://bank.example/product", "", "Счёт")
      ).rejects.toMatchObject({
        message: expect.stringContaining(`HTTP ${status}`),
        diagnostics: { stage: "sources", code: `HTTP_${status}` },
        sources: [{ status: "failed", diagnostics: { code: `HTTP_${status}` } }]
      });
      expect(safeHttp).toHaveBeenCalledTimes(1);
    }
  );
  it("bounds the whole crawl and marks collected evidence incomplete", async () => {
    vi.useFakeTimers();
    vi.mocked(safeHttp)
      .mockImplementationOnce(async () => {
        await new Promise((resolve) => setTimeout(resolve, 35000));
        return {
          status: 200,
          headers: new Headers({ "content-type": "text/html" }),
          buffer: Buffer.from(
            "<p>Ставка 15% годовых</p>" +
              [1, 2, 3, 4].map((i) => `<a href="/${i}.pdf">Тариф вклада ${i}</a>`).join("")
          )
        };
      })
      .mockImplementation(async (_url, options) => {
        await new Promise((resolve) => setTimeout(resolve, options!.timeoutMs!));
        throw new AuditRequestError("Истекло время ожидания ответа сервера", {
          code: "REQUEST_TIMEOUT",
          networkPhase: "headers",
          timeoutMs: options!.timeoutMs!
        });
      });
    const pending = new DocumentParserService().parseSources(
      "https://bank.example/product",
      "",
      "Вклад"
    );
    await vi.runAllTimersAsync();
    const doc = await pending;
    expect(doc.incomplete).toBe(true);
    expect(doc.documents).toHaveLength(1);
    expect(doc.sources).toHaveLength(4);
    expect(doc.sources?.[1]).toMatchObject({
      status: "failed",
      durationMs: 40000,
      diagnostics: { code: "REQUEST_TIMEOUT" }
    });
    expect(doc.warnings?.join(" ")).toContain("120 с");
    expect(doc.warnings?.join(" ")).not.toContain("лимит 8 источников");
    expect(vi.mocked(safeHttp).mock.calls.map((call) => call[1]!.timeoutMs)).toEqual([
      40000, 40000, 40000, 5000
    ]);
  });
  it("retains the failed source URL and structured cause when no document was loaded", async () => {
    vi.mocked(safeHttp).mockRejectedValue(
      new AuditRequestError("Соединение не установлено", {
        code: "UND_ERR_CONNECT_TIMEOUT",
        networkPhase: "connect",
        timeoutMs: 40000
      })
    );
    await expect(
      new DocumentParserService().parseSources("https://bank.example/product", "", "Вклад")
    ).rejects.toMatchObject({
      message: "Загрузка источников: Соединение не установлено",
      diagnostics: { stage: "sources", code: "UND_ERR_CONNECT_TIMEOUT", networkPhase: "connect" },
      sources: [{ url: "https://bank.example/product", status: "failed" }]
    });
    expect(safeHttp).toHaveBeenCalledTimes(1);
  });
});
