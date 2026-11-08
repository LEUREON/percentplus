import { expect, it, vi } from "vitest";
import { safeHttp } from "../ai-rate-auditor/safe-http.js";
import { officialSitemapRoutes } from "./catalog-automation-sitemap.js";

vi.mock("../ai-rate-auditor/safe-http.js", () => ({ safeHttp: vi.fn() }));

it("recovers only public bank product routes from its sitemap index", async () => {
  const origin = "https://bank.example";
  vi.mocked(safeHttp).mockImplementation(async (url) => ({
    status: 200,
    url,
    headers: new Headers(),
    buffer: Buffer.from(
      url.endsWith("/sitemap.xml")
        ? `<sitemapindex><sitemap><loc>${origin}/retail-sitemap.xml</loc></sitemap>
          <sitemap><loc>https://outside.example/sitemap.xml</loc></sitemap></sitemapindex>`
        : `<urlset><url><loc>${origin}/personal/deposits/income</loc></url>
          <url><loc>${origin}/business/deposits</loc></url>
          <url><loc>${origin}/personal/deposits/tariff.pdf</loc></url>
          <url><loc>https://outside.example/deposits/income</loc></url></urlset>`
    )
  }));
  expect(await officialSitemapRoutes(origin, new AbortController().signal)).toEqual([
    `${origin}/personal/deposits/income`
  ]);
  expect(vi.mocked(safeHttp).mock.calls.map(([url]) => url)).toEqual([
    `${origin}/sitemap.xml`,
    `${origin}/retail-sitemap.xml`
  ]);
});
