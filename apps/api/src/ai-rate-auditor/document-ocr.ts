import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 30_000;
const TSV_HEADER =
  "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext";

export class DocumentOcrError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "DocumentOcrError";
  }
}

export interface OcrPageResult {
  text: string;
  /** Recognition quality only. OCR output still requires source verification. */
  confidence: number;
  warnings: string[];
}

type Word = {
  page: number;
  left: number;
  top: number;
  width: number;
  height: number;
  confidence: number;
  text: string;
};

export function parseOcrTsv(tsv: string): OcrPageResult {
  if (Buffer.byteLength(tsv, "utf8") > MAX_OUTPUT_BYTES)
    throw new DocumentOcrError("OCR_OUTPUT_LIMIT", "Результат распознавания превышает 2 МБ.");
  const lines = tsv.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (lines.shift() !== TSV_HEADER)
    throw new DocumentOcrError(
      "OCR_INVALID_OUTPUT",
      "Распознавание вернуло некорректную таблицу слов."
    );
  const words: Word[] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    const fields = line.split("\t");
    const level = Number(fields[0]);
    if (fields.length < 12 || !Number.isInteger(level) || level < 1 || level > 5)
      throw new DocumentOcrError(
        "OCR_INVALID_OUTPUT",
        "Повреждена строка результата распознавания."
      );
    if (level !== 5) continue;
    const coordinates = fields.slice(1, 10).map((value) => Number(value));
    const confidence = Number(fields[10]);
    if (
      coordinates.some((value) => !Number.isInteger(value) || value < 0) ||
      coordinates[0] === 0 ||
      coordinates[7] === 0 ||
      coordinates[8] === 0 ||
      fields.slice(1, 11).some((value) => !value.trim()) ||
      !Number.isFinite(confidence) ||
      confidence < 0 ||
      confidence > 100
    )
      throw new DocumentOcrError(
        "OCR_INVALID_OUTPUT",
        "Некорректные координаты или качество распознанного слова."
      );
    const text = fields.slice(11).join(" ").trim();
    if (text)
      words.push({
        page: coordinates[0]!,
        left: coordinates[5]!,
        top: coordinates[6]!,
        width: coordinates[7]!,
        height: coordinates[8]!,
        confidence: confidence / 100,
        text
      });
  }
  if (!words.length)
    return { text: "", confidence: 0, warnings: ["На странице не удалось распознать текст."] };

  words.sort((a, b) => a.page - b.page || a.top - b.top || a.left - b.left);
  const rows: Array<{ page: number; center: number; height: number; words: Word[] }> = [];
  for (const word of words) {
    const row = rows.at(-1);
    const center = word.top + word.height / 2;
    // Words in separate table cells can have different Tesseract block/line IDs.
    // Merge only overlapping baselines, then retain horizontal gaps as tab stops.
    if (
      row &&
      row.page === word.page &&
      Math.abs(row.center - center) <= Math.min(row.height, word.height) / 2
    ) {
      row.words.push(word);
    } else rows.push({ page: word.page, center, height: word.height, words: [word] });
  }
  let lastPage = rows[0]!.page;
  const text = rows
    .map((row) => {
      row.words.sort((a, b) => a.left - b.left);
      let previous: Word | undefined;
      const content = row.words
        .map((word) => {
          const gap = previous ? word.left - previous.left - previous.width : 0;
          const charWidth = previous ? previous.width / Math.max(1, previous.text.length) : 0;
          const separator = previous ? (gap > Math.max(12, charWidth * 2.5) ? "\t" : " ") : "";
          previous = word;
          return separator + word.text;
        })
        .join("");
      const pageBreak = row.page !== lastPage ? "\n" : "";
      lastPage = row.page;
      return pageBreak + content;
    })
    .join("\n");
  const average =
    words.reduce((sum, word) => sum + word.confidence * word.text.length, 0) /
    words.reduce((sum, word) => sum + word.text.length, 0);
  const numbers = words.filter((word) => /[\d%]/u.test(word.text));
  const confidence = numbers.reduce((minimum, word) => Math.min(minimum, word.confidence), average);
  const uncertainNumbers = numbers.filter((word) => word.confidence < 0.85);
  const warnings = uncertainNumbers.length
    ? [
        `Низкая уверенность в ${uncertainNumbers.length} числовых фрагментах. Сверьте проценты, суммы и сроки с изображением.`
      ]
    : [];
  if (average < 0.85) warnings.push("Низкое качество распознавания текста страницы.");
  return { text, confidence, warnings };
}

