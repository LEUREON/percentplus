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
  promptUrls,
  removeSiteNavigation,
  sourceLinkScore
} from "./source-discovery.js";
import { AuditRequestError } from "./audit-request-error.js";
import { safeHttp } from "./safe-http.js";

export interface ParsedDocumentResult {
  text: string;
  format: "html" | "pdf" | "docx" | "xlsx" | "csv" | "text" | "image" | "odt" | "ods" | "unknown";
  rawBytesSize: number;
  extractedLength: number;
  tablesFound: number;
  pdfBase64?: string;
  inlineData?: { mimeType: string; data: string };
  warnings?: string[];
  sourceUrl?: string;
  links?: Array<{ url: string; title: string }>;
  sources?: AiAuditSource[];
  documents?: Array<{ id: string; document: ParsedDocumentResult }>;
  incomplete?: boolean;
}
export const SOURCE_REQUEST_TIMEOUT_MS = 40000;
export const SOURCE_COLLECTION_TIMEOUT_MS = 120000;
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
    signal?: AbortSignal
  ): Promise<ParsedDocumentResult> {
    const response = await safeHttp(url, {
      headers: { "User-Agent": "ProcentPlus-Auditor/1.0", Accept: "*/*" },
      maxBytes: MAX_BYTES,
      timeoutMs,
      ...(signal ? { signal } : {})
    });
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
      new URL(response.url ?? url).pathname
    );
    parsed.sourceUrl = response.url ?? url;
    if (parsed.format === "html")
      parsed.links = discoverLinks(decode(response.buffer), parsed.sourceUrl);
    return parsed;
  }
  async parseSources(
    url: string,
    prompt: string,
    productName: string,
    signal?: AbortSignal
  ): Promise<ParsedDocumentResult> {
    signal?.throwIfAborted();
    const startedAt = Date.now();
    const deadline = startedAt + SOURCE_COLLECTION_TIMEOUT_MS;
    let failureDetails: AiAuditDiagnostics = { stage: "sources" };
    const roots = [...new Set([url, ...promptUrls(prompt)].filter(Boolean))];
    if (!roots.length) throw new Error("Укажите URL страницы банка или ссылку в промпте");
    if (roots.length > 4) throw new Error("Укажите не более четырёх исходных ссылок на один вклад");
    const queue = roots.map((url) => ({ url, title: "Источник из настроек", depth: 0 }));
    const seen = new Set<string>();
    const documents: NonNullable<ParsedDocumentResult["documents"]> = [];
    const sources: AiAuditSource[] = [];
    const warnings: string[] = [];
    let incomplete = false,
      bytes = 0;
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
        const document = await this.parseFromUrl(
          next.url,
          Math.min(SOURCE_REQUEST_TIMEOUT_MS, deadline - Date.now()),
          ...(signal ? [signal] : [])
        );
        if (Date.now() >= deadline) {
          incomplete = true;
          warnings.push(
            "Истекло общее время загрузки и чтения источников (120 с). Применение изменений заблокировано."
          );
        }
        bytes += document.rawBytesSize;
        if (bytes > 2 * MAX_BYTES) throw new Error("Суммарный размер источников превышает 50 МБ");
        sources.push({
          id,
          url: document.sourceUrl ?? next.url,
          title: next.title,
          status: "loaded",
          durationMs: Date.now() - sourceStartedAt
        });
        documents.push({ id, document });
        warnings.push(...(document.warnings ?? []));
        if (document.format === "html") {
          if ((document.links?.length ?? 0) > 100) {
            incomplete = true;
            warnings.push(
              "На странице слишком много документов. Укажите страницу конкретного вклада."
            );
          }
          const links = (document.links ?? [])
            .slice(0, 100)
            .map((link) => ({
              ...link,
              score: sourceLinkScore(link, productName)
            }))
            .sort((a, b) => b.score - a.score);
          for (const link of links) {
            if (seen.has(link.url) || queue.some((q) => q.url === link.url)) continue;
            if (link.score <= 0 && !roots.includes(link.url)) {
              warnings.push(
                `Общий справочный документ пропущен: ${link.title}. Для проверки этого документа укажите его ссылку явно.`
              );
              continue;
            }
            const host = new URL(document.sourceUrl ?? next.url).hostname.replace(/^www\./, "");
            const targetHost = new URL(link.url).hostname.replace(/^www\./, "");
            if (
              targetHost !== host &&
              !targetHost.endsWith(`.${host}`) &&
              !roots.includes(link.url)
            ) {
              warnings.push(
                `Документ на другом домене пропущен: ${link.url}. Добавьте его ссылку в промпт, если это источник банка.`
              );
              incomplete = true;
              continue;
            }
            if (next.depth >= 2) {
              incomplete = true;
              continue;
            }
            queue.push({ ...link, depth: next.depth + 1 });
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
    filename = ""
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
      return this.parsePdf(buffer);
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
        .each((_, row) => {
          const cells: string[] = [];
          $(row)
            .find("th,td")
            .each((_, cell) => {
              cells.push($(cell).text());
            });
          if (cells.length) rows.push(cells);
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
  async parsePdf(buffer: Buffer): Promise<ParsedDocumentResult> {
    const parser = new PDFParse({ data: new Uint8Array(buffer) });
    try {
      const info = await parser.getInfo();
      if (info.total > 300) throw new Error("PDF превышает 300 страниц: разделите документ");
      const data = await parser.getText();
      return {
        ...result(data.text, "pdf", buffer.length),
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
