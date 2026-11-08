import { load, type CheerioAPI } from "cheerio";
import {
  isSberCardPurchaseFaq,
  isSberCatalogPage,
  isSberProductLink,
  isSberPublicUrl,
  isSberSavingsAccountPage
} from "./sber-public-sources.js";
export const SOURCE_LINK_SCAN_LIMIT = 500;
export type CatalogSourceLink = {
  url: string;
  title: string;
  productType?: "deposit" | "savings_account";
};

const savingsTitle = /накопительн[а-яё]*\s+сч[её]т/iu;
const catalogTopic = /вклад|депозит|накопител|сбереж|deposit|savings?|vklady|sbereg/iu;
const genericCatalogAction =
  /^(?:(?:подробнее|условия|открыть(?:\s+(?:вклад|сч[её]т|онлайн))?|узнать больше)\s*)+$/iu;
const cardHeadingSelector =
  'h2,h3,h4,h5,[role="heading"],[itemprop="name"],[class*="card__title"],[class*="card__name"]';
const metricLabel = /^(?:[+\d]|(?:до|от)\s+\d)|годовых|₽/iu;
const documentFile = /\.(?:pdf|docx?|xlsx?|odt|ods|csv)$/i;
const tariffLabel = /тариф|условия|паспорт продукта|процентн.{0,15}став/iu;

export function isDirectTariffFile(link: { url: string; title: string }): boolean {
  const target = new URL(link.url);
  return (
    target.protocol === "https:" &&
    !target.port &&
    !target.username &&
    !target.password &&
    documentFile.test(target.pathname) &&
    (tariffLabel.test(link.title) || !!namedCatalogProduct(link.title))
  );
}

export function isTariffIndex(raw: string, parent: string, title: string): boolean {
  const target = new URL(raw);
  const base = new URL(parent);
  return (
    target.protocol === "https:" &&
    target.origin === base.origin &&
    /\/(?:tariffs?|tarify?|tarify-i-dokumenty)\/?$/i.test(target.pathname) &&
    /вклад|депозит|накопител|deposits?|savings?|vklady|sbereg/iu.test(target.pathname) &&
    /тариф|ставк|условия|документ/iu.test(title)
  );
}

export function tariffBelongsToProduct(title: string, productName: string, exact = false): boolean {
  const words = (value: string) =>
    value
      .toLowerCase()
      .replace(/ё/g, "е")
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  const nameWords = (value: string) =>
    words(value).filter((word) => !["вклад", "депозит", "счет", "банк"].includes(word));
  const search = nameWords(productName);
  if (exact) {
    const prefix = title.split(" — ")[0]!;
    return (
      prefix !== title && search.length > 0 && nameWords(prefix).join(" ") === search.join(" ")
    );
  }
  const label = new Set(words(title));
  return search.some((word) => word.length >= 3) && search.every((word) => label.has(word));
}

