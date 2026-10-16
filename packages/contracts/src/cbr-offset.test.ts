import { describe, expect, it } from "vitest";
import { cbrOffsetEvidence, cbrOffsetDefinition } from "./cbr-offset.js";
describe("explicit additive CBR evidence", () => {
  it.each([
    ["КС + 2,00%", 2],
    ["КС* − 0,4 п.п.", -0.4],
    ["Ключевая ставка Банка России минус 0.4 процентных пункта", -0.4],
    ["Ключевая ставка ЦБ РФ плюс 2 процентных пункта", 2],
    ["КС + 0%", 0],
    ["Ставка ЦБ – 1%", -1],
    ["КС + 2%; КС + 2%", 2]
  ])("accepts explicit signed formula %s", (quote, expected) => {
    expect(cbrOffsetEvidence(quote as string, expected as number)).toBe(true);
  });
  it.each([
    "Ставка 16% годовых, ставка ЦБ 14%",
    "КС + 2 месяца",
    "КС + 2% и КС + 3%",
    "КС + 2% × 1,5",
    "КС + 2% + 1%",
    "КС * 1,2 + 2%",
    "1,2 × КС + 2%",
    "0,5 * (КС + 2%)",
    "(КС + 2%) / 2",
    "1% + КС + 2%",
    "КС + 2%, но не более 16%",
    "КС минус 2%",
    "Другой показатель + 2%"
  ])("rejects inferred, conflicting, nonadditive or wrong-sign evidence: %s", (quote) => {
    expect(cbrOffsetEvidence(quote, 2)).toBe(false);
  });
});

const table = `Размер фиксированного значения
|   |  120 дней  |  181 день  |  213 дней  |  367 дней  |  548 дней  |  731 день  |  1095 дней  |
| --- | --- | --- | --- | --- | --- | --- | --- |
|  от 100 000 ₽ до 15 000 000 ₽  |  -0,4%  |  -0,3%  |  -0,2%  |  -0,2%  |  0,3%  |  1%  |  2%  |`;
const formulaQuote =
  "Итоговая процентная ставка = ключевая ставка Банка России, действующая на каждый день срока\nдействия Вклада + фиксированное значение.";
const context = {
  durationMode: "cbr",
  currency: "RUB",
  termFromDays: 1095,
  termToDays: 1095,
  amountFrom: 100000,
  amountTo: 15000000
};
const proof = { context: JSON.stringify(context), formulaQuote };
describe("CBR fixed-value tables with independent formula proof", () => {
  it("binds every signed value to its term and amount rather than merely finding a number", () => {
    for (const [days, expected] of [
      [120, -0.4],
      [181, -0.3],
      [213, -0.2],
      [367, -0.2],
      [548, 0.3],
      [731, 1],
      [1095, 2]
    ]) {
      expect(
        cbrOffsetEvidence(table, expected!, {
          ...proof,
          context: JSON.stringify({ ...context, termFromDays: days, termToDays: days })
        })
      ).toBe(true);
    }
    expect(cbrOffsetEvidence(table, 1, proof)).toBe(false);
    expect(cbrOffsetEvidence(table, -2, proof)).toBe(false);
    expect(cbrOffsetEvidence(table, 2)).toBe(false);
  });
  it("requires a definition from readable source text and rejects nominal rates and nonadditive rules", () => {
    expect(cbrOffsetDefinition(formulaQuote)).toBe(formulaQuote);
    for (const text of [
      "Итоговая ставка 16%, ЦБ 14%",
      "Ключевая ставка * 2 + фиксированное значение.",
      "Ключевая ставка + фиксированное значение, но не более 16%.",
      "Ключевая ставка минус фиксированное значение.",
      "1% + ключевая ставка + фиксированное значение.",
      "Ключевая ставка минус скидка плюс фиксированное значение."
    ]) {
      expect(cbrOffsetDefinition(text)).toBeNull();
      expect(cbrOffsetEvidence(table, 2, { ...proof, formulaQuote: text })).toBe(false);
    }
    expect(cbrOffsetDefinition("КС + фиксированное значение.")).toBe(
      "КС + фиксированное значение."
    );
    expect(
      cbrOffsetEvidence(
        table.replace("Размер фиксированного значения", "Процентные ставки"),
        2,
        proof
      )
    ).toBe(false);
  });
  it("rejects different bounds, ambiguous columns/rows, omitted headers and malformed contexts", () => {
    for (const patch of [
      { termFromDays: 730, termToDays: 730 },
      { termToDays: 1200 },
      { amountFrom: 500000 },
      { amountTo: 20000000 },
      { currency: "CNY" },
      { durationMode: "all" }
    ]) {
      expect(
        cbrOffsetEvidence(table, 2, { ...proof, context: JSON.stringify({ ...context, ...patch }) })
      ).toBe(false);
    }
    for (const quote of [
      table.replace("120 дней", "1095 дней"),
      table + "\n" + table.split("\n").at(-1),
      table.replace("1095 дней", "36 месяцев"),
      table.replace("| --- | --- |", "| xx | xx |"),
      table.replace("|  2%  |", "|  2  |"),
      table.replace("|  2%  |", "|  16%  |")
    ]) {
      expect(cbrOffsetEvidence(quote, 2, proof)).toBe(false);
    }
    expect(cbrOffsetEvidence(table, 2, { ...proof, context: "broken" })).toBe(false);
  });
});
