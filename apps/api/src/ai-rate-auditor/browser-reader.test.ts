import { beforeEach, describe, expect, it, vi } from "vitest";
import { safeHttp } from "./safe-http.js";
import { sberTunnelHost } from "./sber-browser-connection.js";
import {
  browserExecutablePath,
  browserRequestAllowed,
  renderBankDocument,
  renderBankPage
} from "./browser-reader.service.js";
vi.mock("./safe-http.js", () => ({ safeHttp: vi.fn() }));
describe("browser request restrictions", () => {
  it("only tunnels HTTPS to the approved Sber public origins", () => {
    expect(sberTunnelHost("digital.sber.ru:443")).toBe("digital.sber.ru");
    expect(sberTunnelHost("WWW.SBERBANK.COM:443")).toBe("www.sberbank.com");
    for (const host of [
      "online.sberbank.ru:443",
      "digital.sber.ru.other.example:443",
      "digital.sber.ru:80",
      "127.0.0.1:443",
      "999.999.999.999:443",
      "digital.sber.ru@localhost:443",
      "digital.sber.ru:443/path"
    ])
      expect(sberTunnelHost(host)).toBeNull();
  });
  it.each([
    ["file:///etc/passwd", "GET", "document"],
    ["ftp://example.org/file", "GET", "document"],
    ["https://example.org/submit", "POST", "xhr"],
    ["https://example.org:5432/db", "GET", "fetch"],
    ["https://user:password@example.org/", "GET", "document"],
    ["https://example.org/movie", "GET", "media"]
  ])("rejects unsafe or unnecessary request %s %s", (url, method, type) => {
    expect(browserRequestAllowed(url, method, type)).toBe(false);
  });
  it("permits public HTTP fetches for safeHttp DNS verification", () => {
    expect(browserRequestAllowed("https://example.org/app.js", "GET", "script")).toBe(true);
  });
});
const enabled = process.env.BROWSER_READER_TEST === "1" && !!browserExecutablePath();
describe.skipIf(!enabled)("isolated browser renderer", () => {
  beforeEach(() => {
    vi.mocked(safeHttp).mockReset();
  });
  it("executes client rendering while keeping every request behind safeHttp and blocking POST", async () => {
    vi.mocked(safeHttp).mockImplementation(async (url) => ({
      status: 200,
      url,
      headers: new Headers({ "content-type": "text/html; charset=utf-8" }),
      buffer: Buffer.from(
        `<html><body><div id="app"></div><script>document.getElementById('app').innerHTML='<h1>Вклад банковский</h1><a href="/deposit">Вклады</a><p>Ставка 16 процентов годовых</p>'; fetch('/write',{method:'POST'}).catch(()=>{});</script></body></html>`
      )
    }));
    const result = await renderBankPage("https://bank.example/");
    expect(result.html).toContain("<h1>Вклад банковский</h1>");
    expect(vi.mocked(safeHttp).mock.calls.every(([, options]) => options?.method === "GET")).toBe(
      true
    );
    expect(vi.mocked(safeHttp).mock.calls.some(([url]) => url.endsWith("/write"))).toBe(false);
  }, 30000);
  it("returns protected PDF bytes after JavaScript session clearance without opening a PDF viewer", async () => {
    const pdf = Buffer.from("%PDF-1.7\nrate table fixture");
    vi.mocked(safeHttp).mockImplementation(async (url, options) => {
      const cleared = options?.headers?.cookie?.includes("bankClearance=ready");
      return {
        status: 200,
        url,
        headers: new Headers({
          "content-type": "application/pdf",
          "content-disposition": "attachment; filename=tariff.pdf"
        }),
        buffer: cleared
          ? pdf
          : Buffer.from(
              "<!doctype html><html><script>document.cookie='bankClearance=ready; path=/'; setTimeout(()=>location.reload(),25);</script></html>"
            )
      };
    });
    const result = await renderBankDocument("https://bank.example/tariff.pdf");
    expect(result).toEqual({
      buffer: pdf,
      url: "https://bank.example/tariff.pdf",
      mimeType: "application/pdf"
    });
    expect(
      vi
        .mocked(safeHttp)
        .mock.calls.some(([, options]) => options?.headers?.cookie?.includes("bankClearance=ready"))
    ).toBe(true);
  }, 30000);
  it("lets the browser retain clearance cookies across safe HTTP redirects", async () => {
    const pdf = Buffer.from("%PDF-1.7\nfixture");
    vi.mocked(safeHttp).mockImplementation(async (url, options) =>
      options?.headers?.cookie?.includes("bankClearance=ready") &&
      options.headers.cookie.includes("bankSession=ready")
        ? {
            status: 200,
            url,
            headers: new Headers({ "content-type": "application/pdf" }),
            buffer: pdf
          }
        : {
            status: 302,
            url,
            headers: new Headers([
              ["location", "/tariff.pdf"],
              ["set-cookie", "bankClearance=ready; Path=/; Secure"],
              ["set-cookie", "bankSession=ready; Path=/; Secure"]
            ]),
            buffer: Buffer.alloc(0)
          }
    );
    expect((await renderBankDocument("https://bank.example/tariff.pdf")).buffer).toEqual(pdf);
    expect(
      vi.mocked(safeHttp).mock.calls.every(([, options]) => options?.followRedirects === false)
    ).toBe(true);
  }, 30000);
  it("captures a direct PDF response without browser execution", async () => {
    const pdf = Buffer.from("%PDF-1.7\nfixture");
    vi.mocked(safeHttp).mockResolvedValue({
      status: 200,
      url: "https://bank.example/tariff.pdf",
      headers: new Headers({ "content-type": "application/pdf" }),
      buffer: pdf
    });
    expect((await renderBankDocument("https://bank.example/tariff.pdf")).buffer).toEqual(pdf);
    expect(safeHttp).toHaveBeenCalledTimes(1);
  }, 30000);
  it("rejects main-document redirects outside the original bank", async () => {
    vi.mocked(safeHttp).mockResolvedValue({
      status: 200,
      url: "https://another.example/",
      headers: new Headers({ "content-type": "text/html; charset=utf-8" }),
      buffer: Buffer.from("<html>other bank</html>")
    });
    await expect(renderBankPage("https://bank.example/")).rejects.toThrow(
      "пределы официального сайта"
    );
  }, 30000);
});
