import { Injectable } from "@nestjs/common";
import { PDFParse } from "pdf-parse";
import mammoth from "mammoth";
import ExcelJS from "exceljs";
import { parse } from "csv-parse/sync";
import { unzipSync } from "fflate";
import { load } from "cheerio";
import type { AiAuditDiagnostics, AiAuditSource } from "@bank-scanner/contracts/ai-rate-auditor";
import { AI_AUDITOR_LIMITS } from "@bank-scanner/contracts/ai-rate-auditor";
import {
  discoverLinks,
  discoverCatalogLinks,
  type CatalogSourceLink,
  isBankDocumentLink,
  isDirectTariffFile,
  isSupplementalProductTerms,
  isTariffIndex,
  namedCatalogProduct,
  promptUrls,
  removeSiteNavigation,
  SOURCE_LINK_SCAN_LIMIT,
  sourceLinkScore,
  tariffBelongsToProduct
} from "./source-discovery.js";
import { AuditRequestError } from "./audit-request-error.js";
import { psbTariffModelText } from "./psb-tariff-text.js";
import { safeHttp } from "./safe-http.js";
import {
  browserExecutablePath,
  renderBankDocument,
  renderBankPage
} from "./browser-reader.service.js";
import { checkOcrAvailability, recognizePage } from "./document-ocr.js";
import {
  isSberCardPurchaseFaq,
  isSberProductLink,
  isSberPublicBrowserPage,
  SBER_CARD_PURCHASE_FAQ
} from "./sber-public-sources.js";

