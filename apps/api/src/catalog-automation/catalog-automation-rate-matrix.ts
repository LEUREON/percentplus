import {
  productRateKind,
  type AiProductDraftResponse,
  type ProductEditorValues
} from "@bank-scanner/contracts/product-editor";
import {
  effectiveOpeningChannel,
  minimumRateAmount,
  rateDurationMode,
  rateInterestPayment
} from "@bank-scanner/contracts/product-editor-public";
import type { ParsedDocumentResult } from "../ai-rate-auditor/document-parser.service.js";

type Channel = "online" | "branch" | "atm";
type Payment = "monthly" | "at_maturity";
type Cell = {
  days: number;
  percent: number;
  minimum: number;
  channel?: Channel;
  payment?: Payment;
};

const normalize = (text: string) => text.normalize("NFKC").toLowerCase().replace(/ё/g, "е");
const nameOf = (text: string) =>
  normalize(text)
    .replace(/^вклад\s+|[«»"“”]/g, "")
    .trim();
const decimal = (text: string) => Number(text.replace(",", "."));
const percentPattern = /^\d{1,3}(?:[,.]\d{1,4})?\s*%$/;
const dayPattern = /^(\d{1,5})\s+д(?:ень|ня|ней)$/i;
const moneyPattern = /^(\d{1,3}(?: \d{3})+|\d+)(?:[,.]\d{1,2})?$/;
const amount = (text: string) => decimal(text.replace(/ /g, ""));
const channelNames = { online: "онлайн", branch: "отделение", atm: "банкомат" };

function productSections(lines: string[], name: string): string[][] {
  const result: string[][] = [];
  let section: string[] | undefined;
  for (const line of lines) {
    const headings = [...line.matchAll(/«([^»]+)»/g)].map((match) => nameOf(match[1]!));
    if (
      /^(?:#+\s+)?вклад\s+«[^»]+»(?:\s*\/\s*«[^»]+»)*(?:\s+в\s+(?:рублях|валюте))?$/i.test(line) ||
      /^«[^»]+»$/.test(line)
    ) {
      section = headings.includes(name) ? [] : undefined;
      if (section) result.push(section);
    }
    if (section) section.push(line);
  }
  return result;
}

function paymentCells(lines: string[], currency: string): Cell[] {
  const minimum = lines
    .find((line) => /^\d+ сумма и валюта вклада от /i.test(line))
    ?.match(/от\s+(\d+(?: \d{3})*)\s+(рублей|долларов)/i);
  const header = lines.findIndex((line) => /^(?:% (?:ежемесячно|в конце срока)\s*)+$/i.test(line));
  if (!minimum || header < 0) return [];
  const payments = [...lines[header]!.matchAll(/% (ежемесячно|в конце срока)/gi)].map(
    (match): Payment => (normalize(match[1]!) === "ежемесячно" ? "monthly" : "at_maturity")
  );
  const currencies = new Map([
    ["USD", 0],
    ["EUR", 1],
    ["CNY", 2]
  ]);
  const foreignColumn = currencies.get(currency);
  const rubles = currency === "RUB" && normalize(minimum[2]!) === "рублей";
  const foreign =
    foreignColumn !== undefined &&
    normalize(minimum[2]!) === "долларов" &&
    /^долл\. сша евро юань долл\. сша евро юань$/i.test(lines[header + 1] ?? "");
  const channelHeader = lines[header - 1] ?? "";
  const splitChannels = /^«[^»]+ online» «[^»]+»$/i.test(channelHeader);
  const sharedChannels = /^«[^»]+ online»\s*\/\s*«[^»]+»$/i.test(channelHeader);
  if (
    !(rubles && payments.length === 4 && splitChannels) &&
    !(foreign && payments.length === 2 && sharedChannels)
  )
    return [];

  const cells: Cell[] = [];
  for (const line of lines.slice(header + (foreign ? 2 : 1))) {
    const [term, ...rates] = line.split(" ");
    if (
      !term ||
      !/^\d{1,5}$/.test(term) ||
      rates.length !== (foreign ? 6 : 4) ||
      !rates.every((rate) => rate === "-" || percentPattern.test(rate))
    )
      break;
    for (const [index, payment] of payments.entries()) {
      const rate = rates[foreign ? index * 3 + foreignColumn! : index]!;
      if (rate === "-") continue;
      const common = {
        days: Number(term),
        minimum: amount(minimum[1]!),
        percent: decimal(rate.slice(0, -1)),
        payment
      };
      if (foreign) {
        cells.push({ ...common, channel: "online" }, { ...common, channel: "branch" });
      } else {
        cells.push({ ...common, channel: index < 2 ? "online" : "branch" });
      }
    }
  }
  return cells;
}

function atmCells(lines: string[]): Cell[] {
  const header = lines.findIndex((line) => /^срок вклада в днях$/i.test(line));
  if (header < 0 || !/^рубли$/i.test(lines[header + 2] ?? "")) return [];
  const terms = lines[header + 1]?.split(" ") ?? [];
  if (!terms.length || !terms.every((term) => /^\d{1,5}$/.test(term))) return [];
  const tariff = lines.slice(header + 3, header + 13);
  if (
    !tariff.some((line) => /^\* открытие вклада на указанную сумму .*в банкомате\.?$/i.test(line))
  )
    return [];
  const starred = tariff.filter((line) => /^\d[\d ]+\* /.test(line));
  if (starred.length !== 1) return [];
  const [minimum, rawRates] = starred[0]!.split("* ");
  const rates = rawRates?.split(" ") ?? [];
  if (
    !minimum ||
    !moneyPattern.test(minimum) ||
    rates.length !== terms.length ||
    !rates.every((rate) => /^\d{1,3}[,.]\d{1,4}$/.test(rate))
  )
    return [];
  return terms.map((term, index) => ({
    days: Number(term),
    percent: decimal(rates[index]!),
    minimum: amount(minimum),
    channel: "atm",
    ...(/выплата процентов в конце срока вклада/i.test(lines.join(" "))
      ? { payment: "at_maturity" as const }
      : {})
  }));
}

function tableCells(lines: string[], currency: string): Cell[] {
  if (currency !== "RUB") return [];
  const tables = lines.flatMap((line, index) =>
    /^\| сумма\/срок вклада \|/i.test(line) ? [index] : []
  );
  const first = tables[0];
  if (first === undefined) return [];
  const heading = lines.slice(Math.max(0, first - 6), first);
  const tabs = heading.filter((line) => /^(?:офис|отделение|онлайн)$/i.test(line));
  if (tabs.length !== tables.length || new Set(tabs.map(normalize)).size !== tables.length)
    return [];
  const payment = lines.some((line) => /^\| выплата процентов \| в конце срока /i.test(line))
    ? "at_maturity"
    : undefined;
  return tables.flatMap((index, tab) => {
    const terms = lines[index]!.split("|")
      .slice(2, -1)
      .map((part) => dayPattern.exec(part.trim()));
    if (!terms.length || terms.some((term) => !term)) return [];
    const channel = normalize(tabs[tab]!) === "онлайн" ? "online" : "branch";
    const cells: Cell[] = [];
    for (const line of lines.slice(index + 2)) {
      if (!line.startsWith("|")) break;
      const [label, ...rates] = line
        .split("|")
        .slice(1, -1)
        .map((part) => part.trim());
      // Asterisked amounts have their own channel, proven by the corresponding PDF footnote.
      const minimum =
        label?.match(/^от (\d+(?: \d{3})*)( тыс\.)? ₽$/i) ??
        (channel === "online"
          ? label?.match(/^от \d+(?: \d{3})*(?: тыс\.)?\* \/ от (\d+(?: \d{3})*)( тыс\.)? ₽$/i)
          : undefined);
      if (
        !minimum ||
        rates.length !== terms.length ||
        !rates.every((rate) => percentPattern.test(rate))
      )
        continue;
      for (const [column, term] of terms.entries()) {
        cells.push({
          days: Number(term![1]),
          percent: decimal(rates[column]!.slice(0, -1)),
          minimum: amount(minimum[1]!) * (minimum[2] ? 1000 : 1),
          channel,
          ...(payment ? { payment } : {})
        });
      }
    }
    return cells;
  });
}

function currencyTabCells(lines: string[], currency: string): Cell[] {
  const symbol = currency === "RUB" ? "₽" : currency === "USD" ? "$" : null;
  if (!symbol) return [];
  return lines.flatMap((line, index) => {
    if (normalize(line) !== `сумма вклада, ${symbol}`) return [];
    const minimum = lines[index + 1]?.match(/^#{1,6}\s+от (.+)$/i)?.[1];
    if (!minimum || !moneyPattern.test(minimum)) return [];
    const cells: Cell[] = [];
    for (let row = index + 2; row < lines.length - 1; row += 2) {
      const days = dayPattern.exec(lines[row]!);
      const rate = lines[row + 1]!;
      if (!days || !percentPattern.test(rate)) break;
      cells.push({
        days: Number(days[1]),
        percent: decimal(rate.slice(0, -1)),
        minimum: amount(minimum)
      });
    }
    return cells;
  });
}

export function readCurrencyTabRates(text: string, currency: string): Cell[] {
  return currencyTabCells(documentLines(text), currency);
}

const documentLines = (text: string) =>
  text
    .normalize("NFKC")
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/[ \t]+/g, " "));

function scopedRateBlockers(
  values: ProductEditorValues,
  scope: NonNullable<ParsedDocumentResult["tariffScope"]>,
  evidence?: AiProductDraftResponse["evidence"]
): string[] {
  if (values.currencyCode !== scope.currencyCode || values.productType !== "deposit")
    return [`Для этой карточки подтверждены тарифы только по вкладу в ${scope.currencyCode}.`];
  const label = (days: number | null) => `${scope.currencyCode}, ${days ?? "неизвестный срок"} дн.`;
  const issues = values.rates.flatMap((row) => {
    const days = row.termFromDays;
    if (
      row.termEnabled === false ||
      (row.termMode === "range" && row.termToDays !== days) ||
      !scope.rates.some((rate) => rate.termDays === days)
    )
      return [`${label(days)}: срок строки не подтверждён тарифом.`];
    return [];
  });
  for (const rate of scope.rates) {
    const rows = values.rates.filter((row) => row.termFromDays === rate.termDays);
    if (
      !rows.length ||
      rows.some(
        (row) =>
          rateDurationMode(row) !== "all" ||
          row.ratePercent !== rate.ratePercent ||
          minimumRateAmount(values, row) !== rate.minimum ||
          (row.amountEnabled !== false && row.amountTo !== null)
      )
    ) {
      issues.push(
        `${label(rate.termDays)}: в карточке должна быть ставка ${rate.ratePercent}% от ${rate.minimum} ${scope.currencyCode}.`
      );
      continue;
    }
    const closure = rate.earlyClosure;
    if (
      closure &&
      (!["custom", "conditional"].includes(values.earlyClosure.kind) ||
        rows.some((row) => {
          const descriptions = (row.conditions ?? [])
            .filter(({ title, description }) => /досрочн/i.test(`${title} ${description}`))
            .map(({ title, description }) => `${title} ${description}`)
            .join(" ");
          const days = new Set(
            [
              ...descriptions.matchAll(
                /\b(\d+)(?:-(?:го|й))?\s*(?:(?:[–—-]|по|до)\s*(\d+)(?:-(?:го|й))?\s*)?д(?:ень|ня|ней|ням|н\.)/gi
              )
            ].flatMap((match) => match.slice(1).filter(Boolean).map(Number))
          );
          const percents = new Set(
            [...descriptions.matchAll(/(\d+(?:[,.]\d+)?)\s*%/g)].map((match) => decimal(match[1]!))
          );
          return (
            closure.days.some((day) => !days.has(day)) ||
            closure.rates.some((percent) => !percents.has(percent))
          );
        }))
    )
      issues.push(
        `${label(rate.termDays)}: перенесите из ${rate.sourceId} отдельные интервалы и ставки досрочного закрытия в условия этой строки.`
      );
    if (
      evidence &&
      rows.some((row) => {
        const sourceIds = new Set(
          evidence
            .filter((entry) => entry.section === `rates:${row.id}`)
            .map(({ sourceId }) => sourceId)
        );
        return !sourceIds.has(rate.sourceId) || !sourceIds.has(rate.termsSourceId);
      })
    )
      issues.push(
        `${label(rate.termDays)}: нужны цитаты именно из тарифа ${rate.sourceId} и условий ${rate.termsSourceId}.`
      );
  }
  return issues;
}

export function rateMatrixBlockers(
  values: ProductEditorValues,
  doc: ParsedDocumentResult,
  evidence?: AiProductDraftResponse["evidence"]
): string[] {
  if (doc.tariffScope) return scopedRateBlockers(values, doc.tariffScope, evidence);
  if (values.productType !== "deposit") return [];
  const documents = doc.documents ?? [{ id: "S1", document: doc }];
  const name = nameOf(values.name);
  return documents.flatMap(({ id, document }, index) => {
    if (document.ocr || document.incomplete) return [];
    const lines = documentLines(document.text);
    const sections = productSections(lines, name);
    // Only read the first HTML source as a product page. Other HTML sources may be catalogs.
    const cells =
      document.format === "html" && index === 0 && sections.length
        ? [
            ...tableCells(lines, values.currencyCode),
            ...currencyTabCells(lines, values.currencyCode)
          ]
        : document.format === "pdf"
          ? sections.flatMap((section) => [
              ...paymentCells(section, values.currencyCode),
              ...(values.currencyCode === "RUB" ? atmCells(section) : [])
            ])
          : [];
    const missing = cells.filter(
      (cell) =>
        !values.rates.some((row) => {
          if (
            row.termEnabled === false ||
            row.termFromDays !== cell.days ||
            (row.termMode === "range" && row.termToDays !== cell.days) ||
            rateDurationMode(row) !== "all" ||
            !["base", "custom"].includes(productRateKind(row)) ||
            row.ratePercent !== cell.percent
          )
            return false;
          const channel = effectiveOpeningChannel(values, row);
          if (
            cell.channel &&
            channel !== cell.channel &&
            (channel !== "any" || cell.channel === "atm")
          )
            return false;
          if (
            minimumRateAmount(values, row, cell.channel ?? channel) !== cell.minimum ||
            (row.amountEnabled !== false && row.amountTo !== null)
          )
            return false;
          const payment = rateInterestPayment(values, row).frequency;
          return (
            !cell.payment ||
            payment === cell.payment ||
            (cell.payment === "monthly" && payment === "calendar_monthly")
          );
        })
    );
    if (!missing.length) return [];
    const descriptions = missing
      .slice(0, 24)
      .map(({ days, percent, minimum, channel, payment }) =>
        [
          `${days} дн.`,
          `от ${minimum} ${values.currencyCode}`,
          `${percent}%`,
          channel && channelNames[channel],
          payment === "monthly" ? "ежемесячно" : payment === "at_maturity" ? "в конце срока" : null
        ]
          .filter(Boolean)
          .join(" / ")
      );
    return [
      `Тарифная таблица ${id} покрыта не полностью (${missing.length} из ${cells.length}): ${descriptions.join("; ")}`
    ];
  });
}
