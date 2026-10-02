import { describe, expect, it } from "vitest";
import { parseCbrKeyRateHtml } from "./cbr-rate-sync.service.js";

describe("parseCbrKeyRateHtml", () => {
  it("extracts date and key rate from valid CBR html snippet", () => {
    const html = `
      <table class="data">
        <tr><th>Дата</th><th>Ставка</th></tr>
        <tr><td>02.10.2026</td><td>14,00</td></tr>
        <tr><td>15.09.2026</td><td>13,50</td></tr>
      </table>
    `;
    const result = parseCbrKeyRateHtml(html);
    expect(result).toEqual({
      asOf: "2026-10-02",
      value: 14.0
    });
  });

  it("handles non-breaking spaces and whitespace in table cells", () => {
    const html = `
      <tr>
        <td>&nbsp; 18.08.2026 &nbsp;</td>
        <td>&nbsp; 18,00 &nbsp;</td>
      </tr>
    `;
    const result = parseCbrKeyRateHtml(html);
    expect(result).toEqual({
      asOf: "2026-08-18",
      value: 18.0
    });
  });

  it("returns null when no matching rate rows are found", () => {
    const html = "<div>Ничего не найдено</div>";
    expect(parseCbrKeyRateHtml(html)).toBeNull();
  });
});
