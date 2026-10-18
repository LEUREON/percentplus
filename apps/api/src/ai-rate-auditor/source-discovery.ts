import { load, type CheerioAPI } from "cheerio";

// Shared by text extraction and link discovery: product content must not include the site menu.
export function removeSiteNavigation($: CheerioAPI) {
  $("header,nav,footer,[role='navigation'],[role='menu'],[role='banner']").remove();
}
export function sourceLinkScore(link: { url: string; title: string }, productName: string): number {
  const title = link.title.toLowerCase().replace(/ё/g, "е");
  const words = productName
    .toLowerCase()
    .replace(/ё/g, "е")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3 && !["счет", "вклад", "банк"].includes(w));
  const normalized = (value: string) =>
    value
      .toLowerCase()
      .replace(/ё/g, "е")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  const productTitle = normalized(productName);
  const explicitlyRelated =
    (productTitle.length > 3 && normalized(title).includes(productTitle)) ||
    (/premium|премиум/iu.test(productName) && /premium|премиум/iu.test(title));
  // Regulatory indexes often mention deposit rates but link to hundreds of corporate
  // risk reports. A PDF extension or shared bank name is not product relevance.
  const institutionalReference =
    /\/(?:ir|investors?|shareholders?|aktsioneram-i-investoram|disclosure|regulatory)(?:\/|$)/iu.test(
      new URL(link.url).pathname
    ) ||
    /раскрыти[ея].{0,25}информаци|принимаем.{0,15}риск|управлени.{0,30}рискам.{0,30}капитал|(?:финансов|бухгалтерск).{0,35}отчетност|годов.{0,10}отчет|(?:^|[^\p{L}])(?:IFRS|МСФО|РСБУ)(?:$|[^\p{L}])/iu.test(
      title
    );
  if (institutionalReference && !explicitlyRelated) return -100;
  return (
    (/\.(pdf|docx?|xlsx?|odt|ods|csv)(?:[?#]|$)/i.test(link.url) ? 20 : 0) +
    words.reduce((score, word) => score + (title.includes(word) ? 25 : 0), 0) +
    (/процентн.{0,15}став|ставк.{0,20}(счет|вклад)|условия.{0,40}(счет|вклад)|паспорт.{0,15}продукт/iu.test(
      title
    )
      ? 40
      : 0) -
    (/пример|тариф.{0,30}(карт|пакет)|пакет.{0,20}услуг/iu.test(title) ? 15 : 0) -
    (!explicitlyRelated &&
    /правила.{0,40}комплексного.{0,30}банковского.{0,30}обслуживания|тариф.{0,80}пакет.{0,20}услуг/iu.test(
      title
    )
      ? 60
      : 0)
  );
}
function url(value: string, base?: string): string | null {
  try {
    const u = new URL(value, base);
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) return null;
    u.hash = "";
    return u.href;
  } catch {
    return null;
  }
}
export function promptUrls(prompt: string): string[] {
  return [
    ...new Set(
      (prompt.match(/https?:\/\/[^\s<>"'\[\]]+/g) ?? []).flatMap((v) => {
        const parsed = url(v.replace(/[),.;!?}]+$/, ""));
        return parsed ? [parsed] : [];
      })
    )
  ];
}
export function discoverLinks(html: string, base: string): Array<{ url: string; title: string }> {
  const $ = load(html),
    links = new Map<string, string>();
  $("script,style,noscript,template,form").remove();
  removeSiteNavigation($);
  $("a[href]").each((_, a) => {
    if (links.size >= 101) return false;
    const href = $(a).attr("href")!,
      anchorText = ($(a).text() || "").replace(/\s+/g, " ").trim();
    let title = $(a).attr("aria-label") || $(a).attr("title") || anchorText || href;
    if (
      /^(скачать|загрузить|download|подробнее|открыть)(\b|\s|$)/iu.test(title) ||
      title === href
    ) {
      // Many banks put the filename above a generic “Download 5 MB” anchor.
      let parent = $(a).parent();
      for (let depth = 0; depth < 3 && parent.length; depth++, parent = parent.parent()) {
        const nearby = parent.text().replace(/\s+/g, " ").trim();
        if (parent.find("a[href]").length > 1 || nearby.length > 700) break;
        if (nearby.length > anchorText.length + 5) {
          title = nearby;
          break;
        }
      }
    }
    title = title.replace(/\s+/g, " ").trim();
    const text = `${title} ${href}`;
    if (
      /политик.{0,30}(конфиденц|персональн)|обработк.{0,20}персональн|privacy|cookie|лицензи|реквизит|налогов.{0,10}резидент|соглашени.{0,60}электронн.{0,15}подпис/iu.test(
        text
      )
    )
      return;
    if (
      /архив|archive|утратил[аи]? силу|не действу/iu.test(text) ||
      $(a).closest('[class*="archive"], [id*="archive"]').length
    )
      return;
    const target = url(href, base);
    if (!target || target === url(base)) return;
    if (
      /\.(pdf|docx?|xlsx?|odt|ods|csv)(?:[?#]|$)/i.test(href) ||
      /тариф|процентн.{0,15}став|условия.{0,20}(вклад|счет|счёт)|tariff|rates/iu.test(text)
    )
      links.set(target, title.slice(0, 300));
  });
  return [...links].map(([url, title]) => ({ url, title }));
}
