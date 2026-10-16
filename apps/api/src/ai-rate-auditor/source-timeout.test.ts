import { afterEach, describe, expect, it, vi } from "vitest";
import { DocumentParserService } from "./document-parser.service.js";
import { AuditRequestError } from "./audit-request-error.js";
import { safeHttp } from "./safe-http.js";
vi.mock("./safe-http.js", () => ({ safeHttp: vi.fn() }));
afterEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
});
describe("source collection deadlines", () => {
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
