import { Injectable, Logger } from "@nestjs/common";
import { inflateRawSync } from "node:zlib";
// @ts-ignore
import pdfParse from "pdf-parse";

export interface ParsedDocumentResult {
  text: string;
  format: "html" | "pdf" | "docx" | "xlsx" | "csv" | "text" | "unknown";
  rawBytesSize: number;
  extractedLength: number;
  tablesFound: number;
  pdfBase64?: string; // Available for PDF to send directly to multimodal Gemini
}

@Injectable()
export class DocumentParserService {
  private readonly logger = new Logger(DocumentParserService.name);

  /**
   * Fetch and parse content from a URL (HTML, PDF, Docx, etc.)
   */
  async parseFromUrl(url: string): Promise<ParsedDocumentResult> {
    this.logger.log(`Fetching document from URL: ${url}`);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);

    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
          Accept:
            "text/html,application/xhtml+xml,application/xml,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,*/*;q=0.8",
          "Accept-Language": "ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7"
        },
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }

      const contentType = response.headers.get("content-type") ?? "";
      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      return await this.parseFromBuffer(buffer, contentType, url);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Parse document from buffer given mime type or filename
   */
  async parseFromBuffer(buffer: Buffer, mimeType = "", filename = ""): Promise<ParsedDocumentResult> {
    const lowerName = filename.toLowerCase();
    const lowerMime = mimeType.toLowerCase();

    if (lowerName.endsWith(".pdf") || lowerMime.includes("application/pdf")) {
      return await this.parsePdf(buffer);
    }

    if (
      lowerName.endsWith(".docx") ||
      lowerMime.includes("wordprocessingml") ||
      lowerMime.includes("msword")
    ) {
      return this.parseDocx(buffer);
    }

    if (
      lowerName.endsWith(".xlsx") ||
      lowerMime.includes("spreadsheetml") ||
      lowerMime.includes("ms-excel")
    ) {
      return this.parseXlsx(buffer);
    }

    if (lowerName.endsWith(".csv") || lowerMime.includes("text/csv")) {
      return this.parseCsv(buffer);
    }

    if (
      lowerName.endsWith(".html") ||
      lowerName.endsWith(".htm") ||
      lowerMime.includes("text/html")
    ) {
      return this.parseHtml(buffer.toString("utf-8"));
    }

    // Sniff magic bytes if mime type is generic or unknown
    if (buffer.length > 4 && buffer.readUInt32BE(0) === 0x25504446) {
      // '%PDF'
      return await this.parsePdf(buffer);
    }

    if (buffer.length > 4 && buffer.readUInt32LE(0) === 0x04034b50) {
      // 'PK\x03\x04' -> Zip archive, likely docx or xlsx
      try {
        const docxResult = this.parseDocx(buffer);
        if (docxResult.text.trim().length > 20) return docxResult;
      } catch {
        // try xlsx
      }
      try {
        const xlsxResult = this.parseXlsx(buffer);
        if (xlsxResult.text.trim().length > 20) return xlsxResult;
      } catch {
        // fallback
      }
    }

    // Check if it looks like HTML
    const sample = buffer.subarray(0, 1000).toString("utf-8");
    if (sample.includes("<html") || sample.includes("<!DOCTYPE") || sample.includes("<body")) {
      return this.parseHtml(buffer.toString("utf-8"));
    }

    // Default to plain text
    return {
      text: buffer.toString("utf-8"),
      format: "text",
      rawBytesSize: buffer.length,
      extractedLength: buffer.length,
      tablesFound: 0
    };
  }

  /**
   * Parse HTML: strip scripts, styles, convert tables to Markdown
   */
  parseHtml(html: string): ParsedDocumentResult {
    let tablesFound = 0;
    let cleaned = html
      // Remove scripts, styles, noscript, svg, head, iframe
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, "")
      .replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, "")
      .replace(/<svg\b[^<]*(?:(?!<\/svg>)<[^<]*)*<\/svg>/gi, "")
      .replace(/<head\b[^<]*(?:(?!<\/head>)<[^<]*)*<\/head>/gi, "")
      .replace(/<!--[\s\S]*?-->/g, "");

    // Convert HTML tables to Markdown tables
    cleaned = cleaned.replace(/<table\b[^>]*>([\s\S]*?)<\/table>/gi, (_match, tableContent) => {
      tablesFound++;
      return "\n\n" + this.htmlTableToMarkdown(tableContent) + "\n\n";
    });

    // Replace headers with markdown headers
    cleaned = cleaned
      .replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi, "\n# $1\n")
      .replace(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi, "\n## $1\n")
      .replace(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gi, "\n### $1\n")
      .replace(/<h4\b[^>]*>([\s\S]*?)<\/h4>/gi, "\n#### $1\n")
      .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, "\n- $1")
      .replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, "\n$1\n")
      .replace(/<br\s*\/?>/gi, "\n");

    // Remove remaining HTML tags
    cleaned = cleaned.replace(/<[^>]+>/g, " ");

    // Decode HTML entities
    cleaned = this.decodeHtmlEntities(cleaned);

    // Normalize whitespace
    cleaned = cleaned
      .split("\n")
      .map((line) => line.trim())
      .filter((line, i, arr) => !(line === "" && arr[i - 1] === ""))
      .join("\n")
      .trim();

    return {
      text: cleaned,
      format: "html",
      rawBytesSize: Buffer.byteLength(html),
      extractedLength: cleaned.length,
      tablesFound
    };
  }

  /**
   * Parse PDF: provide base64 for Gemini multimodal, plus extract text streams
   */
  async parsePdf(buffer: Buffer): Promise<ParsedDocumentResult> {
    const pdfBase64 = buffer.toString("base64");
    let extractedText = "";
    try {
      const data = await pdfParse(buffer);
      extractedText = data.text;
    } catch (e) {
      this.logger.warn(`Failed to parse PDF with pdf-parse, falling back: ${e instanceof Error ? e.message : String(e)}`);
      extractedText = this.extractPdfTextFallback(buffer);
    }

    return {
      text: extractedText,
      format: "pdf",
      rawBytesSize: buffer.length,
      extractedLength: extractedText.length,
      tablesFound: (extractedText.match(/\|/g) || []).length > 10 ? 1 : 0,
      pdfBase64
    };
  }

  /**
   * Parse DOCX OpenXML
   */
  parseDocx(buffer: Buffer): ParsedDocumentResult {
    const entries = this.unzipEntries(buffer);
    const documentXml = entries.get("word/document.xml");
    if (!documentXml) {
      throw new Error("Неверный формат Word (.docx): отсутствует word/document.xml");
    }

    const xml = documentXml.toString("utf-8");
    let tablesFound = 0;
    const parts: string[] = [];

    // Parse elements in order (paragraphs and tables)
    const elementRegex = /<w:(p|tbl)\b[\s\S]*?<\/w:\1>/gi;
    let match: RegExpExecArray | null;

    while ((match = elementRegex.exec(xml)) !== null) {
      const block = match[0];
      if (block.startsWith("<w:tbl")) {
        tablesFound++;
        parts.push(this.docxTableToMarkdown(block));
      } else {
        const text = this.extractXmlText(block).trim();
        if (text) parts.push(text);
      }
    }

    const resultText = parts.join("\n\n");
    return {
      text: resultText,
      format: "docx",
      rawBytesSize: buffer.length,
      extractedLength: resultText.length,
      tablesFound
    };
  }

  /**
   * Parse XLSX OpenXML
   */
  parseXlsx(buffer: Buffer): ParsedDocumentResult {
    const entries = this.unzipEntries(buffer);
    const sharedStringsXml = entries.get("xl/sharedStrings.xml");
    const sharedStrings: string[] = [];

    if (sharedStringsXml) {
      const sxml = sharedStringsXml.toString("utf-8");
      const siRegex = /<si\b[\s\S]*?<\/si>/gi;
      let siMatch: RegExpExecArray | null;
      while ((siMatch = siRegex.exec(sxml)) !== null) {
        sharedStrings.push(this.extractXmlText(siMatch[0]));
      }
    }

    const sheetTexts: string[] = [];
    let tablesFound = 0;

    for (const [name, data] of entries.entries()) {
      if (name.startsWith("xl/worksheets/sheet") && name.endsWith(".xml")) {
        tablesFound++;
        const sheetXml = data.toString("utf-8");
        const table = this.xlsxSheetToMarkdown(sheetXml, sharedStrings);
        if (table.trim()) {
          const sheetNum = name.replace(/[^0-9]/g, "");
          sheetTexts.push(`### Лист ${sheetNum}\n\n${table}`);
        }
      }
    }

    const fullText = sheetTexts.join("\n\n---\n\n");
    return {
      text: fullText,
      format: "xlsx",
      rawBytesSize: buffer.length,
      extractedLength: fullText.length,
      tablesFound
    };
  }

  /**
   * Parse CSV
   */
  parseCsv(buffer: Buffer): ParsedDocumentResult {
    const raw = buffer.toString("utf-8");
    const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length === 0) {
      return {
        text: "",
        format: "csv",
        rawBytesSize: buffer.length,
        extractedLength: 0,
        tablesFound: 0
      };
    }

    // Detect delimiter: comma, semicolon, tab
    const firstLine = lines[0]!;
    const semiCount = (firstLine.match(/;/g) || []).length;
    const commaCount = (firstLine.match(/,/g) || []).length;
    const tabCount = (firstLine.match(/\t/g) || []).length;

    let delimiter = ",";
    if (semiCount > commaCount && semiCount > tabCount) delimiter = ";";
    if (tabCount > commaCount && tabCount > semiCount) delimiter = "\t";

    const rows = lines.map((line) => this.parseCsvLine(line, delimiter));
    const mdTable = this.formatRowsAsMarkdownTable(rows);

    return {
      text: mdTable,
      format: "csv",
      rawBytesSize: buffer.length,
      extractedLength: mdTable.length,
      tablesFound: 1
    };
  }

  /**
   * Filter most relevant window from a large text if token limit is a concern
   */
  extractRelevantWindow(fullText: string, keywords: string[], maxChars = 28000): string {
    if (fullText.length <= maxChars) {
      return fullText;
    }

    const lines = fullText.split("\n");
    const lowerKeywords = keywords
      .map((k) => k.toLowerCase().trim())
      .filter((k) => k.length > 1);

    // Score individual lines
    const lineScores: Array<{ lineIndex: number; score: number }> = [];
    for (let i = 0; i < lines.length; i++) {
      const lower = lines[i]!.toLowerCase();
      let s = 0;
      for (const kw of lowerKeywords) {
        if (lower.includes(kw)) s += 10;
      }
      if (lower.includes("ставка") || lower.includes("%") || lower.includes("вклад")) {
        s += 3;
      }
      if (s > 0) {
        lineScores.push({ lineIndex: i, score: s });
      }
    }

    if (lineScores.length === 0) {
      return fullText.slice(0, maxChars);
    }

    // Focal point with highest score
    const focalIndex = lineScores[0]!.lineIndex;
    let start = focalIndex;
    let end = focalIndex;
    let currentLength = lines[focalIndex]!.length;

    while (currentLength < maxChars && (start > 0 || end < lines.length - 1)) {
      if (start > 0) {
        start--;
        currentLength += lines[start]!.length + 1;
      }
      if (end < lines.length - 1 && currentLength < maxChars) {
        end++;
        currentLength += lines[end]!.length + 1;
      }
    }

    const selectedLines = lines.slice(start, end + 1);
    if (start > 0) {
      selectedLines.unshift("... [пропущены общие разделы документа] ...");
    }
    if (end < lines.length - 1) {
      selectedLines.push("... [пропущены общие разделы документа] ...");
    }

    return selectedLines.join("\n");
  }

  // ----------------------- Private Helpers -----------------------

  private unzipEntries(buffer: Buffer): Map<string, Buffer> {
    const entries = new Map<string, Buffer>();
    let offset = 0;

    while (offset < buffer.length - 30) {
      if (buffer.readUInt32LE(offset) === 0x04034b50) {
        const method = buffer.readUInt16LE(offset + 8);
        const compressedSize = buffer.readUInt32LE(offset + 18);
        const nameLen = buffer.readUInt16LE(offset + 26);
        const extraLen = buffer.readUInt16LE(offset + 28);
        const name = buffer.toString("utf-8", offset + 30, offset + 30 + nameLen);
        const dataStart = offset + 30 + nameLen + extraLen;

        if (dataStart + compressedSize <= buffer.length) {
          const data = buffer.subarray(dataStart, dataStart + compressedSize);
          if (method === 0) {
            entries.set(name, data);
          } else if (method === 8) {
            try {
              entries.set(name, inflateRawSync(data));
            } catch {
              // ignore damaged zip entry
            }
          }
        }
        offset = dataStart + compressedSize;
      } else {
        offset++;
      }
    }
    return entries;
  }

  private extractXmlText(xml: string): string {
    return xml
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  private docxTableToMarkdown(tblXml: string): string {
    const rows: string[][] = [];
    const trRegex = /<w:tr\b[\s\S]*?<\/w:tr>/gi;
    let trMatch: RegExpExecArray | null;

    while ((trMatch = trRegex.exec(tblXml)) !== null) {
      const rowCells: string[] = [];
      const tcRegex = /<w:tc\b[\s\S]*?<\/w:tc>/gi;
      let tcMatch: RegExpExecArray | null;
      while ((tcMatch = tcRegex.exec(trMatch[0])) !== null) {
        rowCells.push(this.extractXmlText(tcMatch[0]));
      }
      if (rowCells.length > 0) rows.push(rowCells);
    }

    return this.formatRowsAsMarkdownTable(rows);
  }

  private xlsxSheetToMarkdown(sheetXml: string, sharedStrings: string[]): string {
    const grid: Map<number, Map<number, string>> = new Map();
    const rowRegex = /<row\s+r="(\d+)"[\s\S]*?<\/row>/gi;
    let rowMatch: RegExpExecArray | null;

    while ((rowMatch = rowRegex.exec(sheetXml)) !== null) {
      const rowIndex = parseInt(rowMatch[1]!, 10);
      const rowRowMap = new Map<number, string>();
      const cRegex = /<c\s+r="([A-Z]+)(\d+)"(?:\s+t="([^"]+)")?[\s\S]*?(?:<v>([\s\S]*?)<\/v>|<is><t>([\s\S]*?)<\/t><\/is>)?<\/c>/gi;
      let cMatch: RegExpExecArray | null;

      while ((cMatch = cRegex.exec(rowMatch[0])) !== null) {
        const colLetters = cMatch[1]!;
        const colIndex = this.colLettersToIndex(colLetters);
        const type = cMatch[3];
        const val = cMatch[4] ?? cMatch[5] ?? "";

        let cellText = val;
        if (type === "s") {
          const sIndex = parseInt(val, 10);
          cellText = sharedStrings[sIndex] ?? val;
        }
        rowRowMap.set(colIndex, cellText.trim());
      }
      if (rowRowMap.size > 0) grid.set(rowIndex, rowRowMap);
    }

    if (grid.size === 0) return "";

    const sortedRowIndices = Array.from(grid.keys()).sort((a, b) => a - b);
    let maxCol = 1;
    for (const rowMap of grid.values()) {
      for (const col of rowMap.keys()) {
        if (col > maxCol) maxCol = col;
      }
    }
    // Limit to reasonable column width (e.g. 20 columns)
    maxCol = Math.min(maxCol, 20);

    const rows: string[][] = [];
    for (const r of sortedRowIndices) {
      const rowMap = grid.get(r)!;
      const rowValues: string[] = [];
      for (let c = 1; c <= maxCol; c++) {
        rowValues.push(rowMap.get(c) ?? "");
      }
      // Only keep if not completely empty
      if (rowValues.some((v) => v.length > 0)) {
        rows.push(rowValues);
      }
    }

    return this.formatRowsAsMarkdownTable(rows);
  }

  private colLettersToIndex(letters: string): number {
    let index = 0;
    for (let i = 0; i < letters.length; i++) {
      index = index * 26 + (letters.charCodeAt(i) - 64);
    }
    return index;
  }

  private htmlTableToMarkdown(tableInnerHtml: string): string {
    const rows: string[][] = [];
    const trRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    let trMatch: RegExpExecArray | null;

    while ((trMatch = trRegex.exec(tableInnerHtml)) !== null) {
      const cells: string[] = [];
      const cellRegex = /<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/gi;
      let cellMatch: RegExpExecArray | null;
      while ((cellMatch = cellRegex.exec(trMatch[1]!)) !== null) {
        const text = this.decodeHtmlEntities(cellMatch[1]!.replace(/<[^>]+>/g, " "))
          .replace(/\s+/g, " ")
          .trim();
        cells.push(text);
      }
      if (cells.length > 0) rows.push(cells);
    }

    return this.formatRowsAsMarkdownTable(rows);
  }

  private formatRowsAsMarkdownTable(rows: string[][]): string {
    if (rows.length === 0) return "";
    const colCount = Math.max(...rows.map((r) => r.length));
    if (colCount === 0) return "";

    const cleanRows = rows.map((r) => {
      const full = [...r];
      while (full.length < colCount) full.push("");
      return full.map((cell) => cell.replace(/\|/g, "\\|").replace(/\n/g, " "));
    });

    const header = cleanRows[0]!;
    const separator = Array(colCount).fill("---");
    const dataRows = cleanRows.slice(1);

    const out: string[] = [];
    out.push(`| ${header.join(" | ")} |`);
    out.push(`| ${separator.join(" | ")} |`);
    for (const d of dataRows) {
      out.push(`| ${d.join(" | ")} |`);
    }
    return out.join("\n");
  }

  private parseCsvLine(line: string, delimiter: string): string[] {
    const values: string[] = [];
    let current = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === delimiter && !inQuotes) {
        values.push(current.trim());
        current = "";
      } else {
        current += char;
      }
    }
    values.push(current.trim());
    return values;
  }

  private decodeHtmlEntities(str: string): string {
    return str
      .replace(/&nbsp;/g, " ")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&#(\d+);/g, (_m, num) => String.fromCharCode(parseInt(num, 10)))
      .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
  }

  private extractPdfTextFallback(buffer: Buffer): string {
    const raw = buffer.toString("binary");
    const textPieces: string[] = [];

    // Extract text from uncompressed BT ... ET blocks if present
    const btRegex = /BT[\s\S]*?ET/g;
    let match: RegExpExecArray | null;

    while ((match = btRegex.exec(raw)) !== null) {
      const block = match[0];
      const tjRegex = /\(([^)]*)\)\s*Tj/g;
      let tjMatch: RegExpExecArray | null;
      while ((tjMatch = tjRegex.exec(block)) !== null) {
        textPieces.push(tjMatch[1]!);
      }
    }

    if (textPieces.length > 10) {
      return textPieces.join(" ").replace(/\s+/g, " ");
    }

    return "PDF документ загружен. Текст и таблицы будут обработаны через встроенный мультимодальный анализатор.";
  }
}
