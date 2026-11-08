import type { AiAuditSource } from "@bank-scanner/contracts/ai-rate-auditor";
import type {
  DocumentParserService,
  ParsedDocumentResult
} from "../ai-rate-auditor/document-parser.service.js";
import { readCurrencyTabRates } from "./catalog-automation-rate-matrix.js";

export const creditEuropeNames = {
  RUB: "Оптимальный в рублях",
  USD: "Оптимальный в долларах США"
} as const;
export type CreditEuropeCurrency = keyof typeof creditEuropeNames;

function officialUrl(value: string): URL | undefined {
  const url = URL.parse(value);
  if (
    url &&
    url.protocol === "https:" &&
    !url.username &&
    !url.password &&
    !url.port &&
    ["www.crediteurope.ru", "crediteurope.ru"].includes(url.hostname)
  )
    return url;
}

export function isCreditEuropeOptimalPage(value: string): boolean {
  return /^\/privately\/deposits\/vklad_optimalnyy\/?$/.test(officialUrl(value)?.pathname ?? "");
}

const normalized = (text: string) =>
  text.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
const number = (text: string) => Number(text.replace(/\s/g, "").replace(",", "."));
const currencyNames = { RUB: "рубли", USD: "доллары сша" };
const optimalTitle =
  /^оптимальный(?: на (?:\d+ (?:день|дня|дней|год|года|лет)))?(?: в долларах сша)?$/i;
const titleMatchesCurrency = (title: string, currency: CreditEuropeCurrency) =>
  optimalTitle.test(title) && /в долларах сша$/i.test(title) === (currency === "USD");
const titleKey = (title: string) =>
  normalized(title)
    .replace(/(\d+) д(?:ень|ня|ней)(?= |$)/g, "$1 дн.")
    .replace(/(\d+) (?:год|года|лет)(?= |$)/g, "$1 г.");
const amountPattern = "(?:\\d{1,3}(?: \\d{3})+|\\d+)(?:[,.]\\d{1,2})?";

function datesMatch(value: string, today: string): boolean {
  const match = /действительны с\s*\/\s*effective from\s+(\d{2})\.(\d{2})\.(\d{4})/i.exec(value);
  if (!match) return false;
  const date = `${match[3]}-${match[2]}-${match[1]}`;
  const parsed = new Date(date);
  return (
    Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(date) && date <= today
  );
}

function tariffFacts(text: string, currency: CreditEuropeCurrency, today: string) {
  const title = /вид вклада\s*«([^»]+)»/i.exec(text)?.[1];
  if (!title || !titleMatchesCurrency(normalized(title), currency)) return;
  const flat = normalized(text);
  if (!datesMatch(flat, today)) return;
  const term = /1\. срок вклада\s*\/\s*deposit term (.*?) 2\. валюта вклада/i.exec(flat)?.[1];
  const days = term
    ? [...term.matchAll(/(\d+)\s+д(?:ень|ня|ней)\s*\/\s*days/gi)].map((match) => Number(match[1]))
    : [];
  const table = /(?:^| )((?:рубли рф\/rub|доллары сша\/usd)) от\s*\/\s*from (.*?) 5\. /i.exec(flat);
  const expectedCurrency = currency === "RUB" ? "рубли рф/rub" : "доллары сша/usd";
  if (!days.length || new Set(days).size !== days.length || table?.[1] !== expectedCurrency) return;
  const parts = new RegExp(`^(${amountPattern}) ((?:\\d{1,3}(?:[,.]\\d+)?\\s*% ?)+)$`).exec(
    table[2]!
  );
  if (!parts) return;
  const rates = [...parts[2]!.matchAll(/(\d{1,3}(?:[,.]\d+)?)\s*%/g)].map((match) =>
    number(match[1]!)
  );
  if (rates.length !== days.length) return;
  const closureText = /7\. начисление процентов при досрочном.*?(?= 8\. |$)/i.exec(flat)?.[0] ?? "";
  const closureRates = [
    ...new Set(
      [...closureText.matchAll(/(\d+(?:[,.]\d+)?)\s*%/g)].map((match) => number(match[1]!))
    )
  ];
  const closureDays = [
    ...new Set(
      [...closureText.matchAll(/(\d+)\s+д(?:ень|ня|ней)/gi)].map((match) => Number(match[1]))
    )
  ];
  return {
    title,
    days,
    minimum: number(parts[1]!),
    rates,
    ...(closureRates.length > 1 && closureDays.length
      ? { earlyClosure: { rates: closureRates, days: closureDays } }
      : {})
  };
}

