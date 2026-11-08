import { afterEach, expect, it, vi } from "vitest";
import { getPublicApiJson } from "./server-diagnostics";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("keeps the fallback and logs a safe API request ID for a server failure", async () => {
  const requestId = "00000000-0000-4000-8000-000000000001";
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        new Response("SECRET_RESPONSE", { status: 503, headers: { "x-request-id": requestId } })
      )
  );
  await expect(
    getPublicApiJson("https://example.org/private?token=SECRET", "/api/v1/deposits")
  ).resolves.toBeNull();
  const line = log.mock.calls[0]?.[0] as string;
  expect(JSON.parse(line)).toMatchObject({
    component: "web",
    event: "upstream_failure",
    requestId,
    status: 503,
    route: "/api/v1/deposits"
  });
  expect(line).not.toContain("SECRET");
});

it("logs a network failure when the API cannot return a request ID", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubGlobal(
    "fetch",
    vi.fn().mockRejectedValue(
      new TypeError("SECRET_NETWORK", {
        cause: Object.assign(new Error("SECRET_HOST"), { code: "ECONNREFUSED" })
      })
    )
  );
  await expect(getPublicApiJson("https://example.org", "/api/v1/deposits")).resolves.toBeNull();
  const line = log.mock.calls[0]?.[0] as string;
  expect(JSON.parse(line)).toMatchObject({ errorType: "TypeError", errorCode: "ECONNREFUSED" });
  expect(line).not.toContain("SECRET");
});
