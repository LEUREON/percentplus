import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lookup } from "node:dns/promises";
import { Agent, fetch } from "undici";
import { safeHttp } from "./safe-http.js";
vi.mock("node:dns/promises", () => ({ lookup: vi.fn() }));
vi.mock("undici", () => ({ Agent: vi.fn(), fetch: vi.fn() }));
const destroy = vi.fn();
const address = [{ address: "8.8.8.8", family: 4 }];
const response = (status = 200, headers = new Headers(), body: unknown = null) =>
  ({ status, headers, body }) as Awaited<ReturnType<typeof fetch>>;
function waitForAbort(signal: AbortSignal) {
  return new Promise<never>((_, reject) => {
    const abort = () => reject(new DOMException("raw secret text", "AbortError"));
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
  });
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(lookup).mockResolvedValue(address as never);
  vi.mocked(Agent).mockImplementation(function () {
    return { destroy } as unknown as Agent;
  });
  destroy.mockResolvedValue(undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});
describe("bounded source and model HTTP requests", () => {
  it("strips anchors from GET requests and redirects while preserving query parameters", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(
        response(
          302,
          new Headers({ location: "https://other.example/rates.pdf?revision=2#page=3" })
        )
      )
      .mockResolvedValueOnce(response());
    const result = await safeHttp("https://bank.example/product?ref=card#how-to-open");
    expect(vi.mocked(fetch).mock.calls.map(([url]) => String(url))).toEqual([
      "https://bank.example/product?ref=card",
      "https://other.example/rates.pdf?revision=2"
    ]);
    expect(result.url).toBe("https://other.example/rates.pdf?revision=2");
    expect(lookup).toHaveBeenCalledTimes(2);
  });
  it("returns redirect and session cookie to the browser without following it", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      response(
        302,
        new Headers({ location: "/tariff.pdf", "set-cookie": "clearance=ready; Path=/; Secure" })
      )
    );
    const result = await safeHttp("https://bank.example/tariff.pdf", { followRedirects: false });
    expect(result.status).toBe(302);
    expect(result.headers.get("location")).toBe("/tariff.pdf");
    expect(result.headers.get("set-cookie")).toBe("clearance=ready; Path=/; Secure");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(destroy).toHaveBeenCalledTimes(1);
  });
  it("keeps fragments forbidden for model POST endpoints and blocks credentials on GET sources", async () => {
    await expect(
      safeHttp("https://gateway.example/v1#section", { method: "POST" })
    ).rejects.toThrow("без пароля и фрагмента");
    await expect(safeHttp("https://user:pass@bank.example/source#section")).rejects.toThrow(
      "без пароля и фрагмента"
    );
    expect(fetch).not.toHaveBeenCalled();
  });
  it("times out DNS and never starts a connection", async () => {
    vi.mocked(lookup).mockImplementation(() => new Promise(() => {}));
    const pending = expect(
      safeHttp("https://bank.example", { timeoutMs: 40 })
    ).rejects.toMatchObject({
      details: { code: "REQUEST_TIMEOUT", networkPhase: "dns", timeoutMs: 40, elapsedMs: 40 }
    });
    await vi.advanceTimersByTimeAsync(40);
    await pending;
    expect(fetch).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("aborts a server that never sends response headers and destroys the connection", async () => {
    vi.mocked(fetch).mockImplementation(async (_url, init) => waitForAbort(init!.signal!));
    const pending = expect(
      safeHttp("https://bank.example", { timeoutMs: 50 })
    ).rejects.toMatchObject({
      details: { code: "REQUEST_TIMEOUT", networkPhase: "headers", elapsedMs: 50 }
    });
    await vi.advanceTimersByTimeAsync(50);
    await pending;
    expect(destroy).toHaveBeenCalledTimes(1);
  });
  it("also bounds a stalled response body", async () => {
    vi.mocked(fetch).mockImplementation(async (_url, init) =>
      response(200, new Headers(), {
        async *[Symbol.asyncIterator]() {
          yield Buffer.from("prefix");
          await waitForAbort(init!.signal!);
        }
      })
    );
    const pending = expect(
      safeHttp("https://bank.example", { timeoutMs: 60 })
    ).rejects.toMatchObject({
      details: { networkPhase: "body", timeoutMs: 60, elapsedMs: 60 }
    });
    await vi.advanceTimersByTimeAsync(60);
    await pending;
    expect(destroy).toHaveBeenCalledTimes(1);
  });
  it("uses a single deadline across redirects and pins every DNS lookup", async () => {
    vi.mocked(fetch)
      .mockImplementationOnce(async () => {
        await new Promise((resolve) => setTimeout(resolve, 30));
        return response(302, new Headers({ location: "https://other.example/tariff" }));
      })
      .mockImplementation(async (_url, init) => waitForAbort(init!.signal!));
    const pending = expect(
      safeHttp("https://bank.example", { timeoutMs: 50 })
    ).rejects.toMatchObject({
      details: { elapsedMs: 50 }
    });
    await vi.advanceTimersByTimeAsync(50);
    await pending;
    expect(lookup).toHaveBeenCalledTimes(2);
    expect(destroy).toHaveBeenCalledTimes(2);
    expect(Agent).toHaveBeenCalledWith(
      expect.objectContaining({ connectTimeout: 50, headersTimeout: 50, bodyTimeout: 50 })
    );
  });
  it("preserves redirect SSRF protection", async () => {
    vi.mocked(fetch).mockResolvedValue(
      response(302, new Headers({ location: "http://private.example" }))
    );
    vi.mocked(lookup)
      .mockResolvedValueOnce(address as never)
      .mockResolvedValueOnce([{ address: "127.0.0.1", family: 4 }] as never);
    await expect(safeHttp("https://bank.example")).rejects.toThrow("служебным адресам");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("recognizes nested connection errors without echoing secrets and allows 30 seconds to connect", async () => {
    vi.mocked(fetch).mockRejectedValue(
      new Error("raw secret", {
        cause: Object.assign(new Error("raw secret"), { code: "UND_ERR_CONNECT_TIMEOUT" })
      })
    );
    try {
      await safeHttp("https://bank.example", { timeoutMs: 180000 });
      expect.fail("must fail");
    } catch (error) {
      expect(error).toMatchObject({
        details: { code: "UND_ERR_CONNECT_TIMEOUT", networkPhase: "connect" }
      });
      expect(String(error)).not.toContain("raw secret");
    }
    expect(Agent).toHaveBeenCalledWith(
      expect.objectContaining({ connectTimeout: 30000, headersTimeout: 180000 })
    );
    expect(vi.getTimerCount()).toBe(0);
  });
  it("reports DNS resolution errors safely", async () => {
    vi.mocked(lookup).mockRejectedValue(
      Object.assign(new Error("raw secret"), { code: "ENOTFOUND" })
    );
    await expect(safeHttp("https://bank.example")).rejects.toMatchObject({
      details: { code: "ENOTFOUND", networkPhase: "dns" }
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("clears the deadline timer on success", async () => {
    vi.mocked(fetch).mockResolvedValue(response());
    expect((await safeHttp("https://bank.example")).status).toBe(200);
    expect(vi.mocked(Agent).mock.calls[0]![0]!.connect).toMatchObject({ ca: expect.any(Array) });
    expect(vi.mocked(Agent).mock.calls[0]![0]!.connect).not.toHaveProperty(
      "rejectUnauthorized",
      false
    );
    expect(vi.getTimerCount()).toBe(0);
    expect(destroy).toHaveBeenCalledTimes(1);
  });
  it.each(["SELF_SIGNED_CERT_IN_CHAIN", "CERT_HAS_EXPIRED", "ERR_TLS_CERT_ALTNAME_INVALID"])(
    "preserves TLS validation and reports the nested %s cause",
    async (code) => {
      vi.mocked(fetch).mockRejectedValue(
        new TypeError("fetch failed", {
          cause: Object.assign(new Error("private upstream message"), { code })
        })
      );
      await expect(safeHttp("https://bank.example")).rejects.toMatchObject({
        message: expect.stringContaining(code),
        details: { code, networkPhase: "connect" }
      });
      expect(vi.mocked(Agent).mock.calls[0]![0]!.connect).toMatchObject({ ca: expect.any(Array) });
      expect(vi.mocked(Agent).mock.calls[0]![0]!.connect).not.toHaveProperty(
        "rejectUnauthorized",
        false
      );
      expect(destroy).toHaveBeenCalledTimes(1);
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  );
  it("gives unidentified fetch failures a diagnostic code without including raw causes", async () => {
    vi.mocked(fetch).mockRejectedValue(
      new TypeError("fetch failed", { cause: new Error("private upstream message") })
    );
    await expect(safeHttp("https://bank.example")).rejects.toMatchObject({
      details: { code: "FETCH_FAILED" }
    });
  });
});

describe("caller cancellation", () => {
  it("does not resolve DNS or send a request for an already cancelled operation", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(safeHttp("https://bank.example", { signal: controller.signal })).rejects.toThrow();
    expect(lookup).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("interrupts an in-flight request, releases its connection and keeps caller abort semantics", async () => {
    const controller = new AbortController();
    vi.mocked(fetch).mockImplementation((_url, options) =>
      waitForAbort(options!.signal as AbortSignal)
    );
    const pending = safeHttp("https://bank.example", { signal: controller.signal });
    const check = expect(pending).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    await check;
    expect(destroy).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
