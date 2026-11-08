import { existsSync } from "node:fs";
import { chromium, type Page, type Route } from "playwright-core";
import { safeHttp } from "./safe-http.js";
import { sourceHttpUrl } from "./ai-rate-auditor.input.js";
import {
  isSberCardPurchaseFaq,
  isSberProductLink,
  isSberPublicBrowserPage,
  isSberPublicUrl,
  SBER_CATALOG_URL,
  SBER_CARD_PURCHASE_FAQ,
  SBER_SAVINGS_ACCOUNT_URL
} from "./sber-public-sources.js";
import { openSberBrowserConnection } from "./sber-browser-connection.js";

const MAX_REQUESTS = 100;
const MAX_BYTES = 20_000_000;
const MAX_HTML_BYTES = 5_000_000;
let rendering = false;

export function browserExecutablePath(): string | undefined {
  if (process.env.SOURCE_BROWSER_ENABLED === "false") return undefined;
  const candidates = [
    process.env.SOURCE_BROWSER_EXECUTABLE,
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  ];
  return candidates.find((path): path is string => !!path && existsSync(path));
}

export function browserRequestAllowed(url: string, method: string, resourceType: string): boolean {
  if (
    method !== "GET" ||
    !["document", "script", "stylesheet", "xhr", "fetch", "other"].includes(resourceType)
  )
    return false;
  try {
    const parsed = sourceHttpUrl(url);
    return !parsed.port || ["80", "443"].includes(parsed.port);
  } catch {
    return false;
  }
}

type RenderedDocument = { buffer: Buffer; url: string; mimeType: string };
type RenderedSource = { html: string; url: string } | RenderedDocument;

async function revealSberTerms(page: Page) {
  if (!isSberProductLink(new URL(page.url()))) return;
  const terms = page.getByRole("button", { name: "Подробные условия", exact: true }).first();
  await terms.waitFor({ state: "visible", timeout: 11000 }).catch(() => undefined);
  if (await terms.isVisible()) await terms.click({ timeout: 4500 }).catch(() => undefined);
  const heading = page.getByRole("heading", { name: "Документы и ссылки", exact: true }).first();
  if (await heading.isVisible()) {
    await heading.scrollIntoViewIfNeeded({ timeout: 3500 }).catch(() => undefined);
    await page
      .locator('[data-test-id="DocumentsList"] a[href]')
      .first()
      .waitFor({ state: "attached", timeout: 5000 })
      .catch(() => undefined);
  }
}

export async function renderBankPage(
  url: string,
  signal?: AbortSignal
): Promise<{ html: string; url: string }> {
  const result = await renderBankSource(url, signal, false);
  if (!("html" in result)) throw new Error("Вместо веб-страницы источник вернул PDF.");
  return result;
}

export async function renderBankDocument(
  url: string,
  signal?: AbortSignal
): Promise<RenderedDocument> {
  const result = await renderBankSource(url, signal, true);
  if (!("buffer" in result)) throw new Error("Источник продолжает возвращать HTML вместо PDF.");
  return result;
}