function termsFacts(text: string, currency: CreditEuropeCurrency, title: string) {
  const normalizedLines = text.split(/\r?\n/).map(normalized);
  const termsTitle = normalizedLines
    .find((line) => line.startsWith("название тарифа:"))
    ?.slice("название тарифа:".length);
  if (
    !termsTitle ||
    titleKey(termsTitle) !== titleKey(title) ||
    !normalizedLines.includes(`валюта вклада ${currencyNames[currency]}`)
  )
    return;
  const term = normalizedLines.find((line) => line.startsWith("срок вклада "));
  const minimum = normalizedLines.find((line) => line.startsWith("минимальная сумма "));
  const termMatch = /^срок вклада ([\d, ]+)\s+д(?:ень|ня|ней)$/.exec(term ?? "");
  const minimumMatch = new RegExp(
    `^минимальная сумма (${amountPattern}) (?:рублей|долларов сша)$`
  ).exec(minimum ?? "");
  if (!termMatch || !minimumMatch) return;
  const days = termMatch[1]!.split(",").map((day) => Number(day.trim()));
  // The numeric table immediately follows the currency and minimum headings in this format.
  const rateTable = normalizedLines
    .slice(normalizedLines.indexOf(minimum!) + 1)
    .join(" ")
    .split("порядок выплаты вкладчику процентов")[0]!;
  const rowCurrency = currency === "RUB" ? "рубли" : "доллары сша";
  const row = new RegExp(
    `${rowCurrency} от (${amountPattern}) ((?:\\d{1,3}(?:[,.]\\d+)?\\s*% ?)+)`
  ).exec(rateTable);
  if (!row || number(row[1]!) !== number(minimumMatch[1]!)) return;
  const rates = [...row[2]!.matchAll(/(\d{1,3}(?:[,.]\d+)?)\s*%/g)].map((match) =>
    number(match[1]!)
  );
  if (rates.length !== days.length) return;
  return { days, minimum: number(minimumMatch[1]!), rates };
}

function indexedFile(links: ParsedDocumentResult["links"], filename: string): string | undefined {
  const matches = new Set(
    (links ?? []).flatMap(({ url, title }) => {
      const parsed = officialUrl(url);
      return parsed?.pathname.startsWith("/upload/") &&
        parsed.pathname.endsWith(`/${filename}.pdf`) &&
        !/архив|archive|утратил/i.test(title)
        ? [parsed.href]
        : [];
    })
  );
  // A duplicate with a different URL can be another edition. Treat it as unresolved.
  if (matches.size === 1) return matches.values().next().value;
}

type IndexedGroup = {
  title: string;
  tariff: Set<string>;
  terms: Set<string>;
  passport: Set<string>;
};
const documentKinds = new Map<string, "tariff" | "terms" | "passport">([
  ["тарифы", "tariff"],
  ["условия вклада", "terms"],
  ["паспорт продукта", "passport"]
]);

function indexedGroups(links: ParsedDocumentResult["links"], currency: CreditEuropeCurrency) {
  const groups = new Map<string, IndexedGroup>();
  for (const { url, title } of links ?? []) {
    const parsed = officialUrl(url);
    if (!parsed?.pathname.startsWith("/upload/") || !parsed.pathname.endsWith(".pdf")) continue;
    const match = /^«([^»]+)» — ([^—]+)$/.exec(title);
    if (!match) continue;
    const displayTitle = match[1]!.trim();
    const key = titleKey(displayTitle);
    const type = documentKinds.get(normalized(match[2]!));
    if (!type || !titleMatchesCurrency(normalized(displayTitle), currency)) continue;
    const group = groups.get(key) ?? {
      title: displayTitle,
      tariff: new Set<string>(),
      terms: new Set<string>(),
      passport: new Set<string>()
    };
    group[type].add(parsed.href);
    groups.set(key, group);
  }
  return [...groups.values()];
}

