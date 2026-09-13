import { NextResponse } from "next/server";

import {
  parseCbrKeyRate,
  parseCbrCurrencies,
  parseMonetaryPolicyRates,
  parseRuonia,
  type MarketRatesResponse
} from "../../../lib/market-rates";

const currencyDataSource = "https://www.cbr.ru/scripts/XML_daily.asp";
const currencySource = "https://www.cbr.ru/currency_base/daily/";
const keyRateSource = "https://www.cbr.ru/hd_base/KeyRate/";
const ruoniaSource = "https://www.cbr.ru/hd_base/ruonia/";
const monetaryPolicySource = "https://www.cbr.ru/hd_base/ProcStav/IR_MPO";

async function loadText(url: string, encoding = "utf-8"): Promise<string> {
  const response = await fetch(url, {
    next: { revalidate: 3_600 },
    signal: AbortSignal.timeout(5_000)
  });
  if (!response.ok) throw new Error(`CBR responded with ${response.status}.`);
  return new TextDecoder(encoding).decode(await response.arrayBuffer());
}

export async function GET() {
  const response: MarketRatesResponse = {
    allCurrencies: [],
    asOf: null,
    currencies: [],
    keyRate: null,
    monetaryPolicy: null,
    ruonia: null,
    sources: {
      currencies: currencySource,
      keyRate: keyRateSource,
      monetaryPolicy: monetaryPolicySource,
      ruonia: ruoniaSource
    }
  };

  const [currencies, keyRate, ruonia, monetaryPolicy] = await Promise.allSettled([
    loadText(currencyDataSource, "windows-1251"),
    loadText(keyRateSource),
    loadText(ruoniaSource),
    loadText(monetaryPolicySource)
  ]);
  if (currencies.status === "fulfilled")
    Object.assign(response, parseCbrCurrencies(currencies.value));
  if (keyRate.status === "fulfilled") response.keyRate = parseCbrKeyRate(keyRate.value);
  if (ruonia.status === "fulfilled") response.ruonia = parseRuonia(ruonia.value);
  if (monetaryPolicy.status === "fulfilled")
    response.monetaryPolicy = parseMonetaryPolicyRates(monetaryPolicy.value);

  return NextResponse.json(response, {
    headers: { "cache-control": "public, s-maxage=3600, stale-while-revalidate=86400" }
  });
}
