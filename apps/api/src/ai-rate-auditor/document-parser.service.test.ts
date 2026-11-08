import { describe, expect, it, vi } from "vitest";
import { DocumentParserService, SOURCE_RETRY_NOTE } from "./document-parser.service.js";
import { AI_AUDITOR_LIMITS } from "@bank-scanner/contracts/ai-rate-auditor";
import { AuditRequestError } from "./audit-request-error.js";

describe("DocumentParserService", () => {
  const service = new DocumentParserService();

  it("recovers transient source errors without accepting an outside bank redirect", async () => {
    const parser = new DocumentParserService();
    const url = "https://bank.example/product";
    const loaded = { ...parser.parseHtml("<main>Условия вклада и ставки</main>"), sourceUrl: url };
    const read = vi.spyOn(parser, "parseFromUrl");
    read.mockRejectedValueOnce(new AuditRequestError("Временная ошибка", { code: "HTTP_503" }));
    read.mockResolvedValueOnce(loaded);
    expect(await parser.parseSources(url, "", "Тест", undefined, true)).toMatchObject({
      incomplete: false,
      warnings: [SOURCE_RETRY_NOTE],
      sources: [{ url, status: "loaded" }]
    });
    expect(read).toHaveBeenCalledTimes(2);
    read.mockResolvedValueOnce({ ...loaded, sourceUrl: "https://unknown.example/tariff" });
    await expect(parser.parseSources(url, "", "Тест", undefined, true)).rejects.toThrow(
      "неподтверждённый домен"
    );
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("parses HTML tables and extracts text accurately into markdown", () => {
    const html = `
      <html>
        <head><title>Тест</title></head>
        <body>
          <h1>Тарифы по вкладу "Доходный"</h1>
          <p>Действует с 01 октября 2026 года.</p>
          <table>
            <tr><th>Срок</th><th>Сумма от</th><th>Ставка</th></tr>
            <tr><td>181 день</td><td>100 000 руб</td><td>16,50%</td></tr>
            <tr><td>365 дней</td><td>100 000 руб</td><td>15,00%</td></tr>
          </table>
        </body>
      </html>
    `;

    const result = service.parseHtml(html);
    expect(result.format).toBe("html");
    expect(result.tablesFound).toBe(1);
    expect(result.text).toContain('# Тарифы по вкладу "Доходный"');
    expect(result.text).toContain("| Срок | Сумма от | Ставка |");
    expect(result.text).toContain("| 181 день | 100 000 руб | 16,50% |");
  });

  it("parses CSV into structured markdown table", () => {
    const csv = `Срок;Сумма;Ставка\n91 день;50000;14.5\n181 день;100000;16.2\n`;
    const result = service.parseCsv(Buffer.from(csv, "utf-8"));

    expect(result.format).toBe("csv");
    expect(result.tablesFound).toBe(1);
    expect(result.text).toContain("| Срок | Сумма | Ставка |");
    expect(result.text).toContain("| 181 день | 100000 | 16.2 |");
  });

  it("keeps rates aligned with merged term and amount cells", () => {
    const parsed = service.parseHtml(`<table>
      <tr><th rowspan="2">Срок</th><th colspan="2">Ставка годовых</th></tr>
      <tr><th>До 1 млн</th><th>От 1 млн</th></tr>
      <tr><td rowspan="2">181 день</td><td>15%</td><td>16%</td></tr>
      <tr><td>14%</td><td>15%</td></tr>
    </table>`);
    expect(parsed.text).toContain("| Срок | Ставка годовых | Ставка годовых |");
    expect(parsed.text).toContain("| Срок | До 1 млн | От 1 млн |");
    expect(parsed.text).toContain("| 181 день | 14% | 15% |");
    expect(() =>
      service.parseHtml('<table><tr><td rowspan="1000000">16%</td></tr></table>')
    ).toThrow("объединённых");
  });

  it("extracts most relevant window when document exceeds max characters", () => {
    const longText =
      Array.from(
        { length: 500 },
        (_, i) => `Параграф ${i}: Общие правила обслуживания банка.`
      ).join("\n") +
      `\n\nТаблица тарифов по вкладу "Премиум": ставка 18.5% годовых на срок 365 дней.\n\n` +
      Array.from({ length: 500 }, (_, i) => `Параграф юридический ${i}: Страхование вкладов.`).join(
        "\n"
      );

    const window = service.extractRelevantWindow(longText, ["Премиум", "ставка"], 1000);
    expect(window).toContain("Премиум");
    expect(window).toContain("18.5%");
  });

  it("handles plain text fallback seamlessly", async () => {
    const txt = "Базовая процентная ставка по вкладу составляет 15% годовых.";
    const result = await service.parseFromBuffer(
      Buffer.from(txt, "utf-8"),
      "text/plain",
      "rates.txt"
    );

    expect(result.format).toBe("text");
    expect(result.text).toBe(txt);
  });
});

describe("real Office and hostile document handling", () => {
  const service = new DocumentParserService();
  it("reads DOCX ZIPs and preserves decoded text", async () => {
    const { zipSync, strToU8 } = await import("fflate");
    const doc = zipSync({
      "[Content_Types].xml": strToU8(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>'
      ),
      "word/document.xml": strToU8(
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Ставка 16,5% &amp; условия</w:t></w:r></w:p></w:body></w:document>'
      )
    });
    expect((await service.parseFromBuffer(Buffer.from(doc), "", "rates.docx")).text).toContain(
      "Ставка 16,5% & условия"
    );
  });
  it("preserves XLSX sheet names, blank columns, formatted percentages and formula results", async () => {
    const { default: ExcelJS } = await import("exceljs");
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet("Тарифы");
    sheet.addRow(["Срок", "", "Ставка"]);
    sheet.addRow([181, "", 0.165]);
    sheet.getCell("C2").numFmt = "0.00%";
    sheet.getCell("C3").value = { formula: "C2+0.01", result: 0.175 };
    sheet.getCell("C3").numFmt = "0.00%";
    const parsed = await service.parseFromBuffer(
      Buffer.from(await book.xlsx.writeBuffer()),
      "",
      "rates.xlsx?download=1"
    );
    expect(parsed.text).toContain("### Тарифы");
    expect(parsed.text).toContain("| 181 |  | 16.5% |");
    expect(parsed.text).toContain("17.5%");
  });
  it("supports quoted multiline CSV and Cyrillic windows-1251 text", async () => {
    expect(service.parseCsv(Buffer.from('Продукт;Ставка\n"Вклад\nПремиум";"16,5"')).text).toContain(
      "Вклад Премиум"
    );
    expect(
      (
        await service.parseFromBuffer(
          Buffer.from([0xd1, 0xf2, 0xe0, 0xe2, 0xea, 0xe0]),
          "text/plain"
        )
      ).text
    ).toBe("Ставка");
  });
  it("rejects unsupported binaries and oversized uploads instead of treating them as text", async () => {
    await expect(
      service.parseFromBuffer(Buffer.from([208, 207, 17, 224]), "", "rates.xls")
    ).rejects.toThrow("не поддерживается");
    await expect(
      service.parseFromBuffer(Buffer.alloc(AI_AUDITOR_LIMITS.maxDocumentBytes + 1))
    ).rejects.toThrow("25 МБ");
    await expect(service.parseFromBuffer(Buffer.from([0, 1, 2, 3]))).rejects.toThrow("бинарный");
  });
  it("limits ZIP expansion before Office parsing", async () => {
    const { zipSync } = await import("fflate");
    const zip = zipSync({ "word/document.xml": new Uint8Array(20_000_001) });
    await expect(service.parseFromBuffer(Buffer.from(zip))).rejects.toThrow("распаковки");
  });
});

describe("PDF and OpenDocument", () => {
  const service = new DocumentParserService();
  it("reads every page of a 50-page PDF, including text beyond the old 120k input budget", async () => {
    const pageIds = Array.from({ length: 50 }, (_, i) => 4 + i * 2);
    const objects = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count 50 >>`,
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
    ];
    for (const [i, id] of pageIds.entries()) {
      const lines = [
        `PAGE_MARKER_${i + 1}_END`,
        ...Array.from(
          { length: 44 },
          (_, line) =>
            `Page ${i + 1} line ${line + 1}: Deposit annual rate 16.5 percent. Terms and conditions apply.`
        )
      ];
      const stream = `BT /F1 8 Tf 10 TL 20 800 Td ${lines.map((text, index) => `${index ? "T* " : ""}(${text}) Tj`).join("\n")} ET`;
      objects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${id + 1} 0 R >>`,
        `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
      );
    }
    // A valid PDF comment makes this file larger than the old 8/10 MB upload limits.
    let pdf = `%PDF-1.4\n%${"x".repeat(11 * 1024 * 1024)}\n`;
    const offsets = [0];
    objects.forEach((object, index) => {
      offsets.push(pdf.length);
      pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    });
    const start = pdf.length;
    const size = objects.length + 1;
    pdf += `xref\n0 ${size}\n0000000000 65535 f \n${offsets
      .slice(1)
      .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
      .join("")}trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
    const parsed = await service.parseFromBuffer(
      Buffer.from(pdf),
      "application/pdf",
      "50-pages.pdf"
    );
    for (let page = 1; page <= 50; page++) expect(parsed.text).toContain(`PAGE_MARKER_${page}_END`);
    expect(parsed.text.length).toBeGreaterThan(120000);
    expect(parsed.text.length).toBeLessThan(AI_AUDITOR_LIMITS.maxInputChars);
  });
  it("extracts text using the installed pdf-parse v2 API", async () => {
    const stream = "BT /F1 12 Tf 20 100 Td (Deposit rate 16.5% annual) Tj ET";
    const objects = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`
    ];
    let pdf = "%PDF-1.4\n";
    const offsets = [0];
    objects.forEach((object, i) => {
      offsets.push(pdf.length);
      pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
    });
    const start = pdf.length;
    pdf += `xref\n0 6\n0000000000 65535 f \n${offsets
      .slice(1)
      .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
      .join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
    const result = await service.parseFromBuffer(Buffer.from(pdf), "application/pdf", "rates.pdf");
    expect(result.text).toContain("Deposit rate 16.5% annual");
    expect(result.inlineData?.mimeType).toBe("application/pdf");
  });
  it("preserves ODS repetitions, percentages and sheet names", async () => {
    const { zipSync, strToU8 } = await import("fflate");
    const zip = zipSync({
      mimetype: strToU8("application/vnd.oasis.opendocument.spreadsheet"),
      "content.xml": strToU8(
        '<office:document xmlns:office="office" xmlns:table="table" xmlns:text="text"><table:table table:name="Rates"><table:table-row><table:table-cell><text:p>181 days</text:p></table:table-cell><table:table-cell table:number-columns-repeated="2"/><table:table-cell office:value-type="percentage" office:value="0.165"/><table:table-cell table:number-columns-repeated="100000"/></table:table-row></table:table></office:document>'
      )
    });
    const result = await service.parseFromBuffer(Buffer.from(zip), "", "rates.ods");
    expect(result.text).toContain("### Rates");
    expect(result.text).toContain("| 181 days |  |  | 16.5% |");
  });
});

it("preserves escaped inequalities in HTML table cells", () => {
  const result = new DocumentParserService().parseHtml(
    "<table><tr><td>Сумма &lt; 100000</td><td>16.5%</td></tr></table>"
  );
  expect(result.text).toContain("Сумма < 100000");
});
it("ignores separators inside quoted CSV headers", () => {
  const result = new DocumentParserService().parseCsv(
    Buffer.from('"Продукт, банк, условия";Ставка\nВклад;16.5')
  );
  expect(result.text).toContain("| Вклад | 16.5 |");
});

it("excludes global header menus from extracted product text without dropping tariff accordions", () => {
  const result = new DocumentParserService().parseHtml(
    '<header><a href="/business/">Тариф РКО</a></header><div role="navigation">Private Banking</div><h1>ГПБ-счёт</h1><details><summary>Условия</summary><p>Базовая ставка 9%</p></details>'
  );
  expect(result.text).toContain("Базовая ставка 9%");
  expect(result.text).not.toContain("Тариф РКО");
  expect(result.text).not.toContain("Private Banking");
});