function passportMinimum(
  text: string,
  currency: CreditEuropeCurrency,
  title: string,
  days: number[]
) {
  const lines = text.split(/\r?\n/).map(normalized);
  if (
    ![...text.matchAll(/«([^»]+)»/g)].some((match) => titleKey(match[1]!) === titleKey(title)) ||
    !lines.includes(`валюта вклада: ${currency.toLowerCase()}`)
  )
    return;
  const terms = lines.find((line) => line.startsWith("срок вклада:"));
  const amount = lines.find((line) => line.startsWith("сумма: от "));
  const termsMatch = /^срок вклада: ([\d, /]+)\s+д(?:ень|ня|ней)$/.exec(terms ?? "");
  const amountMatch = new RegExp(`^сумма: от (${amountPattern})$`).exec(amount ?? "");
  if (termsMatch?.[1]?.match(/\d+/g)?.map(Number).join() === days.join() && amountMatch)
    return number(amountMatch[1]!);
}

const onlyAddress = (addresses: Set<string>) =>
  addresses.size === 1 ? addresses.values().next().value : undefined;

type Rates = NonNullable<ParsedDocumentResult["tariffScope"]>["rates"];

function storefrontForCurrency(primary: ParsedDocumentResult, currency: CreditEuropeCurrency) {
  const rub = primary.text.search(/^Сумма вклада,\s*₽\s*$/im);
  const usd = primary.text.search(/^Сумма вклада,\s*\$\s*$/im);
  if (rub < 0 || usd <= rub) return primary;
  const tail = primary.text.slice(usd).search(/^##\s+Ваш вклад застрахован/m);
  const from = currency === "RUB" ? usd : rub;
  const to = currency === "USD" ? usd : tail < 0 ? primary.text.length : usd + tail;
  const text = primary.text.slice(0, from) + "\n[Раздел другой валюты исключён]\n" + primary.text.slice(to);
  return { ...primary, text, extractedLength: text.length };
}

export async function readCreditEuropeTariffs(
  parser: Pick<DocumentParserService, "parseFromUrl">,
  url: string,
  currency: CreditEuropeCurrency,
  signal: AbortSignal,
  primaryDocument?: ParsedDocumentResult,
  today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow" }).format(new Date())
): Promise<ParsedDocumentResult> {
  if (!isCreditEuropeOptimalPage(url))
    throw new Error("Ожидалась официальная витрина «Оптимальный».");
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(120_000)]);
  const prefix = `Кредит Европа Банк, «Оптимальный», ${currency}`;
  const documents: NonNullable<ParsedDocumentResult["documents"]> = [];
  const sources: AiAuditSource[] = [];
  const issues: string[] = [];
  let totalBytes = 0;

  async function read(address: string, format: "html" | "pdf", cached?: ParsedDocumentResult) {
    const document = cached ?? (await parser.parseFromUrl(address, 30_000, deadline));
    const landed = document.sourceUrl ?? address;
    const original = officialUrl(address);
    const destination = officialUrl(landed);
    if (
      !original ||
      !destination ||
      original.pathname.replace(/\/$/, "") !== destination.pathname.replace(/\/$/, "") ||
      document.format !== format ||
      document.incomplete ||
      document.ocr
    )
      throw new Error("Источник перенаправлен или прочитан не полностью.");
    totalBytes += document.rawBytesSize;
    if (totalBytes > 50 * 1024 * 1024) throw new Error("Документы превышают 50 МБ.");
    return document;
  }
  function add(document: ParsedDocumentResult, address: string, title: string): string {
    const id = `S${documents.length + 1}`;
    documents.push({ id, document });
    sources.push({ id, url: document.sourceUrl ?? address, title, status: "loaded" });
    return id;
  }

  const primary = await read(
    url,
    "html",
    primaryDocument?.incomplete ? undefined : primaryDocument
  );
  const storefront = readCurrencyTabRates(primary.text, currency);
  if (!storefront.length || new Set(storefront.map(({ days }) => days)).size !== storefront.length)
    throw new Error(`${prefix}. Не удалось однозначно прочитать сроки и ставки на витрине.`);
  add(storefrontForCurrency(primary, currency), url, `Витрина вклада, ${currency}`);
  const indexUrl = primary.links?.find(({ url }) =>
    /^\/privately\/deposits\/tariffs\/?$/.test(officialUrl(url)?.pathname ?? "")
  )?.url;
  if (!indexUrl) throw new Error(`${prefix}. На витрине не найден официальный раздел тарифов.`);
  const index = await read(indexUrl, "html");
  const agreement = indexedFile(primary.links, "usloviya_razmesheniya_vklada");
  if (agreement)
    add(await read(agreement, "pdf"), agreement, "Общие условия размещения срочного вклада");

  const groups = indexedGroups(index.links, currency);
  if (groups.length > 5)
    throw new Error(
      `${prefix}. Найдено больше пяти групп тарифов. Нужно проверить новые документы банка.`
    );

  const rates: Rates = [];
  const unresolved = new Set<number>();
  for (const group of groups) {
    const tariffUrl = onlyAddress(group.tariff);
    const termsUrl = onlyAddress(group.terms);
    let label = `${currency}, «${group.title}»`;
    let coveredDays: number[] = [];
    if (!tariffUrl) {
      issues.push(`${label}: в разделе банка не найден однозначный тариф.`);
      continue;
    }
    try {
      const tariff = await read(tariffUrl, "pdf");
      const facts = tariffFacts(tariff.text, currency, today);
      if (!facts || titleKey(facts.title) !== titleKey(group.title))
        throw new Error(
          "В тарифе не подтверждены название, валюта, дата действия или таблица сроков и ставок."
        );
      coveredDays = facts.days;
      label = `${currency}, ${facts.days.join(", ")} дн.`;
      if (!termsUrl) throw new Error("В разделе банка не найден однозначный документ с условиями.");
      const terms = await read(termsUrl, "pdf");
      const conditions = termsFacts(terms.text, currency, facts.title);
      if (!conditions || conditions.days.join() !== facts.days.join())
        throw new Error("Документ с условиями не подтверждает ту же валюту, продукт и сроки.");
      if (conditions.minimum !== facts.minimum) {
        let supplemental = "";
        const passportUrl = onlyAddress(group.passport);
        if (passportUrl) {
          try {
            const passport = await read(passportUrl, "pdf");
            const minimum = passportMinimum(passport.text, currency, facts.title, facts.days);
            if (minimum !== undefined)
              supplemental = ` В паспорте указан минимум ${minimum} ${currency}.`;
          } catch {
            signal.throwIfAborted();
          }
        }
        throw new Error(
          `минимум ${facts.minimum} ${currency} в тарифе и ${conditions.minimum} ${currency} в условиях банка.${supplemental}`
        );
      }
      if (conditions.rates.join() !== facts.rates.join())
        throw new Error("Ставки в тарифе и документе с условиями расходятся.");
      const sourceId = add(tariff, tariffUrl, `Тариф · ${label}`);
      const termsSourceId = add(terms, termsUrl, `Условия · ${label}`);
      for (const [i, termDays] of facts.days.entries()) {
        if (rates.some((rate) => rate.termDays === termDays)) {
          issues.push(`${currency}, ${termDays} дн.: найдено несколько действующих тарифов.`);
          continue;
        }
        rates.push({
          termDays,
          minimum: facts.minimum,
          ratePercent: facts.rates[i]!,
          sourceId,
          termsSourceId,
          ...(facts.earlyClosure ? { earlyClosure: facts.earlyClosure } : {})
        });
      }
    } catch (error) {
      signal.throwIfAborted();
      coveredDays.forEach((term) => unresolved.add(term));
      issues.push(
        `${label}: ${error instanceof Error ? error.message : "не удалось прочитать документы"}`
      );
    }
  }
  for (const cell of storefront) {
    const rate = rates.find(({ termDays }) => termDays === cell.days);
    if (!rate) {
      if (!unresolved.has(cell.days))
        issues.push(`${currency}, ${cell.days} дн.: нет согласованной пары «тариф и условия».`);
    } else if (rate.minimum !== cell.minimum || rate.ratePercent !== cell.percent)
      issues.push(
        `${currency}, ${cell.days} дн.: минимум или ставка в документах банка расходятся с витриной.`
      );
  }
  for (const { termDays } of rates) {
    if (!storefront.some(({ days }) => days === termDays))
      issues.push(
        `${currency}, ${termDays} дн.: действующий тариф найден, но срок не подтверждён на витрине.`
      );
  }
  if (issues.length) throw new Error(`${prefix}. ${issues.join(" ")}`);
  const text = documents.map(({ id, document }) => `ИСТОЧНИК ${id}\n${document.text}`).join("\n\n");
  return {
    format: "text",
    text,
    rawBytesSize: totalBytes,
    extractedLength: text.length,
    tablesFound: documents.reduce((sum, { document }) => sum + document.tablesFound, 0),
    documents,
    sources,
    tariffScope: { currencyCode: currency, rates: rates.sort((a, b) => a.termDays - b.termDays) }
  };
}
