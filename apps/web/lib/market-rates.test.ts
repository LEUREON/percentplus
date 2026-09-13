import { describe, expect, it } from "vitest";

import {
  parseCbrCurrencies,
  parseCbrKeyRate,
  parseMonetaryPolicyRates,
  parseRuonia
} from "./market-rates";

describe("CBR market rate parsers", () => {
  it("reads per-unit currency values", () => {
    expect(
      parseCbrCurrencies(
        '<ValCurs Date="01.08.2026"><Valute><CharCode>USD</CharCode><Nominal>1</Nominal><Name>Доллар США</Name><Value>79,4580</Value><VunitRate>79,4580</VunitRate></Valute><Valute><CharCode>EUR</CharCode><Nominal>1</Nominal><Name>Евро</Name><Value>91,2040</Value><VunitRate>91,2040</VunitRate></Valute><Valute><CharCode>CNY</CharCode><Nominal>1</Nominal><Name>Китайский юань</Name><Value>11,0730</Value><VunitRate>11,0730</VunitRate></Valute></ValCurs>'
      )
    ).toEqual({
      allCurrencies: [
        { code: "USD", name: "Доллар США", nominal: 1, unitValue: 79.458, value: 79.458 },
        { code: "EUR", name: "Евро", nominal: 1, unitValue: 91.204, value: 91.204 },
        { code: "CNY", name: "Китайский юань", nominal: 1, unitValue: 11.073, value: 11.073 }
      ],
      asOf: "2026-08-01",
      currencies: [
        { code: "USD", value: 79.458 },
        { code: "EUR", value: 91.204 },
        { code: "CNY", value: 11.073 }
      ]
    });
  });

  it("reads the latest RUONIA cell", () => {
    const html =
      "<tr><td>Дата ставки</td><td>29.07.2026</td><td>30.07.2026</td></tr><tr><td>Ставка RUONIA, % годовых</td><td>13,90</td><td>13,99</td></tr>";
    expect(parseRuonia(html)).toEqual({ asOf: "2026-07-30", value: 13.99 });
  });

  it("reads the latest CBR key rate row", () => {
    const html =
      "<table><tr><th>Дата</th><th>Ставка</th></tr><tr><td>31.07.2026</td><td>14,00</td></tr><tr><td>30.07.2026</td><td>14,00</td></tr></table>";
    expect(parseCbrKeyRate(html)).toEqual({ asOf: "2026-07-31", value: 14 });
  });

  it("reads monetary policy operation rates", () => {
    const html =
      "<table><tr><th>Дата</th></tr><tr><td>31.07.2026</td><td>13,00</td><td>14,00</td><td>14,00</td><td>14,10</td><td>14,25</td><td>14,25</td><td>14,50</td><td>15,00</td><td>15,75</td></tr></table>";
    expect(parseMonetaryPolicyRates(html)).toEqual({
      asOf: "2026-07-31",
      depositAuction: 14,
      depositStanding: 13,
      lendingStanding: 15,
      repoAuction: 14,
      repoOneMonth: 14.1,
      repoOneYear: 14.25
    });
  });
});
