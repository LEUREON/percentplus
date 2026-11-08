import type {
  AiProductDraftResponse,
  ProductEditorValues
} from "@bank-scanner/contracts/product-editor";
import { effectiveOpeningChannel } from "@bank-scanner/contracts/product-editor-public";
import type { AiAuditVerdict } from "@bank-scanner/contracts/ai-rate-auditor";
import { DRAFT_RATE_TEMPLATE } from "../ai-rate-auditor/product-draft-prompt.js";
import { SOURCE_RETRY_NOTE } from "../ai-rate-auditor/document-parser.service.js";
import { isSberDepositPath, isSberPublicUrl } from "../ai-rate-auditor/sber-public-sources.js";
import {
  namedCatalogProduct,
  type CatalogSourceLink
} from "../ai-rate-auditor/source-discovery.js";

export function parseAutomationJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*\n([\s\S]*?)\n\s*```$/i.exec(trimmed);
  return JSON.parse(fenced ? fenced[1]! : trimmed);
}

export const normalizeProductName = (value: string) =>
  value
    .normalize("NFKC")
    .toLocaleLowerCase("ru")
    .replace(/ё/g, "е")
    .replace(/[«»„“”"']/g, "")
    .replace(/\s+/g, " ")
    .trim();
export function canonicalProductUrl(raw: string): string {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    throw new Error("Нужен официальный HTTPS-источник");
  if (isSberPublicUrl(url) && isSberDepositPath(url.pathname)) url.hostname = "digital.sber.ru";
  if (["psbank.ru", "www.psbank.ru"].includes(url.hostname))
    url.pathname = url.pathname.replace(/^\/personal\/personal\/(?=saving(?:saccount)?(?:\/|$))/, "/personal/");
  url.hash = "";
  for (const name of [...url.searchParams.keys()])
    if (/^(utm_|yclid|gclid)/i.test(name)) url.searchParams.delete(name);
  url.searchParams.sort();
  return url.href.replace(/\/$/, "");
}
export function sameBankHost(raw: string, official: string): boolean {
  try {
    const origin = new URL(official);
    const host = origin.hostname.replace(/^www\./, "");
    const url = new URL(canonicalProductUrl(raw));
    if (isSberPublicUrl(origin)) return isSberPublicUrl(url);
    return url.hostname === host || url.hostname.endsWith(`.${host}`);
  } catch {
    return false;
  }
}
export const normalizeQuote = (value: string) =>
  value.normalize("NFKC").replace(/\s+/g, " ").trim();
export function nonProductCatalogOffer(name: string, url: string): boolean {
  return (
    /\/(?:service-for-saving|alfa-sprint|deposit[-_]insurance|stra(?:kh|h)ovanie[-_]vkladov)(?:\/|$)/i.test(
      new URL(url).pathname
    ) ||
    /^(?:накопительный спринт|калькулятор (?:вклада|дохода|накоплений)|страхование вкладов|ваш вклад застрахован[.!]?|налогообложение доходов по вкладам|информация о процентных ставках по договорам банковского вклада.*)$/u.test(
      normalizeProductName(name)
    )
  );
}
export function discoveryEvidence(
  name: string,
  url: string,
  quote: string,
  pages: Array<{ url?: string; text: string; links: CatalogSourceLink[] }>,
  productType?: ProductEditorValues["productType"]
): boolean {
  const normalizedName = normalizeProductName(name);
  if (normalizedName.length < 3) return false;
  const normalizedQuote = normalizeProductName(quote);
  return pages.some((page) => {
    const links = page.links.filter((link) => canonicalProductUrl(link.url) === url);
    const named = links.filter(({ productType }) => productType);
    if (named.length)
      return named.some(
        (link) =>
          normalizeProductName(link.title) === normalizedName &&
          (!productType || link.productType === productType)
      );
    return (
      links.some((link) => normalizeProductName(link.title) === normalizedName) ||
      ((links.length > 0 || (page.url && canonicalProductUrl(page.url) === url)) &&
        quote.trim().length >= 3 &&
        normalizedQuote.includes(normalizedName) &&
        normalizeProductName(page.text).includes(normalizedQuote))
    );
  });
}

export function sharedProductSource(
  name: string,
  productType: ProductEditorValues["productType"],
  url: string,
  pages: InventoryPage[]
): boolean {
  return pages.some((page) => {
    if (canonicalProductUrl(page.url) !== url) return false;
    const names = new Map(
      page.text.split("\n").flatMap((line) => {
        const heading = /^#{1,5}\s+(.+)$/.exec(line)?.[1]?.trim();
        const type = heading && namedCatalogProduct(heading);
        return type ? [[normalizeProductName(heading), type] as const] : [];
      })
    );
    return names.size > 1 && names.get(normalizeProductName(name)) === productType;
  });
}
export interface InventoryPage {
  url: string;
  text: string;
  links: CatalogSourceLink[];
}
export function* inventoryPrompts(pages: InventoryPage[], maxChars: number): Generator<string> {
  const checkedAt = new Date().toISOString();
  const pack = (pageList: InventoryPage[]) => JSON.stringify({ checkedAt, pages: pageList });
  const full = pack(pages);
  if (full.length <= maxChars) {
    yield full;
    return;
  }
  for (const page of pages) {
    if (pack([page]).length <= maxChars) {
      yield pack([page]);
      continue;
    }
    const linkGroups: InventoryPage["links"][] = [];
    let group: InventoryPage["links"] = [];
    for (const link of page.links) {
      if (JSON.stringify([...group, link]).length > maxChars / 3 && group.length) {
        linkGroups.push(group);
        group = [];
      }
      group.push(link);
    }
    if (group.length || !linkGroups.length) linkGroups.push(group);
    for (const links of linkGroups) {
      const overhead = pack([{ ...page, text: "", links }]).length;
      const chunkSize = Math.floor((maxChars - overhead) / 6);
      if (chunkSize < 100)
        throw new Error("Лимит текста слишком мал для ссылки каталога. Увеличьте лимит входа ИИ.");
      const overlap = Math.min(200, Math.floor(chunkSize / 4));
      for (let offset = 0; offset < Math.max(1, page.text.length); offset += chunkSize - overlap) {
        const text = page.text.slice(offset, offset + chunkSize);
        yield pack([{ ...page, text, links }]);
        if (offset + chunkSize >= page.text.length) break;
      }
    }
  }
}
const closureTitle = '(?:«([^»]{1,180})»|"([^"]{1,180})"|([^.!?;:]{1,180}?))';
function closurePatterns(nominative: string, genitive: string, plural: string): RegExp[] {
  const newProducts = `(?:новых\\s+)?${plural}`;
  return [
    `(?:^|[\\s:])${nominative}\\s+${closureTitle}\\s+(?:больше\\s+)?(?:недоступен\\s+для\\s+открытия|закрыт\\s+для\\s+(?:открытия|новых\\s+клиентов))`,
    `(?:открытие|оформление)\\s+${genitive}\\s+${closureTitle}\\s+(?:прекращено|недоступно)`,
    `при[её]м\\s+${newProducts}\\s+(?:по\\s+(?:тарифу|программе)\\s+)?${closureTitle}\\s+(?:прекращ[её]н|закрыт)`,
    `^${closureTitle}\\s*[—:–]\\s*при[её]м\\s+${newProducts}\\s+(?:прекращ[её]н|закрыт)`
  ].map((pattern) => new RegExp(pattern, "iu"));
}
const closingStatements = {
  deposit: closurePatterns("вклад", "вклада", "вкладов"),
  savings_account: closurePatterns(
    "(?:накопительный\\s+)?сч[её]т",
    "(?:накопительного\\s+)?сч[её]та",
    "(?:накопительных\\s+)?сч[её]тов"
  )
};

function closureStatements(
  name: string,
  text: string,
  productType?: ProductEditorValues["productType"]
): string[] {
  if (!/недоступ|закрыт|прекращ/iu.test(text)) return [];
  const patterns = productType
    ? closingStatements[productType]
    : Object.values(closingStatements).flat();
  const cleanName = (value: string) =>
    normalizeProductName(value).replace(/^(?:вклад|накопительный счет)\s+/, "");
  const expected = cleanName(name);
  if (!expected) return [];
  return text.split(/(?<=[.!?])\s+(?=[А-ЯЁA-Z«])|\n{2,}/u).flatMap((part) => {
    const statement = normalizeQuote(part);
    if (
      /временн|на время|возобнов|(?:только|отдельных)\s+(?:в |региона)|в (?:отделени[иях]|офис[еах]|приложении)|(?:через|только)\s+(?:интернет|онлайн|банкомат)/iu.test(
        statement
      )
    )
      return [];
    return patterns.some((pattern) => {
      const match = pattern.exec(statement);
      return match && cleanName(match[1] ?? match[2] ?? match[3]!) === expected;
    })
      ? [statement]
      : [];
  });
}

export function hasClosureNotice(
  name: string,
  text: string,
  productType: ProductEditorValues["productType"]
): boolean {
  return closureStatements(name, text, productType).length > 0;
}

export function confirmedClosure(
  name: string,
  quote: string,
  text: string,
  effectiveDate: string,
  productType?: ProductEditorValues["productType"]
): boolean {
  if (quote.length < 20 || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) return false;
  const localDate = Date.parse(`${effectiveDate}T00:00:00+03:00`);
  const calendarDate = new Date(`${effectiveDate}T00:00:00Z`);
  if (
    !Number.isFinite(localDate) ||
    localDate > Date.now() ||
    calendarDate.toISOString().slice(0, 10) !== effectiveDate
  )
    return false;
  const [year, month, day] = effectiveDate.split("-").map(Number) as [number, number, number];
  const months = [
    "января",
    "февраля",
    "марта",
    "апреля",
    "мая",
    "июня",
    "июля",
    "августа",
    "сентября",
    "октября",
    "ноября",
    "декабря"
  ];
  const dateForms = [
    effectiveDate,
    `${String(day).padStart(2, "0")}.${String(month).padStart(2, "0")}.${year}`,
    `${day}.${month}.${year}`,
    `${day} ${months[month - 1]} ${year}`
  ];
  const datePattern = new RegExp(
    `(?:^|[^0-9])(?:${dateForms.map((value) => value.replace(/\./g, "\\.")).join("|")})(?![0-9])`,
    "iu"
  );
  const original = closureStatements(name, text, productType);
  return closureStatements(name, quote, productType).some(
    (statement) =>
      datePattern.test(statement) && original.some((source) => source.includes(statement))
  );
}
export function emptyAutomationValues(
  bankPublicId: string,
  name: string,
  url: string,
  productType: ProductEditorValues["productType"]
): ProductEditorValues {
  const operation = { enabled: false, text: "", hasConditions: false, conditions: "" };
  return {
    schemaVersion: 1,
    bankPublicId,
    name,
    productType,
    currencyCode: "RUB",
    openingChannel: "any",
    minAmountOnline: null,
    minAmountBranch: null,
    minAmountAtm: null,
    rates: [
      {
        ...structuredClone(DRAFT_RATE_TEMPLATE),
        termEnabled: productType === "deposit",
        calculationDays: productType === "savings_account" ? 30 : null
      }
    ],
    operations: {
      replenishment: { ...operation },
      withdrawal: { ...operation },
      renewal: { ...operation }
    },
    earlyClosure: { kind: "recalculate", rate: null, rateInput: "", descriptions: {} },
    conditions: { enabled: false, items: [] },
    interestPayment: {
      frequency: "",
      frequencyDescription: "",
      destination: "",
      destinationDescription: ""
    },
    actionLinks: [{ id: "main", label: "На сайт банка", url, showOnCard: true }]
  };
}
export function isBlockingDraftWarning(message: string): boolean {
  return (
    message !== "Страница прочитана после выполнения JavaScript в браузере." &&
    message !== "PDF получен после проверки доступа в браузере." &&
    message !== SOURCE_RETRY_NOTE &&
    !message.startsWith("Общий справочный документ пропущен:") &&
    !/^(?:Оформление цитаты из S\d+ сверено с источником; показана исходная формулировка\.|Проверка условий: убрано повторяющихся пунктов — \d+\. Полные формулировки и отличающиеся условия сохранены\.|OCR: текст распознан, числа сверяются моделью с исходным PDF\.)$/.test(
      message
    )
  );
}
export function publicationBlockers(
  result: AiProductDraftResponse,
  verdict: AiAuditVerdict
): string[] {
  const blockers = result.warnings.filter(isBlockingDraftWarning);
  // ATM-only rates need their own machine-readable opening channel for filtering and calculations.
  const atm = /(?:^|[^\p{L}])банкомат[а-яё]*(?!\p{L})/iu;
  if (
    result.values.rates.some((row) => {
      if (effectiveOpeningChannel(result.values, row) === "atm") return false;
      const label = [row.variantName, row.customTitle].filter(Boolean).join(" ");
      return (
        (atm.test(label) && !/(?:офис|отделени)/iu.test(label)) ||
        row.conditions?.some(({ description }) =>
          /(?:только|исключительно)\s+(?:в|через)\s+банкомат/iu.test(description)
        )
      );
    })
  )
    blockers.push("Укажите канал «Банкомат» для ставки с открытием через банкомат.");
  for (const section of ["basics", "payment", "operations", "closure"])
    if (!result.evidence.some((item) => item.section === section))
      blockers.push(`Не подтверждён раздел ${section}`);
  if (
    result.values.conditions.enabled &&
    !result.evidence.some((item) => item.section === "conditions")
  )
    blockers.push("Не подтверждены общие условия");
  if (
    !verdict.comparisons?.length ||
    verdict.comparisons.some(
      (item) =>
        item.status !== "matched" ||
        !item.evidenceVerified ||
        item.confidence !== "high" ||
        !item.comparable
    )
  )
    blockers.push("Независимая сверка ставок не завершена");
  if (
    verdict.status === "error" ||
    verdict.conditionReview?.changed ||
    verdict.conditionReview?.unverified
  )
    blockers.push("Условия или источник требуют дополнительной проверки");
  return blockers;
}