export interface ParsedDocumentResult {
  text: string;
  modelText?: string;
  format: "html" | "pdf" | "docx" | "xlsx" | "csv" | "text" | "image" | "odt" | "ods" | "unknown";
  rawBytesSize: number;
  extractedLength: number;
  tablesFound: number;
  pdfBase64?: string;
  inlineData?: { mimeType: string; data: string };
  warnings?: string[];
  sourceUrl?: string;
  links?: Array<{ url: string; title: string }>;
  catalogLinks?: CatalogSourceLink[];
  sources?: AiAuditSource[];
  documents?: Array<{ id: string; document: ParsedDocumentResult }>;
  tariffScope?: {
    currencyCode: string;
    rates: Array<{
      termDays: number;
      minimum: number;
      ratePercent: number;
      sourceId: string;
      termsSourceId: string;
      earlyClosure?: { rates: number[]; days: number[] };
    }>;
  };
  incomplete?: boolean;
  retryableAccess?: boolean;
  pages?: Array<{ number: number; text: string; hasText: boolean }>;
  ocr?: { pages: number[]; confidence: number };
}
export const SOURCE_REQUEST_TIMEOUT_MS = 40000;
export const SOURCE_COLLECTION_TIMEOUT_MS = 120000;
export const SOURCE_RETRY_NOTE = "Источник прочитан после автоматического повтора загрузки.";
function transientSourceError(error: unknown): boolean {
  const code = error instanceof AuditRequestError ? (error.details.code ?? "") : "";
  return (
    /^(?:HTTP_(?:408|500|502|503|504)|REQUEST_TIMEOUT|UND_ERR_(?:CONNECT_TIMEOUT|SOCKET)|ECONNRESET|ETIMEDOUT|EAI_AGAIN)$/.test(
      code
    ) ||
    (error instanceof Error &&
      /net::ERR_(?:PROXY_CONNECTION_FAILED|CONNECTION_RESET|TIMED_OUT|CONNECTION_CLOSED)/.test(
        error.message
      ))
  );
}
export class SourceCollectionError extends Error {
  constructor(
    message: string,
    readonly sources: AiAuditSource[],
    readonly diagnostics: AiAuditDiagnostics
  ) {
    super(message);
  }
}
const MAX_BYTES = AI_AUDITOR_LIMITS.maxDocumentBytes;
const MAX_TEXT = 2_000_000;
function bankAccessPage(text: string, html: string): boolean {
  return (
    text.length < 1600 &&
    (/возникла проблема при открытии сайта сбербанка|checking your browser|verify you are human|провер.{0,20}браузер|captcha/iu.test(
      text
    ) ||
      (/(?:<script[^>]+src=["']\/TSPD\/|id=["'](?:root|app|__next)["'])/iu.test(html) &&
        text.length < 100) ||
      (text.length < 1200 && /servicepipe|ddos.guard|enable javascript/iu.test(html)))
  );
}
function pendingSberDocuments(sourceUrl: string, text: string, html: string): boolean {
  return (
    isSberProductLink(new URL(sourceUrl)) &&
    /документы и\s+ссылки/iu.test(text.replace(/\s+/g, " ")) &&
    !/data-test-id=["']DocumentsList["']/i.test(html)
  );
}
function restrictSberCardPurchaseFaq(parsed: ParsedDocumentResult) {
  const lines = parsed.text.split("\n");
  const question = lines.findIndex(
    (line) => line.replace(/\s+/g, " ").trim() === SBER_CARD_PURCHASE_FAQ
  );
  const end = lines.findIndex(
    (line, index) => index > question && line === "Был ли ответ полезен?"
  );
  if (question !== -1 && end > question + 1) {
    parsed.text = lines.slice(question, end).join("\n");
    parsed.extractedLength = parsed.text.length;
    return;
  }
  parsed.incomplete = true;
  parsed.retryableAccess = true;
  parsed.warnings = [
    ...(parsed.warnings ?? []),
    "Банк не показал полный ответ о покупках для надбавки. Исключения не подтверждены."
  ];
}

function decode(buffer: Buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder("utf-16le").decode(buffer);
  if (buffer[0] === 0xfe && buffer[1] === 0xff) return new TextDecoder("utf-16be").decode(buffer);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1251").decode(buffer);
  }
}
function result(
  text: string,
  format: ParsedDocumentResult["format"],
  size: number,
  tablesFound = 0
): ParsedDocumentResult {
  if (text.length > MAX_TEXT) throw new Error("Слишком большой объём текста: разделите документ");
  return { text, format, rawBytesSize: size, extractedLength: text.length, tablesFound };
}
function table(rows: string[][]) {
  if (!rows.length) return "";
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const render = (row: string[]) =>
    `| ${Array.from({ length: width }, (_, i) => (row[i] ?? "").replace(/\|/g, "\\|").replace(/\s+/g, " ")).join(" | ")} |`;
  return [
    render(rows[0]!),
    render(Array<string>(width).fill("---")),
    ...rows.slice(1).map(render)
  ].join("\n");
}
function unzip(buffer: Buffer) {
  let total = 0;
  let count = 0;
  return unzipSync(buffer, {
    filter: (entry) => {
      total += entry.originalSize;
      if (++count > 5000 || total > 50_000_000 || entry.originalSize > 20_000_000)
        throw new Error("Архив документа превышает лимиты распаковки");
      return true;
    }
  });
}
@Injectable()
export class DocumentParserService {
  async parseFromUrl(
    url: string,
    timeoutMs = SOURCE_REQUEST_TIMEOUT_MS,
    signal?: AbortSignal,
    directFile = false
  ): Promise<ParsedDocumentResult> {
    if (isSberPublicBrowserPage(new URL(url)) && browserExecutablePath()) {
      const deadline = AbortSignal.timeout(Math.max(1, timeoutMs));
      return this.parseBrowserPage(url, signal ? AbortSignal.any([signal, deadline]) : deadline);
    }
    const deadline = Date.now() + timeoutMs;
    const response = await safeHttp(url, {
      headers: { "User-Agent": "ProcentPlus-Auditor/1.0", Accept: "*/*" },
      maxBytes: MAX_BYTES,
      timeoutMs,
      ...(directFile ? { followRedirects: false } : {}),
      ...(signal ? { signal } : {})
    });
    const remaining = AbortSignal.timeout(Math.max(1, deadline - Date.now()));
    const readingSignal = signal ? AbortSignal.any([signal, remaining]) : remaining;
    const sourceUrl = response.url ?? url;
    const expectedPdf =
      new URL(sourceUrl).pathname.toLowerCase().endsWith(".pdf") ||
      (response.headers.get("content-type") ?? "").includes("application/pdf");
    const htmlInsteadOfPdf =
      expectedPdf &&
      response.buffer.subarray(0, 4).toString() !== "%PDF" &&
      /<(?:!doctype\s+html|html|script|body)[\s>]/i.test(
        response.buffer.subarray(0, 2048).toString()
      );
    if (directFile && (response.status !== 200 || htmlInsteadOfPdf || sourceUrl !== url))
      throw new Error("Внешнее хранилище не отдало файл по прямой официальной ссылке.");
    if (expectedPdf && (response.status === 403 || htmlInsteadOfPdf)) {
      if (!browserExecutablePath())
        throw new Error(
          "Вместо PDF банк вернул страницу проверки доступа. Для получения документа настройте Chromium."
        );
      const document = await renderBankDocument(sourceUrl, readingSignal);
      const parsed = await this.parseFromBuffer(
        document.buffer,
        document.mimeType,
        new URL(document.url).pathname,
        readingSignal
      );
      parsed.sourceUrl = document.url;
      parsed.warnings = [
        ...(parsed.warnings ?? []),
        "PDF получен после проверки доступа в браузере."
      ];
      return parsed;
    }
    if (response.status === 403 && browserExecutablePath()) {
      return this.parseBrowserPage(response.url ?? url, readingSignal);
    }
    if (response.status < 200 || response.status >= 300) {
      const explanation =
        response.status === 403
          ? ". Сервер запретил доступ к странице для этого запроса. Используйте доступную официальную ссылку на тариф или загрузите документ вручную."
          : response.status === 429
            ? ". Сервер ограничил частоту запросов. Повторите проверку позже."
            : "";
      throw new AuditRequestError(`Источник вернул HTTP ${response.status}${explanation}`, {
        code: `HTTP_${response.status}`,
        networkPhase: "headers"
      });
    }
    const parsed = await this.parseFromBuffer(
      response.buffer,
      response.headers.get("content-type") ?? "",
      new URL(response.url ?? url).pathname,
      readingSignal
    );
    if (directFile && !["pdf", "docx", "xlsx", "csv", "odt", "ods"].includes(parsed.format))
      throw new Error("Внешняя ссылка банка не ведёт к документу поддерживаемого формата.");
    parsed.sourceUrl = response.url ?? url;
    if (parsed.format === "html") {
      const html = decode(response.buffer);
      parsed.links = discoverLinks(html, parsed.sourceUrl);
      parsed.catalogLinks = discoverCatalogLinks(html, parsed.sourceUrl);
      if (bankAccessPage(parsed.text, html)) {
        if (browserExecutablePath()) return this.parseBrowserPage(parsed.sourceUrl, readingSignal);
        parsed.incomplete = true;
        parsed.warnings = [
          "Банк вернул страницу проверки доступа. Для чтения источника требуется браузер."
        ];
      } else if (pendingSberDocuments(parsed.sourceUrl, parsed.text, html)) {
        if (browserExecutablePath()) return this.parseBrowserPage(parsed.sourceUrl, readingSignal);
        parsed.incomplete = true;
        parsed.warnings = ["Документы Сбера ещё не загружены. Для чтения требуется браузер."];
      } else if (isSberCardPurchaseFaq(new URL(url))) {
        restrictSberCardPurchaseFaq(parsed);
      }
    }
    return parsed;
  }
  private async parseBrowserPage(url: string, signal?: AbortSignal): Promise<ParsedDocumentResult> {
    const rendered = await renderBankPage(url, signal);
    const target = new URL(url);
    const parsed = this.parseHtml(rendered.html);
    parsed.sourceUrl = rendered.url;
    parsed.links = discoverLinks(rendered.html, rendered.url);
    parsed.catalogLinks = discoverCatalogLinks(rendered.html, rendered.url);
    parsed.warnings = ["Страница прочитана после выполнения JavaScript в браузере."];
    if (isSberCardPurchaseFaq(target)) {
      restrictSberCardPurchaseFaq(parsed);
      return parsed;
    }
    const sberProductUrl = isSberProductLink(target) ? target.href : rendered.url;
    const sberWithoutContent =
      isSberProductLink(new URL(sberProductUrl)) &&
      parsed.text.length < 1200 &&
      !/data-test-id=["']DocumentsList["']/i.test(rendered.html);
    if (
      parsed.text.length < 100 ||
      sberWithoutContent ||
      bankAccessPage(parsed.text, rendered.html)
    ) {
      parsed.incomplete = true;
      parsed.retryableAccess = true;
      parsed.warnings.push(
        "Банк продолжает показывать проверку доступа. Условия продукта не подтверждены."
      );
    } else if (pendingSberDocuments(sberProductUrl, parsed.text, rendered.html)) {
      parsed.incomplete = true;
      parsed.retryableAccess = true;
      parsed.warnings.push(
        "Браузер не загрузил список документов Сбера. Условия продукта не подтверждены."
      );
    }
    return parsed;
  }
  async parseSources(
    url: string,
    prompt: string,
    productName: string,
    signal?: AbortSignal,
    automation = false,
    primaryDocument?: ParsedDocumentResult
  ): Promise<ParsedDocumentResult> {
    signal?.throwIfAborted();
    const startedAt = Date.now();
    const deadline = startedAt + SOURCE_COLLECTION_TIMEOUT_MS;
    let failureDetails: AiAuditDiagnostics = { stage: "sources" };
    const roots = [...new Set([url, ...promptUrls(prompt)].filter(Boolean))];
    if (!roots.length) throw new Error("Укажите URL страницы банка или ссылку в промпте");
    if (roots.length > 4) throw new Error("Укажите не более четырёх исходных ссылок на один вклад");
    const queue: Array<{
      url: string;
      title: string;
      depth: number;
      parent?: string;
      supplemental?: boolean;
      tariffIndex?: boolean;
      externalFile?: boolean;
    }> = roots.map((url) => ({ url, title: "Источник из настроек", depth: 0 }));
    const seen = new Set<string>();
    const documents: NonNullable<ParsedDocumentResult["documents"]> = [];
    const sources: AiAuditSource[] = [];
    const warnings: string[] = [];
    let incomplete = false,
      bytes = 0;
    let retriesLeft = automation ? 2 : 0;
    while (queue.length && sources.length < 8) {
      signal?.throwIfAborted();
      if (Date.now() >= deadline) {
        incomplete = true;
        warnings.push(
          "Истекло общее время загрузки источников (120 с). Часть документов не прочитана; применение изменений заблокировано."
        );
        break;
      }
      const next = queue.shift()!;
      if (seen.has(next.url)) continue;
      seen.add(next.url);
      const id = `S${sources.length + 1}`;
      const sourceStartedAt = Date.now();
      try {
        const read = () => {
          const timeout = Math.min(SOURCE_REQUEST_TIMEOUT_MS, deadline - Date.now());
          return next.externalFile
            ? this.parseFromUrl(next.url, timeout, signal, true)
            : this.parseFromUrl(next.url, timeout, ...(signal ? [signal] : []));
        };
        const retry = async () => {
          retriesLeft--;
          const document = await read();
          if (!document.incomplete) warnings.push(SOURCE_RETRY_NOTE);
          return document;
        };
        const canRetry = () => retriesLeft > 0 && deadline - Date.now() >= 1000;
        let document =
          next.url === url && primaryDocument && !primaryDocument.incomplete
            ? primaryDocument
            : await read().catch((error: unknown) => {
                signal?.throwIfAborted();
                if (!canRetry() || !transientSourceError(error)) throw error;
                return retry();
              });
        if (document.retryableAccess && canRetry()) document = await retry();
        const trustedParent = next.parent ?? (automation ? roots[0] : undefined);
        if (
          trustedParent &&
          !isBankDocumentLink(document.sourceUrl ?? next.url, trustedParent) &&
          !(next.externalFile && document.sourceUrl === next.url)
        )
          throw new Error("Тариф перенаправил на неподтверждённый домен");
        if (
          next.supplemental &&
          next.parent &&
          !isSupplementalProductTerms(document.sourceUrl ?? next.url, next.parent, next.title)
        )
          throw new Error("Страница дополнительного условия перенаправила на другой раздел.");
        if (Date.now() >= deadline) {
          incomplete = true;
          warnings.push(
            "Истекло общее время загрузки и чтения источников (120 с). Применение изменений заблокировано."
          );
        }
        bytes += document.rawBytesSize;
        if (bytes > 2 * MAX_BYTES) throw new Error("Суммарный размер источников превышает 50 МБ");
        const readError = document.retryableAccess ? document.warnings?.at(-1) : undefined;
        sources.push({
          id,
          url: document.sourceUrl ?? next.url,
          title: next.title,
          status: document.retryableAccess ? "failed" : "loaded",
          ...(readError ? { error: readError } : {}),
          durationMs: Date.now() - sourceStartedAt
        });
        const modelText = automation && document.format === "pdf" && !document.incomplete && !document.ocr
          ? psbTariffModelText(document.sourceUrl ?? next.url, document.text, productName)
          : undefined;
        documents.push({ id, document: modelText ? { ...document, modelText } : document });
        warnings.push(...(document.warnings ?? []));
        if (document.incomplete) incomplete = true;
        if (document.format === "html" && !next.supplemental) {
          const parent = document.sourceUrl ?? next.url;
          const exactTariffs = next.tariffIndex
            ? (document.links ?? []).filter(
                (link) =>
                  isDirectTariffFile(link) && tariffBelongsToProduct(link.title, productName, true)
              )
            : [];
          const availableLinks = next.tariffIndex
            ? exactTariffs.length
              ? exactTariffs
              : (document.links ?? []).filter(
                  (link) =>
                    isDirectTariffFile(link) && tariffBelongsToProduct(link.title, productName)
                )
            : (document.links ?? []);
          if (next.tariffIndex && !availableLinks.length) {
            incomplete = true;
            warnings.push(
              `В разделе тарифов не найдены документы с названием продукта «${productName}».`
            );
          }
          const links = availableLinks
            .filter(
              (link) =>
                !automation ||
                !isDirectTariffFile(link) ||
                !namedCatalogProduct(link.title) ||
                tariffBelongsToProduct(link.title, productName)
            )
            .map((link) => {
              const supplemental = isSupplementalProductTerms(link.url, parent, link.title);
              const tariffIndex = next.depth === 0 && isTariffIndex(link.url, parent, link.title);
              return {
                ...link,
                supplemental,
                tariffIndex,
                score: supplemental ? 100 : tariffIndex ? 45 : sourceLinkScore(link, productName)
              };
            })
            .sort((a, b) => b.score - a.score);
          if (
            links.length > SOURCE_LINK_SCAN_LIMIT ||
            links.filter(({ score }) => score > 0).length > 100
          ) {
            incomplete = true;
            warnings.push("Не удалось проверить весь список документов на странице банка.");
          }
          let skipped = 0;
          for (const link of links) {
            if (seen.has(link.url) || queue.some((q) => q.url === link.url)) continue;
            if (link.score <= 0 && !roots.includes(link.url)) {
              if (skipped++ < 5)
                warnings.push(
                  `Общий справочный документ пропущен: ${link.title}. Для проверки этого документа укажите его ссылку явно.`
                );
              continue;
            }
            const trusted = isBankDocumentLink(link.url, parent);
            const externalFile =
              automation &&
              !trusted &&
              !document.incomplete &&
              isDirectTariffFile(link) &&
              !!url &&
              isBankDocumentLink(parent, url);
            if (!trusted && !externalFile && !roots.includes(link.url)) {
              warnings.push(
                `Документ на другом домене пропущен: ${link.url}. Добавьте его ссылку в промпт, если это источник банка.`
              );
              incomplete = true;
              continue;
            }
            if (next.depth >= 2) {
              incomplete = true;
              warnings.push(`Достигнут предел переходов к документу: ${link.title}.`);
              continue;
            }
            queue.push({ ...link, depth: next.depth + 1, parent, externalFile });
          }
        }
      } catch (error) {
        signal?.throwIfAborted();
        incomplete = true;
        const message = error instanceof Error ? error.message : "Ошибка загрузки";
        const diagnostics: AiAuditDiagnostics = {
          stage: "sources",
          ...(error instanceof AuditRequestError ? error.details : {})
        };
        if (!sources.length) failureDetails = diagnostics;
        sources.push({
          id,
          url: next.url,
          title: next.title,
          status: "failed",
          error: message,
          diagnostics,
          durationMs: Date.now() - sourceStartedAt
        });
        warnings.push(`${next.title}: ${message}`);
      }
    }
    if (queue.length && sources.length >= 8) {
      incomplete = true;
      warnings.push(
        "Достигнут лимит 8 источников. Укажите более точную страницу или прямые ссылки на тарифы."
      );
    }
    if (!documents.length)
      throw new SourceCollectionError(
        `Загрузка источников: ${sources[0]?.error ?? "Источники недоступны"}`,
        sources,
        failureDetails
      );
    const text = documents
      .map(
        ({ id, document }) =>
          `ИСТОЧНИК ${id} (${sources.find((s) => s.id === id)?.url})\n${document.text}`
      )
      .join("\n\n");
    return {
      text,
      format: "text",
      rawBytesSize: bytes,
      extractedLength: text.length,
      tablesFound: documents.reduce((n, d) => n + d.document.tablesFound, 0),
      documents,
      sources,
      incomplete,
      warnings
    };
  }
  async parseFromBuffer(
    buffer: Buffer,
    mimeType = "",
    filename = "",
    signal?: AbortSignal
  ): Promise<ParsedDocumentResult> {
    if (!buffer.length || buffer.length > MAX_BYTES)
      throw new Error("Документ должен быть от 1 байта до 25 МБ");
    const name = filename.toLowerCase().split(/[?#]/)[0]!;
    const mime = mimeType.toLowerCase();
    if (
      buffer.subarray(0, 4).toString() === "%PDF" ||
      name.endsWith(".pdf") ||
      mime.includes("application/pdf")
    )
      return this.parsePdf(buffer, signal);
    const imageMime = buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      ? "image/png"
      : buffer[0] === 255 && buffer[1] === 216
        ? "image/jpeg"
        : buffer.subarray(0, 4).toString() === "RIFF" &&
            buffer.subarray(8, 12).toString() === "WEBP"
          ? "image/webp"
          : null;
    if (imageMime)
      return {
        ...result("", "image", buffer.length),
        inlineData: { mimeType: imageMime, data: buffer.toString("base64") }
      };
    if (buffer.subarray(0, 2).toString() === "PK") {
      const entries = unzip(buffer); // Validate expansion limits before invoking Office libraries.
      if (entries["word/document.xml"]) return this.parseDocx(buffer);
      if (entries["xl/workbook.xml"]) return this.parseXlsx(buffer);
      if (entries["content.xml"] && entries["mimetype"]) {
        const format = Buffer.from(entries["mimetype"]).toString().includes("spreadsheet")
          ? "ods"
          : "odt";
        const $ = load(Buffer.from(entries["content.xml"]).toString(), { xml: true });
        const texts: string[] = [];
        let tables = 0;
        $("table\\:table").each((_, el) => {
          const rows: string[][] = [];
          $(el)
            .find("table\\:table-row")
            .each((_, row) => {
              const cells: string[] = [];
              const elements = $(row).children().toArray();
              // Ignore trailing empty repeated cells, often representing an entire unused sheet.
              while (
                elements.length &&
                !$(elements.at(-1)!).text().trim() &&
                !$(elements.at(-1)!).attr("office:value")
              )
                elements.pop();
              for (const cell of elements) {
                const repeat = Number($(cell).attr("table:number-columns-repeated") ?? 1);
                if (!Number.isInteger(repeat) || repeat < 1 || repeat + cells.length > 256)
                  throw new Error("Таблица ODS шире 256 столбцов");
                const raw = $(cell).attr("office:value") ?? "";
                const value =
                  $(cell).text() ||
                  ($(cell).attr("office:value-type") === "percentage" && raw
                    ? `${Number(raw) * 100}%`
                    : raw);
                for (let i = 0; i < repeat; i++) cells.push(value);
              }
              if (!cells.length) return;
              const repeat = Number($(row).attr("table:number-rows-repeated") ?? 1);
              if (!Number.isInteger(repeat) || repeat < 1 || rows.length + repeat > 100000)
                throw new Error("Таблица ODS превышает 100 000 строк");
              for (let i = 0; i < repeat; i++) rows.push(cells);
            });
          texts.push(`### ${$(el).attr("table:name") ?? "Таблица"}\n${table(rows)}`);
          tables++;
          $(el).remove();
        });
        $("text\\:p,text\\:h").each((_, el) => {
          texts.push($(el).text());
        });
        return result(texts.join("\n\n"), format, buffer.length, tables);
      }
      throw new Error("Неизвестный ZIP-формат: поддерживаются DOCX, XLSX, ODT, ODS");
    }
    if (
      /\.(doc|xls|ppt|pptx|rtf|zip|exe|bin)$/.test(name) ||
      buffer.subarray(0, 4).equals(Buffer.from([208, 207, 17, 224]))
    )
      throw new Error(
        "Этот формат не поддерживается. Сохраните документ как PDF, DOCX, XLSX или CSV"
      );
    if (buffer.includes(0) && !(buffer[0] === 0xff || buffer[0] === 0xfe))
      throw new Error("Неизвестный бинарный формат документа");
    if (name.endsWith(".csv") || name.endsWith(".tsv") || mime.includes("csv"))
      return this.parseCsv(buffer);
    const text = decode(buffer);
    if (
      mime.includes("html") ||
      /\.(html|htm)$/.test(name) ||
      /<!doctype html|<html|<body/i.test(text.slice(0, 1000))
    )
      return this.parseHtml(text);
    if (mime.includes("xml") || name.endsWith(".xml"))
      return result(load(text, { xml: true }).root().text(), "text", buffer.length);
    return result(text, "text", buffer.length);
  }
  parseHtml(html: string): ParsedDocumentResult {
    const $ = load(html);
    $("script,style,noscript,svg,head,iframe,form").remove();
    removeSiteNavigation($);
    let tables = 0;
    $("table").each((_, element) => {
      const rows: string[][] = [];
      $(element)
        .find("tr")
        .filter((_, row) => $(row).closest("table")[0] === element)
        .each((rowIndex, row) => {
          if (rowIndex >= 10000) throw new Error("Таблица превышает 10 000 строк");
          const cells = (rows[rowIndex] ??= []);
          let column = 0;
          $(row)
            .children("th,td")
            .each((_, cell) => {
              while (cells[column] !== undefined) column++;
              const colspan = Number($(cell).attr("colspan") ?? 1);
              const rowspan = Number($(cell).attr("rowspan") ?? 1);
              if (
                !Number.isInteger(colspan) ||
                !Number.isInteger(rowspan) ||
                colspan < 1 ||
                rowspan < 1 ||
                colspan + column > 256 ||
                rowspan + rowIndex > 10000
              )
                throw new Error("Некорректный размер объединённых ячеек таблицы");
              const value = $(cell).text().replace(/\s+/g, " ").trim();
              for (let y = rowIndex; y < rowIndex + rowspan; y++) {
                const target = (rows[y] ??= []);
                for (let x = column; x < column + colspan; x++) target[x] = value;
              }
              column += colspan;
            });
        });
      $(element).replaceWith($("<div></div>").text(`\n${table(rows)}\n`));
      tables++;
    });
    $("h1,h2,h3,h4,p,li,div,section,br").each((_, el) => {
      const tag = el.tagName;
      $(el).prepend(tag?.startsWith("h") ? `\n${"#".repeat(Number(tag[1]))} ` : "\n");
      $(el).append("\n");
    });
    return result(
      $.root()
        .text()
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .join("\n"),
      "html",
      Buffer.byteLength(html),
      tables
    );
  }
  async renderPdfEvidence(base64: string, pages: number[], signal: AbortSignal) {
    signal.throwIfAborted();
    const parser = new PDFParse({ data: new Uint8Array(Buffer.from(base64, "base64")) });
    try {
      const info = await parser.getInfo({ parsePageInfo: true, partial: pages });
      const images: Array<{ mimeType: string; data: string }> = [];
      let bytes = 0;
      for (const number of pages) {
        signal.throwIfAborted();
        const size = info.pages.find((page) => page.pageNumber === number);
        if (!size || size.width <= 0 || size.height <= 0)
          throw new Error(`Не удалось определить размер страницы PDF №${number}`);
        const rendered = await parser.getScreenshot({
          partial: [number],
          desiredWidth: Math.max(1, Math.min(1800, Math.floor((2400 * size.width) / size.height))),
          imageDataUrl: false
        });
        signal.throwIfAborted();
        const page = rendered.pages[0];
        if (!page?.data.length) throw new Error(`Не удалось подготовить страницу PDF №${number}`);
        bytes += page.data.length;
        if (bytes > 6_000_000) throw new Error("Изображения страниц PDF превышают лимит отправки.");
        images.push({ mimeType: "image/png", data: Buffer.from(page.data).toString("base64") });
      }
      return images;
    } finally {
      await parser.destroy();
    }
  }

  async parsePdf(buffer: Buffer, signal?: AbortSignal): Promise<ParsedDocumentResult> {
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    try {
      const info = await parser.getInfo();
      if (info.total > 300) throw new Error("PDF превышает 300 страниц: разделите документ");
      const data = await parser.getText();
      const pages = data.pages.map((page) => ({
        number: page.num,
        text: page.text,
        hasText: (page.text.match(/[\p{L}\p{N}]/gu) ?? []).length >= 20
      }));
      const scanned = pages.filter((page) => !page.hasText);
      const warnings: string[] = [];
      const ocrPages: number[] = [];
      let confidence = 1;
      if (scanned.length) {
        const available = await checkOcrAvailability(signal);
        if (available.available) {
          const ocrSignal = signal
            ? AbortSignal.any([signal, AbortSignal.timeout(30000)])
            : AbortSignal.timeout(30000);
          for (const page of scanned.slice(0, 5)) {
            try {
              ocrSignal.throwIfAborted();
              const screenshot = await parser.getScreenshot({
                partial: [page.number],
                desiredWidth: 1800,
                imageDataUrl: false
              });
              if (!screenshot.pages[0])
                throw new Error("Не удалось прочитать изображение страницы");
              const recognized = await recognizePage(screenshot.pages[0].data, ocrSignal);
              page.text = recognized.text;
              page.hasText = recognized.text.length >= 40 && recognized.confidence >= 0.95;
              ocrPages.push(page.number);
              confidence = Math.min(confidence, recognized.confidence);
              if (!page.hasText)
                warnings.push(`OCR страницы ${page.number} требует проверки точности цифр.`);
            } catch (error) {
              signal?.throwIfAborted();
              warnings.push(
                error instanceof Error ? error.message : "Не удалось распознать страницу"
              );
              break;
            }
          }
        } else warnings.push(available.message);
      }
      const unreadable = pages.filter((page) => !page.hasText);
      if (unreadable.length)
        warnings.push(
          `Страницы PDF без надёжного текста: ${unreadable.map((page) => page.number).join(", ")}. Требуется дополнительный официальный источник.`
        );
      if (ocrPages.length && !unreadable.length)
        warnings.push("OCR: текст распознан, числа сверяются моделью с исходным PDF.");
      const text = ocrPages.length
        ? pages.map((page) => `Страница ${page.number}\n${page.text}`).join("\n\n")
        : data.text;
      return {
        ...result(text, "pdf", buffer.length),
        pages,
        warnings,
        ...(ocrPages.length ? { ocr: { pages: ocrPages, confidence } } : {}),
        ...(unreadable.length ? { incomplete: true } : {}),
        pdfBase64: buffer.toString("base64"),
        inlineData: { mimeType: "application/pdf", data: buffer.toString("base64") }
      };
    } finally {
      await parser.destroy();
    }
  }
  async parseDocx(buffer: Buffer): Promise<ParsedDocumentResult> {
    unzip(buffer);
    const doc = await mammoth.convertToHtml({ buffer });
    return {
      ...this.parseHtml(doc.value),
      format: "docx",
      rawBytesSize: buffer.length,
      warnings: doc.messages.map((m) => m.message)
    };
  }
  async parseXlsx(buffer: Buffer): Promise<ParsedDocumentResult> {
    unzip(buffer);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as never);
    const sheets: string[] = [];
    let cells = 0;
    workbook.eachSheet((sheet) => {
      const rows: string[][] = [];
      sheet.eachRow((row) => {
        const values: string[] = [];
        if (row.cellCount > 256) throw new Error("Таблица шире 256 столбцов: разделите документ");
        row.eachCell({ includeEmpty: true }, (cell, col) => {
          if (++cells > 100000) throw new Error("Таблица превышает 100 000 ячеек");
          const value = cell.result ?? cell.value;
          values[col - 1] =
            typeof value === "number" && (cell.numFmt ?? "").includes("%")
              ? `${Number((value * 100).toPrecision(12))}%`
              : cell.text;
        });
        rows.push(values);
      });
      sheets.push(`### ${sheet.name}\n${table(rows)}`);
    });
    return result(sheets.join("\n\n"), "xlsx", buffer.length, sheets.length);
  }
  parseCsv(buffer: Buffer): ParsedDocumentResult {
    const raw = decode(buffer);
    const counts = new Map([
      [";", 0],
      ["\t", 0],
      [",", 0]
    ]);
    let quoted = false;
    for (let i = 0; i < raw.length; i++) {
      const char = raw[i]!;
      if (char === '"') {
        if (quoted && raw[i + 1] === '"') {
          i++;
          continue;
        }
        quoted = !quoted;
      } else if (!quoted) {
        if (char === "\n" || char === "\r") break;
        if (counts.has(char)) counts.set(char, counts.get(char)! + 1);
      }
    }
    const delimiter = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]![0];
    const rows = parse(raw, {
      delimiter,
      bom: true,
      skip_empty_lines: true,
      relax_column_count: true,
      max_record_size: 100000
    }) as string[][];
    if (rows.length > 100000) throw new Error("Слишком много строк CSV");
    return result(table(rows), "csv", buffer.length, rows.length ? 1 : 0);
  }
  extractRelevantWindow(fullText: string, keywords: string[], maxChars = 28000): string {
    if (fullText.length <= maxChars) return fullText;
    const lower = fullText.toLowerCase();
    const hits = keywords
      .filter((k) => k.length > 1)
      .map((k) => lower.indexOf(k.toLowerCase()))
      .filter((i) => i >= 0);
    const focus = hits[0] ?? 0;
    const start = Math.max(0, focus - Math.floor(maxChars / 3));
    return fullText.slice(start, start + maxChars);
  }
}
