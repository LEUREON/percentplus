import { load } from "cheerio";
import { safeHttp } from "../ai-rate-auditor/safe-http.js";
import { canonicalProductUrl, sameBankHost } from "./catalog-automation-policy.js";

const retailRoute =
  /(?:^|\/)(?:deposits?|savings?(?:accounts?)?|vklad[yi]?(?:[-_][^/]+)?|nakopitel[^/]*|sberezhen[^/]*)(?:\/|$)/i;
const unrelatedRoute =
  /(?:^|\/)(?:business|corporate|legal|news|press|blog|archive|insurance|faq|calculator|disclosure|investors?)(?:\/|$)/i;
const MAX_ROUTES = 30;

export async function officialSitemapRoutes(
  official: string,
  signal: AbortSignal
): Promise<string[]> {
  const origin = new URL(official).origin;
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(7500)]);
  const permitted = (raw: string) => {
    try {
      return raw.length <= 2000 && sameBankHost(raw, official) ? canonicalProductUrl(raw) : null;
    } catch {
      return null;
    }
  };
  const read = async (url: string, maxBytes: number) => {
    if (deadline.aborted) return "";
    try {
      const data = await safeHttp(url, {
        signal: deadline,
        timeoutMs: 2500,
        maxBytes,
        followRedirects: false
      });
      return data.status === 200 ? data.buffer.toString("utf8") : "";
    } catch {
      signal.throwIfAborted();
      return "";
    }
  };
  const sitemapQueue = [new URL("/sitemap.xml", origin).href];
  const routes = new Set<string>();
  const seen = new Set<string>();
  let readRobots = false;
  while (seen.size < 5 && !deadline.aborted && routes.size < MAX_ROUTES) {
    const url = sitemapQueue.shift();
    if (!url) {
      if (readRobots || routes.size) break;
      readRobots = true;
      const robots = await read(new URL("/robots.txt", origin).href, 64_000);
      for (const [, address] of robots.matchAll(/^Sitemap:\s*(\S+)/gim)) {
        const candidate = permitted(address!);
        if (candidate && !seen.has(candidate) && sitemapQueue.length < 4)
          sitemapQueue.push(candidate);
      }
      continue;
    }
    if (seen.has(url)) continue;
    seen.add(url);
    const xml = await read(url, 1_000_000);
    if (!xml || !/^\s*(?:<\?xml[^>]*>\s*)?<(?:urlset|sitemapindex)(?:\s|>)/i.test(xml)) continue;
    const $ = load(xml, { xml: true });
    const locations = $("sitemapindex > sitemap > loc")
      .toArray()
      .map((node) => permitted($(node).text().trim()))
      .filter((value) => value !== null);
    locations.sort(
      (a, b) =>
        Number(retailRoute.test(new URL(b).pathname)) -
        Number(retailRoute.test(new URL(a).pathname))
    );
    sitemapQueue.push(...locations.filter((link) => !seen.has(link)).slice(0, 4));
    $("urlset > url > loc").each((_, node) => {
      if (routes.size >= MAX_ROUTES) return false;
      const candidate = permitted($(node).text().trim());
      if (!candidate) return;
      const parsed = new URL(candidate);
      if (
        !parsed.search &&
        retailRoute.test(parsed.pathname) &&
        !unrelatedRoute.test(parsed.pathname) &&
        !/\.[a-z0-9]{2,5}$/i.test(parsed.pathname)
      )
        routes.add(candidate);
    });
  }
  signal.throwIfAborted();
  return [...routes];
}
