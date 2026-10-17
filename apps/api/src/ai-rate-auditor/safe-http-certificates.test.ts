import { expect, it, vi } from "vitest";
import { lookup } from "node:dns/promises";
import { Agent, fetch } from "undici";
import { safeHttp } from "./safe-http.js";
import { trustedCertificates } from "./trusted-certificates.js";

vi.mock("node:dns/promises", () => ({ lookup: vi.fn() }));
vi.mock("undici", () => ({ Agent: vi.fn(), fetch: vi.fn() }));
vi.mock("./trusted-certificates.js", () => ({
  trustedCertificates: vi.fn((host: string) => [`ca:${host}`])
}));

it("re-evaluates certificate trust and DNS pinning for each redirected hostname", async () => {
  vi.mocked(lookup).mockResolvedValue([{ address: "8.8.8.8", family: 4 }] as never);
  const destroy = vi.fn().mockResolvedValue(undefined);
  vi.mocked(Agent).mockImplementation(function () {
    return { destroy } as unknown as Agent;
  });
  vi.mocked(fetch)
    .mockResolvedValueOnce({
      status: 302,
      headers: new Headers({ location: "https://documents.example/tariff.pdf" }),
      body: null
    } as Awaited<ReturnType<typeof fetch>>)
    .mockResolvedValueOnce({ status: 200, headers: new Headers(), body: null } as Awaited<
      ReturnType<typeof fetch>
    >);
  expect((await safeHttp("https://alfabank.ru/tariff")).status).toBe(200);
  expect(vi.mocked(trustedCertificates).mock.calls).toEqual([
    ["alfabank.ru"],
    ["documents.example"]
  ]);
  const connects = vi.mocked(Agent).mock.calls.map(([options]) => options!.connect);
  expect(connects).toEqual([
    expect.objectContaining({ ca: ["ca:alfabank.ru"], lookup: expect.any(Function) }),
    expect.objectContaining({ ca: ["ca:documents.example"], lookup: expect.any(Function) })
  ]);
  for (const connect of connects) expect(connect).not.toHaveProperty("rejectUnauthorized", false);
  expect(destroy).toHaveBeenCalledTimes(2);
});
