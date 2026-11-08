import { access, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const execFileMock = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", () => ({ execFile: execFileMock }));
import { checkOcrAvailability, parseOcrTsv, recognizePage } from "./document-ocr.js";

const header =
  "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext";
function word(text: string, left: number, top: number, confidence = 97, block = 1) {
  return `5\t1\t${block}\t1\t1\t1\t${left}\t${top}\t40\t20\t${confidence}\t${text}`;
}
function tsv(...words: string[]) {
  return [header, ...words, ""].join("\n");
}
type Callback = (
  error: (Error & { code?: string; killed?: boolean }) | null,
  stdout: string,
  stderr: string
) => void;

const clearText = tsv(word("Ставка", 10, 10), word("16,5%", 180, 10));
afterEach(() => {
  vi.unstubAllEnvs();
  execFileMock.mockReset();
});

describe("OCR document boundaries", () => {
  it("aligns table cells from different blocks by coordinates without changing numbers", () => {
    const result = parseOcrTsv(
      tsv(
        word("181", 10, 10, 96, 1),
        word("365", 10, 50, 96, 1),
        word("16,50%", 180, 12, 96, 2),
        word("15,00%", 180, 52, 96, 2)
      )
    );
    expect(result.text).toBe("181\t16,50%\n365\t15,00%");
    expect(result.confidence).toBeCloseTo(0.96);
    expect(result.warnings).toEqual([]);
  });
  it("does not hide uncertain numbers behind confident surrounding text", () => {
    const result = parseOcrTsv(
      tsv(
        word("Гарантированная ставка по вкладу при соблюдении условий", 10, 10, 99),
        word("16,5%", 180, 40, 35)
      )
    );
    expect(result.text).toContain("16,5%");
    expect(result.confidence).toBe(0.35);
    expect(result.warnings.join(" ")).toContain("числовых");
  });
  it.each([
    "text only",
    tsv("5\t1\tbroken"),
    tsv(word("16%", 10, 10).replace("\t97\t", "\tNaN\t")),
    tsv(word("16%", -10, 10)),
    tsv(word("16%", 10, 10).replace("\t97\t", "\t\t"))
  ])("rejects malformed OCR output instead of accepting untraceable words", (value) => {
    expect(() => parseOcrTsv(value)).toThrow();
  });
  it("returns empty-page uncertainty and rejects oversized output", () => {
    expect(parseOcrTsv(tsv())).toMatchObject({ text: "", confidence: 0 });
    expect(() => parseOcrTsv("a".repeat(2 * 1024 * 1024 + 1))).toThrow("2 МБ");
  });
  it("passes an isolated file to the executable with bounded execution and always removes it", async () => {
    let inputPath = "";
    vi.stubEnv("AI_OCR_EXECUTABLE", "/custom directory/tesseract");
    execFileMock.mockImplementation(
      (
        executable: string,
        args: string[],
        options: Record<string, unknown>,
        callback: Callback
      ) => {
        expect(executable).toBe("/custom directory/tesseract");
        expect(args.slice(1)).toEqual(["stdout", "-l", "rus+eng", "--psm", "3", "tsv"]);
        expect(options).toMatchObject({
          timeout: 30000,
          maxBuffer: 2097152,
          killSignal: "SIGKILL"
        });
        expect(options).not.toHaveProperty("shell");
        inputPath = args[0]!;
        void readFile(inputPath).then((content) => {
          expect([...content]).toEqual([1, 2, 3]);
          callback(null, clearText, "");
        });
      }
    );
    expect((await recognizePage(new Uint8Array([1, 2, 3]))).text).toContain("16,5%");
    await expect(access(dirname(inputPath))).rejects.toThrow();
  });
  it("reports process timeout and cleans up the temporary page on failure", async () => {
    let inputPath = "";
    execFileMock.mockImplementation(
      (_executable: string, args: string[], _options: unknown, callback: Callback) => {
        inputPath = args[0]!;
        callback(
          Object.assign(new Error("internal command data"), { killed: true }),
          "",
          "internal details"
        );
      }
    );
    await expect(recognizePage(new Uint8Array([1]))).rejects.toMatchObject({ code: "OCR_TIMEOUT" });
    await expect(access(dirname(inputPath))).rejects.toThrow();
  });
  it("returns a clear missing-executable error and requires both language packs", async () => {
    execFileMock.mockImplementation(
      (_file: string, _args: string[], _options: unknown, callback: Callback) =>
        callback(Object.assign(new Error("secret executable path"), { code: "ENOENT" }), "", "")
    );
    await expect(recognizePage(new Uint8Array([1]))).rejects.toMatchObject({
      code: "OCR_UNAVAILABLE"
    });
    expect(await checkOcrAvailability()).toMatchObject({ available: false });
    execFileMock.mockImplementation(
      (_file: string, _args: string[], _options: unknown, callback: Callback) =>
        callback(null, "List of available languages (1):\neng\n", "")
    );
    expect(await checkOcrAvailability()).toMatchObject({ available: false });
    execFileMock.mockImplementation(
      (_file: string, _args: string[], _options: unknown, callback: Callback) =>
        callback(null, "List of available languages (2):\neng\nrus\n", "")
    );
    expect(await checkOcrAvailability()).toMatchObject({ available: true });
  });
  it("cancels without starting an OCR process when already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(recognizePage(new Uint8Array([1]), controller.signal)).rejects.toThrow();
    expect(execFileMock).not.toHaveBeenCalled();
  });
});