function runTesseract(args: string[], signal?: AbortSignal, timeout = TIMEOUT_MS): Promise<string> {
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    execFile(
      process.env.AI_OCR_EXECUTABLE?.trim() || "tesseract",
      args,
      {
        encoding: "utf8",
        timeout,
        maxBuffer: MAX_OUTPUT_BYTES,
        killSignal: "SIGKILL",
        windowsHide: true,
        env: { ...process.env, OMP_THREAD_LIMIT: "1" },
        ...(signal ? { signal } : {})
      },
      (error, stdout, stderr) => {
        if (!error) return resolve(stdout);
        const code = (error as NodeJS.ErrnoException).code;
        if (signal?.aborted)
          return reject(
            new DocumentOcrError("OCR_CANCELLED", "Распознавание страницы остановлено.")
          );
        if (code === "ENOENT")
          return reject(
            new DocumentOcrError(
              "OCR_UNAVAILABLE",
              "Для чтения сканов установите Tesseract с русским и английским языками или задайте AI_OCR_EXECUTABLE."
            )
          );
        if (code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER")
          return reject(
            new DocumentOcrError("OCR_OUTPUT_LIMIT", "Результат распознавания превышает 2 МБ.")
          );
        if (error.killed)
          return reject(
            new DocumentOcrError(
              "OCR_TIMEOUT",
              `Истекло время распознавания страницы (${Math.ceil(timeout / 1000)} секунд).`
            )
          );
        if (
          /Failed loading language|Error opening data file|couldn't load any languages/i.test(
            stderr
          )
        )
          return reject(
            new DocumentOcrError(
              "OCR_LANGUAGES_MISSING",
              "Установите языковые данные Tesseract rus и eng для чтения сканов."
            )
          );
        reject(new DocumentOcrError("OCR_FAILED", "Не удалось распознать изображение страницы."));
      }
    );
  });
}

export async function checkOcrAvailability(
  signal?: AbortSignal
): Promise<{ available: boolean; message: string }> {
  try {
    const languages = (await runTesseract(["--list-langs"], signal, 5_000))
      .split(/\r?\n/)
      .map((line) => line.trim());
    if (!languages.includes("rus") || !languages.includes("eng"))
      return {
        available: false,
        message: "Для чтения сканов нужны языковые данные Tesseract rus и eng."
      };
    return { available: true, message: "Распознавание русских и английских сканов доступно." };
  } catch (error) {
    if (signal?.aborted) throw error;
    return {
      available: false,
      message:
        error instanceof DocumentOcrError ? error.message : "Распознавание сканов недоступно."
    };
  }
}

export async function recognizePage(
  image: Uint8Array,
  signal?: AbortSignal
): Promise<OcrPageResult> {
  signal?.throwIfAborted();
  if (!image.byteLength || image.byteLength > 25 * 1024 * 1024)
    throw new DocumentOcrError(
      "OCR_INPUT_LIMIT",
      "Изображение для распознавания должно содержать от 1 байта до 25 МБ."
    );
  const directory = await mkdtemp(join(tmpdir(), "procentplus-ocr-"));
  try {
    const path = join(directory, "page.png");
    await writeFile(path, image, { mode: 0o600, ...(signal ? { signal } : {}) });
    const tsv = await runTesseract([path, "stdout", "-l", "rus+eng", "--psm", "3", "tsv"], signal);
    return parseOcrTsv(tsv);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
