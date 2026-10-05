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
  it("preserves actionable server errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(new Response('{"message":"Проверка уже выполняется"}', { status: 409 }))
    );
    await expect(apiRequest("/start-single")).rejects.toBeInstanceOf(ApiRequestError);
  });
  it("translates network failures", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(apiRequest("/status")).rejects.toBeInstanceOf(ApiTransportError);
  });
});
