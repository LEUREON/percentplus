import { afterEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
const { settings } = vi.hoisted(() => ({
  settings: {
    seo: {
      siteUrl: "https://procentplus.ru",
      siteName: "Процент Плюс",
      indexSite: true,
      pages: {}
    },
    aiAccess: {
      publicApiEnabled: true,
      llmsTxtEnabled: true,
      summary: "Каталог",
      allowOtherBots: true,
      allowGptBot: false
    },
    updatedAt: "2026-10-09T00:00:00Z"
  }
}));
vi.mock("./site-settings", () => ({
  getPublicSiteSettings: async () => settings,
  publicApiBaseUrl: () => "https://api.example/api/v1"
}));
import { GET as deposits } from "../app/api/open/deposits/route";
import { GET as llms } from "../app/llms.txt/route";
import { GET as full } from "../app/llms-full.txt/route";
import { GET as schema } from "../app/api/open/openapi.json/route";
import robots from "../app/robots";
afterEach(() => {
  vi.unstubAllGlobals();
  settings.aiAccess.publicApiEnabled = true;
  settings.seo.indexSite = true;
});
const request = (search = "") =>
  ({ nextUrl: new URL(`https://procentplus.ru/api/open/deposits${search}`) }) as NextRequest;
describe("machine-readable publication routes", () => {
  it("forwards pagination/filter values and preserves upstream input errors", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(
        Response.json({ items: [], pageInfo: { hasNextPage: false, nextCursor: null } })
      );
    vi.stubGlobal("fetch", fetcher);
    expect((await deposits(request("?cursor=abc&currency=USD&sort=income_desc"))).status).toBe(200);
    expect(fetcher.mock.calls[0]?.[0]).toContain("cursor=abc");
    expect(fetcher.mock.calls[0]?.[0]).toContain("currency=USD");
    fetcher.mockResolvedValue(new Response(null, { status: 400 }));
    expect((await deposits(request("?limit=0"))).status).toBe(400);
  });
  it("respects disabled API and crawler permissions", async () => {
    settings.aiAccess.publicApiEnabled = false;
    expect((await deposits(request())).status).toBe(404);
    expect((await full()).status).toBe(404);
    expect(await (await llms()).text()).not.toContain("/api/open/deposits");
    const rules = (await robots()).rules;
    expect(rules).toContainEqual({ userAgent: "GPTBot", disallow: "/" });
    expect(rules).toContainEqual(expect.objectContaining({ userAgent: "*", allow: "/" }));
    settings.seo.indexSite = false;
    expect((await robots()).rules).toEqual([{ disallow: "/", userAgent: "*" }]);
  });
  it("documents the actual cursor API, detail endpoint, term return and rate conditions", async () => {
    const data = await (await schema()).json();
    expect(data.paths["/api/open/deposits/{publicId}"]).toBeDefined();
    expect(
      data.components.schemas.PublicDepositItem.properties.offer.properties.termReturnPercent
    ).toBeDefined();
    expect(data.components.schemas.PublicRateBand.properties.conditions).toBeDefined();
    const parameters = data.paths["/api/open/deposits"].get.parameters;
    expect(parameters.find((p: { name: string }) => p.name === "sort").schema.enum).not.toContain(
      "term_desc"
    );
    const text = await (await llms()).text();
    expect(text).toContain("/llms-full.txt");
    expect(text).toContain("termReturnPercent");
  });
  it("does not present a failed full export as an empty successful catalog", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect((await full()).status).toBe(503);
  });
});
