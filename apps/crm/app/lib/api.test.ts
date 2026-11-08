import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRequest, ApiRequestError, ApiTransportError } from "./api";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function pendingFetch() {
  const fetchMock = vi.fn(
    (_url, options: RequestInit) =>
      new Promise((_resolve, reject) => {
        const fail = () =>
          reject(new DOMException("signal is aborted without reason", "AbortError"));
        if (options.signal?.aborted) fail();
        else options.signal?.addEventListener("abort", fail, { once: true });
      })
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("API request failures", () => {
  it("reports a readable timeout without retrying a mutation", async () => {
    vi.useFakeTimers();
    const fetchMock = pendingFetch();
    const result = apiRequest("/start-single", { method: "POST", body: "{}" }, "csrf", 100).catch(
      (e) => e
    );
    await vi.advanceTimersByTimeAsync(100);
    expect(await result).toMatchObject({
      kind: "timeout",
      message: expect.stringContaining("не ответил вовремя")
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("propagates an already cancelled signal", async () => {
    pendingFetch();
    const controller = new AbortController();
    controller.abort();
    await expect(apiRequest("/status", { signal: controller.signal })).rejects.toMatchObject({
      kind: "cancelled"
    });
  });
  it("cleans the abort listener after completion", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"ok":true}')));
    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, "removeEventListener");
    expect(await apiRequest("/status", { signal: controller.signal })).toEqual({ ok: true });
    expect(remove).toHaveBeenCalledWith("abort", expect.any(Function));
  });
  it("does not treat invalid JSON as a successful response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>proxy error</html>")));
    await expect(apiRequest("/status")).rejects.toMatchObject({ kind: "invalid_response" });
  });
  it.each([200, 503])(
    "preserves the safe request ID for invalid HTTP %s responses",
    async (status) => {
      const requestId = "00000000-0000-4000-8000-000000000001";
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          new Response("malformed", {
            status,
            headers: { "x-request-id": requestId }
          })
        )
      );
      await expect(apiRequest("/status")).rejects.toMatchObject({ requestId });
    }
  );
  it("preserves actionable server errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(new Response('{"message":"Проверка уже выполняется"}', { status: 409 }))
    );
    await expect(apiRequest("/start-single")).rejects.toBeInstanceOf(ApiRequestError);
  });
  it.each(["message", "detail"])(
    "keeps separate validation messages from %s arrays",
    async (key) => {
      const messages = ["Укажите минимальную сумму.", "Укажите выплату процентов."];
      vi.stubGlobal(
        "fetch",
        vi
          .fn()
          .mockResolvedValue(new Response(JSON.stringify({ [key]: messages }), { status: 400 }))
      );
      await expect(apiRequest("/product/publish")).rejects.toMatchObject({
        message: messages.join("\n"),
        status: 400
      });
    }
  );
  it("translates network failures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(apiRequest("/status")).rejects.toBeInstanceOf(ApiTransportError);
  });
  it("uses the current session cookie token when another tab signs in, without retrying", async () => {
    let cookie = `bank_scanner_crm_csrf=${"a".repeat(43)}`;
    vi.stubGlobal("document", {
      get cookie() {
        return cookie;
      }
    });
    const fetchMock = vi.fn().mockImplementation(async () => new Response('{"ok":true}'));
    vi.stubGlobal("fetch", fetchMock);
    await apiRequest("/product/save", { method: "PUT", body: "{}" }, "old-tab-token");
    expect(fetchMock.mock.calls[0]![1].headers.get("x-csrf-token")).toBe("a".repeat(43));
    cookie = `bank_scanner_crm_csrf=${"b".repeat(43)}`;
    await apiRequest("/product/save", { method: "PUT", body: "{}" }, "old-tab-token");
    expect(fetchMock.mock.calls[1]![1].headers.get("x-csrf-token")).toBe("b".repeat(43));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("keeps legacy sessions working when no shared CSRF cookie exists", async () => {
    vi.stubGlobal("document", { cookie: "other=value; bank_scanner_crm_csrf_extra=bad" });
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"ok":true}'));
    vi.stubGlobal("fetch", fetchMock);
    await apiRequest("/product/save", { method: "PUT" }, "legacy-token");
    expect(fetchMock.mock.calls[0]![1].headers.get("x-csrf-token")).toBe("legacy-token");
  });
  it("does not add a cookie token to requests without explicit CSRF authorization", async () => {
    vi.stubGlobal("document", { cookie: `bank_scanner_crm_csrf=${"a".repeat(43)}` });
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"ok":true}'));
    vi.stubGlobal("fetch", fetchMock);
    await apiRequest("/crm/auth/me");
    expect(fetchMock.mock.calls[0]![1].headers.has("x-csrf-token")).toBe(false);
  });
});