// Each render uses a fresh profile. Requests are pinned either by safeHttp or by the
// restricted Sber tunnel, which lets Chromium negotiate TLS for public pages.
async function renderBankSource(
  url: string,
  externalSignal: AbortSignal | undefined,
  documentOnly: boolean
): Promise<RenderedSource> {
  const target = sourceHttpUrl(url);
  const executablePath = browserExecutablePath();
  if (!executablePath)
    throw new Error("Для чтения динамической страницы требуется настроенный Chromium.");
  if (rendering)
    throw new Error("Браузер занят чтением другого источника. Повторите загрузку позже.");
  externalSignal?.throwIfAborted();
  rendering = true;
  const signal = externalSignal
    ? AbortSignal.any([externalSignal, AbortSignal.timeout(40000)])
    : AbortSignal.timeout(40000);
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  let bankConnection: Awaited<ReturnType<typeof openSberBrowserConnection>> | undefined;
  let requests = 0;
  let bytes = 0;
  let navigationError: Error | undefined;
  const active = new Set<Promise<void>>();
  let captured: RenderedDocument | undefined;
  let resolveDocument!: (value: RenderedDocument) => void;
  let rejectDocument!: (error: Error) => void;
  const capturedDocument = new Promise<RenderedDocument>((resolve, reject) => {
    resolveDocument = resolve;
    rejectDocument = reject;
  });
  void capturedDocument.catch(() => undefined);
  const abort = () => {
    rejectDocument(
      new Error("Источник не предоставил PDF после браузерной проверки за 40 секунд.")
    );
    void browser?.close().catch(() => undefined);
  };
  signal.addEventListener("abort", abort, { once: true });
  try {
    if (!documentOnly && isSberPublicBrowserPage(target))
      bankConnection = await openSberBrowserConnection(signal, MAX_BYTES);
    browser = await chromium.launch({
      executablePath,
      headless: true,
      timeout: 12000,
      proxy: { server: bankConnection?.server ?? "http://127.0.0.1:9" },
      env: Object.fromEntries(
        ["PATH", "HOME", "TMPDIR", "TEMP", "TMP", "SYSTEMROOT"].flatMap((key) =>
          process.env[key] ? [[key, process.env[key]!]] : []
        )
      ),
      args: bankConnection
        ? [
            "--disable-background-networking",
            "--disable-quic",
            "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
            "--proxy-bypass-list=<-loopback>"
          ]
        : [
            "--disable-background-networking",
            "--renderer-process-limit=2",
            "--js-flags=--max-old-space-size=192",
            "--disable-component-update",
            "--disable-sync",
            "--disable-quic",
            "--disable-features=MediaRouter",
            "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
            "--proxy-bypass-list=<-loopback>"
          ]
    });
    signal.throwIfAborted();
    const context = await browser.newContext({
      serviceWorkers: "block",
      acceptDownloads: false,
      javaScriptEnabled: true,
      permissions: [],
      userAgent: `Mozilla/5.0 (${process.platform === "darwin" ? "Macintosh; Intel Mac OS X 10_15_7" : "X11; Linux x86_64"}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${isSberPublicBrowserPage(target) ? "144" : browser.version().split(".")[0]}.0.0.0 Safari/537.36`,
      locale: "ru-RU"
    });
    await context.routeWebSocket("**/*", (socket) => socket.close());
    const page = await context.newPage();
    context.on("page", (extra) => {
      if (extra !== page) void extra.close().catch(() => undefined);
    });
    page.on("dialog", (dialog) => void dialog.dismiss().catch(() => undefined));
    page.on("download", (download) => void download.cancel().catch(() => undefined));
    const fetchRoute = async (route: Route) => {
      const request = route.request();
      const mainDocument = request.isNavigationRequest() && request.frame() === page.mainFrame();
      try {
        if (bankConnection) {
          if (
            !signal.aborted &&
            request.method() === "GET" &&
            isSberPublicUrl(new URL(request.url())) &&
            ++requests <= 240
          )
            await route.continue();
          else await route.abort("blockedbyclient");
          return;
        }
        if (
          signal.aborted ||
          bytes >= MAX_BYTES ||
          !browserRequestAllowed(request.url(), request.method(), request.resourceType()) ||
          ++requests > MAX_REQUESTS
        ) {
          await route.abort("blockedbyclient");
          return;
        }
        if (mainDocument && new URL(request.url()).hostname !== target.hostname)
          throw new Error("Страница перенаправила браузер за пределы официального сайта.");
        const rawHeaders = await request.allHeaders();
        const headers = Object.fromEntries(
          [
            "accept",
            "accept-language",
            "user-agent",
            "referer",
            "cookie",
            "sec-fetch-dest",
            "sec-fetch-mode",
            "sec-fetch-site",
            "sec-fetch-user"
          ].flatMap((key) => (rawHeaders[key] ? [[key, rawHeaders[key]!]] : []))
        );
        const result = await safeHttp(request.url(), {
          method: "GET",
          followRedirects: false,
          headers,
          maxBytes: Math.min(
            mainDocument && documentOnly ? MAX_BYTES : 5_000_000,
            MAX_BYTES - bytes
          ),
          timeoutMs: 15000,
          signal
        });
        if (mainDocument && new URL(result.url ?? request.url()).hostname !== target.hostname)
          throw new Error("Источник перенаправил запрос за пределы официального сайта.");
        bytes += result.buffer.length;
        if (bytes > MAX_BYTES) throw new Error("Динамическая страница превышает лимит загрузки.");
        if (mainDocument && (result.status < 200 || result.status >= 400))
          throw new Error(`Динамическая страница вернула HTTP ${result.status}.`);
        if (mainDocument && result.buffer.subarray(0, 5).toString("ascii") === "%PDF-") {
          captured = {
            buffer: result.buffer,
            url: result.url ?? request.url(),
            mimeType: "application/pdf"
          };
          // Preserve the authenticated navigation response as bytes. Never execute a PDF
          // viewer or trigger a browser download for an untrusted bank document.
          await route.fulfill({
            status: 200,
            contentType: "text/html; charset=utf-8",
            body: "<!doctype html><html><head><meta charset='utf-8'></head><body></body></html>"
          });
          resolveDocument(captured);
          return;
        }
        const responseHeaders = Object.fromEntries(
          [...result.headers].filter(
            ([key]) =>
              !["content-encoding", "content-length", "transfer-encoding", "connection"].includes(
                key.toLowerCase()
              )
          )
        );
        const cookies = result.headers.getSetCookie();
        if (cookies.length) responseHeaders["set-cookie"] = cookies.join("\n");
        if (
          mainDocument &&
          documentOnly &&
          /^\s*(?:<!doctype\s+html|<html|<script)/i.test(
            result.buffer.subarray(0, 512).toString("utf8")
          )
        ) {
          responseHeaders["content-type"] = "text/html; charset=utf-8";
          delete responseHeaders["content-disposition"];
        }
        await route.fulfill({
          status: result.status,
          headers: responseHeaders,
          body: result.buffer
        });
      } catch (error) {
        if (mainDocument) {
          navigationError =
            error instanceof Error ? error : new Error("Не удалось открыть динамическую страницу.");
          rejectDocument(navigationError);
        }
        await route.abort("failed").catch(() => undefined);
      }
    };
    await context.route("**/*", async (route) => {
      while (active.size >= 4 && !signal.aborted) await Promise.race(active);
      if (signal.aborted) {
        await route.abort().catch(() => undefined);
        return;
      }
      const pending = fetchRoute(route);
      active.add(pending);
      try {
        await pending;
      } finally {
        active.delete(pending);
      }
    });
    try {
      const response = await page.goto(target.href, {
        waitUntil: "domcontentloaded",
        timeout: 20000
      });
      if (bankConnection && response && response.status() >= 400)
        throw new Error(`Динамическая страница вернула HTTP ${response.status()}.`);
    } catch (error) {
      if (navigationError) throw navigationError;
      if (!captured && !documentOnly) throw error;
    }
    if (captured) return captured;
    if (documentOnly) return await capturedDocument;
    if (bankConnection && !isSberCardPurchaseFaq(target)) {
      const challenge = page.getByText(/возникла проблема при открытии сайта сбербанка/iu).first();
      if (await challenge.isVisible()) {
        await challenge.waitFor({ state: "hidden", timeout: 2000 }).catch(() => undefined);
        if (await challenge.isVisible()) {
          if (isSberProductLink(target)) {
            // Follow the same public entry point a customer uses. The browser can keep
            // anonymous bank cookies within this read, then discards the entire profile.
            const catalog = new URL(new URL(SBER_CATALOG_URL).pathname, target.origin).href;
            await page
              .goto(catalog, { waitUntil: "domcontentloaded", timeout: 7000 })
              .catch(() => undefined);
            signal.throwIfAborted();
            await page.goto(target.href, {
              waitUntil: "domcontentloaded",
              timeout: 9000,
              ...(page.url() === catalog ? { referer: catalog } : {})
            });
          } else await page.reload({ waitUntil: "domcontentloaded", timeout: 9000 });
        }
      }
    }
    if (isSberCardPurchaseFaq(target)) {
      const question = page.getByText(SBER_CARD_PURCHASE_FAQ, { exact: true }).first();
      const hasQuestion = () =>
        question.waitFor({ state: "attached", timeout: 4500 }).then(
          () => true,
          () => false
        );
      if (!(await hasQuestion())) {
        signal.throwIfAborted();
        // Retry from the public product page in the same disposable browser profile.
        await page
          .goto(SBER_SAVINGS_ACCOUNT_URL, { waitUntil: "domcontentloaded", timeout: 7000 })
          .catch(() => undefined);
        signal.throwIfAborted();
        await page.goto(target.href, { waitUntil: "domcontentloaded", timeout: 9000 });
        await hasQuestion();
      }
    } else if (!isSberProductLink(target))
      await page
        .waitForFunction(
          "document.body && (document.body.innerText.length > 500 || [...document.querySelectorAll('a[href]')].some(link => /вклад|накопител|deposits?|savings?/i.test(link.textContent || '')))",
          {},
          { timeout: 12000 }
        )
        .catch(() => undefined);
    signal.throwIfAborted();
    await revealSberTerms(page);
    signal.throwIfAborted();
    await page.waitForTimeout(500);
    if (navigationError) throw navigationError;
    if (captured) return captured;
    const finalUrl = sourceHttpUrl(page.url());
    if (finalUrl.hostname !== target.hostname)
      throw new Error("Изменился домен источника при чтении страницы.");
    if (
      bankConnection &&
      finalUrl.pathname.replace(/\/$/, "") !== target.pathname.replace(/\/$/, "")
    )
      throw new Error("Сбер перенаправил источник на другую страницу.");
    // page.content() is Unicode even when the original page used Windows-1251.
    await page.evaluate(
      "(() => { const meta = document.createElement('meta'); meta.charset = 'utf-8'; document.head.prepend(meta); })()"
    );
    const html = await page.content();
    if (Buffer.byteLength(html) > MAX_HTML_BYTES)
      throw new Error("HTML динамической страницы превышает лимит размера.");
    return { html, url: finalUrl.href };
  } catch (error) {
    externalSignal?.throwIfAborted();
    if (signal.aborted)
      throw new Error(
        documentOnly
          ? "Источник не предоставил PDF после браузерной проверки за 40 секунд."
          : "Превышено время чтения динамической страницы (40 секунд)."
      );
    throw navigationError ?? error;
  } finally {
    signal.removeEventListener("abort", abort);
    await browser?.close().catch(() => undefined);
    bankConnection?.close();
    rendering = false;
  }
}
