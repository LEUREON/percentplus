import { describe, expect, it } from "vitest";
import { DocumentParserService } from "./document-parser.service.js";

describe("DocumentParserService", () => {
  const service = new DocumentParserService();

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
    expect(result.text).toContain("# Тарифы по вкладу \"Доходный\"");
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

  it("extracts most relevant window when document exceeds max characters", () => {
    const longText = Array.from({ length: 500 }, (_, i) => `Параграф ${i}: Общие правила обслуживания банка.`).join("\n") +
      `\n\nТаблица тарифов по вкладу "Премиум": ставка 18.5% годовых на срок 365 дней.\n\n` +
      Array.from({ length: 500 }, (_, i) => `Параграф юридический ${i}: Страхование вкладов.`).join("\n");

    const window = service.extractRelevantWindow(longText, ["Премиум", "ставка"], 1000);
    expect(window).toContain("Премиум");
    expect(window).toContain("18.5%");
  });

  it("handles plain text fallback seamlessly", async () => {
    const txt = "Базовая процентная ставка по вкладу составляет 15% годовых.";
    const result = await service.parseFromBuffer(Buffer.from(txt, "utf-8"), "text/plain", "rates.txt");

    expect(result.format).toBe("text");
    expect(result.text).toBe(txt);
  });
});