export function namedCatalogProduct(title: string): CatalogSourceLink["productType"] {
  if (
    title.length > 150 ||
    /^(?:все|виды|выбор|подобрать|условия|тарифы|каталог|страхование|как|акция)\s/iu.test(title)
  )
    return;
  if (/для физических лиц|для бизнеса|вклады\s+и\s+сч[её]та|калькулятор/iu.test(title)) return;
  const matched =
    /(?:^|\s)(накопительн[а-яё]*\s+сч[её]т|вклад|депозит)(?:\s*[:«"—-]\s*|\s+)([\p{L}\p{N}][\s\S]{1,})$/iu.exec(
      title
    );
  if (!matched || /^(?:в\s|по\s|для\s|от\s|на\s+срок|под\s+\d|и\s+|до\s+\d)/iu.test(matched[2]!))
    return;
  return savingsTitle.test(matched[1]!) ? "savings_account" : "deposit";
}

export function isAlfaAccountPage(raw: string): boolean {
  const page = new URL(raw);
  return (
    page.origin === "https://alfabank.ru" &&
    /^\/make-money\/savings-account\/alfa\/?$/.test(page.pathname)
  );
}

const supplementalTitle =
  /(?:условия|правила|порядок|тарифы)\s+(?:(?:участия|получения|начисления|подключения)\s+(?:в\s+)?)?(?:акци[ия]|программ[ыае]|надбавк[аи]|подписк[аи]|бонус[аов])/iu;

export function isSupplementalProductTerms(raw: string, parent: string, title = ""): boolean {
  const page = new URL(raw);
  return (
    page.protocol === "https:" &&
    isBankDocumentLink(raw, parent) &&
    ((isAlfaAccountPage(parent) &&
      page.origin === "https://alfabank.ru" &&
      /^\/make-money\/savings-account\/alfa-sprint\/?$/.test(page.pathname)) ||
      (isSberSavingsAccountPage(new URL(parent)) && isSberCardPurchaseFaq(page)) ||
      supplementalTitle.test(title))
  );
}

/** A bank may serve documents on a separate host. Trust only known document paths. */
export function isBankDocumentLink(raw: string, parent: string): boolean {
  const link = new URL(raw);
  const origin = new URL(parent);
  if (isSberPublicUrl(origin)) return isSberPublicUrl(link);
  const bankHost = origin.hostname.replace(/^www\./, "");
  const host = link.hostname.replace(/^www\./, "");
  if (host === bankHost || host.endsWith(`.${bankHost}`)) return true;
  return (
    bankHost === "alfabank.ru" &&
    link.protocol === "https:" &&
    !link.port &&
    !link.username &&
    !link.password &&
    link.hostname === "alfabank.servicecdn.ru" &&
    /^\/site-upload\/(?:[a-z0-9_-]+\/)*[a-z0-9._-]+\.pdf$/i.test(link.pathname)
  );
}

// Shared by text extraction and link discovery: product content must not include the site menu.
export function removeSiteNavigation($: CheerioAPI) {
  $(
    "header,nav,footer,[role='navigation'],[role='menu'],[role='banner'],.header-widget,.footer-widget,.deposit-calc-nova"
  ).remove();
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
    /^\/about\/(?:annual_report|annual-report|riskinfo)(?:\/|$)/iu.test(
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
    /правила.{0,40}комплексного.{0,30}банковского.{0,30}обслуживания|(?:типов.{0,12}(?:договор|форма)|договор).{0,30}комплексного.{0,30}обслуживания|тариф.{0,80}пакет.{0,20}услуг|завещательн.{0,25}распоряжен/iu.test(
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
    if (links.size > SOURCE_LINK_SCAN_LIMIT) return false;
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
    const file = url(href, base);
    if (
      file &&
      documentFile.test(new URL(file).pathname) &&
      /^(?:тарифы?|паспорт(?:\s+продукта)?|(?:полные|подробные)?\s*условия(?:\s+вклада)?|действующие\s+с\s+\d)/iu.test(
        title
      )
    ) {
      let box = $(a).parent();
      for (
        let depth = 0;
        depth < 6 && box.length && box.text().replace(/\s+/g, " ").trim().length < 750;
        depth++, box = box.parent()
      ) {
        const headings = [
          ...new Set(
            box
              .find(`${cardHeadingSelector},p`)
              .toArray()
              .flatMap((item) => {
                const value = $(item).text().replace(/\s+/g, " ").trim();
                return item.tagName !== "p" || /^«[^»]{2,120}»$/.test(value) ? [value] : [];
              })
              .filter((value) => value && !metricLabel.test(value))
          )
        ];
        if (headings.length > 1) break;
        if (
          headings[0] &&
          (namedCatalogProduct(headings[0]) || /^«[^»]{2,120}»$/.test(headings[0])) &&
          !title.includes(headings[0])
        ) {
          title = `${headings[0]} — ${title}`;
          break;
        }
      }
    }
    const text = `${title} ${href}`;
    if (
      /политик.{0,30}(конфиденц|персональн)|обработк.{0,20}персональн|privacy|cookie|лицензи|реквизит|налогов.{0,10}резидент|соглашени.{0,60}электронн.{0,15}подпис/iu.test(
        text
      )
    )
      return;
    if (
      /архив|archive|утратил[аи]? силу|не действу|действовавш/iu.test(text) ||
      $(a).closest('[class*="archive"], [id*="archive"]').length
    )
      return;
    const target = url(href, base);
    if (!target || target === url(base)) return;
    if (
      isSberPublicUrl(new URL(base)) &&
      /\/(?:foreign_agent|284_fz)\.pdf$/i.test(new URL(target).pathname)
    )
      return;
    if (
      isSupplementalProductTerms(target, base, title) ||
      /\.(pdf|docx?|xlsx?|odt|ods|csv)(?:[?#]|$)/i.test(href) ||
      /тариф|процентн.{0,15}став|условия.{0,20}(вклад|счет|счёт)|tariff|rates/iu.test(text)
    )
      links.set(target, title.slice(0, 300));
  });
  return [...links].map(([url, title]) => ({ url, title }));
}

/** Catalog navigation is needed for discovery, while tariff extraction excludes menus. */
export function discoverCatalogLinks(html: string, base: string): CatalogSourceLink[] {
  const $ = load(html);
  const baseUrl = new URL(base);
  const sberCatalog = isSberCatalogPage(baseUrl);
  $("script,style,template,noscript").remove();
  const links = new Map<string, CatalogSourceLink>();
  $("a[href]").each((_, element) => {
    if (links.size >= 500) return false;
    const target = url($(element).attr("href") ?? "", base);
    if (!target || target === url(base)) return;
    const address = new URL(target);
    if (/(?:^|\/)(?:login|auth|signin|sign-in|lk)(?:\/|$)/i.test(address.pathname)) return;
    let title = (
      $(element).attr("aria-label") ||
      $(element).text() ||
      $(element).attr("title") ||
      target
    )
      .replace(/\s+/g, " ")
      .trim();
    if (
      address.origin !== baseUrl.origin &&
      /^(?:открыть|оформить|подать заявку)(?:\s|$)/iu.test(title)
    )
      return;
    let productType: CatalogSourceLink["productType"];
    if (!$(element).closest('header,nav,footer,[role="navigation"],[role="menu"]').length) {
      let card = $(element);
      for (let depth = 0; depth < 7 && card.length; depth++, card = card.parent()) {
        const headings = [
          ...new Set(
            card
              .find(cardHeadingSelector)
              .toArray()
              .map((heading) => $(heading).text().replace(/\s+/g, " ").trim())
              .filter((value) => value && !metricLabel.test(value))
          )
        ];
        if (headings.length > 1 || card.text().length > 900) break;
        const name = headings[0];
        if (!name || name.length > 150 || name.length < 4 || genericCatalogAction.test(name))
          continue;
        if (title && title !== target && !genericCatalogAction.test(title) && !title.includes(name))
          break;
        const type = namedCatalogProduct(name);
        if (!type && !catalogTopic.test(target)) continue;
        const otherLinks = card
          .find("a[href]")
          .toArray()
          .some((anchor) => {
            if (anchor === element) return false;
            const href = $(anchor).attr("href") ?? "";
            const address = url(href, base);
            const label = $(anchor).text().replace(/\s+/g, " ").trim();
            return (
              address &&
              address !== target &&
              !href.startsWith("#") &&
              new URL(address).origin === new URL(target).origin &&
              !/^(?:оформить|открыть|подать заявку|участвует в акции|об акции)/iu.test(label)
            );
          });
        if (otherLinks) break;
        title = name;
        productType = type;
        break;
      }
    }
    if (sberCatalog) {
      if (!isSberProductLink(new URL(target))) return;
      if (/^(?:(?:Подробнее|Открыть\s+онлайн)\s*)+$/iu.test(title) || title === target) {
        let card = $(element).parent();
        for (let depth = 0; depth < 7 && card.length; depth++, card = card.parent()) {
          const productLinks = new Set(
            card
              .find("a[href]")
              .toArray()
              .flatMap((anchor) => {
                const address = url($(anchor).attr("href") ?? "", base);
                return address && isSberProductLink(new URL(address))
                  ? [new URL(address).pathname]
                  : [];
              })
          );
          if (productLinks.size > 1 || card.text().length > 500) break;
          const name = card
            .find('[data-test-id="ZeroBlockTextWidget"]')
            .toArray()
            .map((node) => $(node).text().replace(/\s+/g, " ").trim())
            .find(
              (value) =>
                value.length >= 5 &&
                value.length < 100 &&
                !/^(?:до\s|от\s|с\s+(?:надбав|пополн)|без\s|на\s|для\s|ставка\s)|^[+\d]|годовых|₽/iu.test(
                  value
                )
            );
          if (name) {
            title = name;
            break;
          }
        }
      }
    }
    productType ??= namedCatalogProduct(title);
    if (!catalogTopic.test(`${title} ${target}`)) return;
    const saved = links.get(target);
    if (
      !saved ||
      productType ||
      (!saved.productType &&
        (genericCatalogAction.test(saved.title) ||
          (!sberCatalog && !genericCatalogAction.test(title)) ||
          /^(?:https?:|вклад$|накопительный$)/iu.test(saved.title)))
    )
      links.set(target, {
        url: target,
        title: title.slice(0, 300),
        ...(productType ? { productType } : {})
      });
  });
  return [...links.values()];
}
