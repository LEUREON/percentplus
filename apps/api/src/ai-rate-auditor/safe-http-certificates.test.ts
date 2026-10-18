import { beforeEach, expect, it, vi } from "vitest";
import { lookup } from "node:dns/promises";
import { Agent, fetch } from "undici";
import { safeHttp } from "./safe-http.js";
import { trustedCertificates } from "./trusted-certificates.js";

vi.mock("node:dns/promises", () => ({ lookup: vi.fn() }));
vi.mock("undici", () => ({ Agent: vi.fn(), fetch: vi.fn() }));
vi.mock("./trusted-certificates.js", () => ({
  trustedCertificates: vi.fn((purpose: string) => [`ca:${purpose}`])
}));

beforeEach(() => vi.clearAllMocks());

it.each(["alfabank.ru", "www.vtb.ru", "www.sberbank.ru", "new-bank.example"])(
  "uses the source CA bundle for %s and documents on another host",
  async (bank) => {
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
    expect((await safeHttp(`https://${bank}/tariff`)).status).toBe(200);
    expect(vi.mocked(trustedCertificates).mock.calls).toEqual([["source"], ["source"]]);
    const connects = vi.mocked(Agent).mock.calls.map(([options]) => options!.connect);
    expect(connects).toEqual([
      expect.objectContaining({ ca: ["ca:source"], lookup: expect.any(Function) }),
      expect.objectContaining({ ca: ["ca:source"], lookup: expect.any(Function) })
    ]);
    for (const connect of connects) expect(connect).not.toHaveProperty("rejectUnauthorized", false);
    expect(destroy).toHaveBeenCalledTimes(2);
  }
);

it.each(["gateway.example", "www.vtb.ru"])(
  "keeps model POST requests to %s on the model CA bundle",
  async (host) => {
    vi.mocked(lookup).mockResolvedValue([{ address: "8.8.8.8", family: 4 }] as never);
    const destroy = vi.fn().mockResolvedValue(undefined);
    vi.mocked(Agent).mockImplementation(function () {
      return { destroy } as unknown as Agent;
    });
    vi.mocked(fetch).mockResolvedValueOnce({
      status: 200,
      headers: new Headers(),
      body: null
    } as Awaited<ReturnType<typeof fetch>>);
    await safeHttp(`https://${host}/v1`, { method: "POST", body: "{}" });
    expect(vi.mocked(trustedCertificates).mock.calls).toEqual([["model"]]);
    expect(vi.mocked(Agent).mock.calls[0]![0]!.connect).toEqual(
      expect.objectContaining({ ca: ["ca:model"], lookup: expect.any(Function) })
    );
    expect(destroy).toHaveBeenCalledOnce();
  }
);
