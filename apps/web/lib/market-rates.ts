export interface MarketRateValue {
  code: "CNY" | "EUR" | "USD";
  value: number;
}

export interface MarketCurrencyRate {
  code: string;
  name: string;
  nominal: number;
  unitValue: number;
  value: number;
}

export interface MonetaryPolicyRates {
  asOf: string;
  depositAuction: number | null;
  depositStanding: number | null;
  lendingStanding: number | null;
  repoAuction: number | null;
  repoOneMonth: number | null;
  repoOneYear: number | null;
}

export interface MarketRatesResponse {
  allCurrencies: MarketCurrencyRate[];
  asOf: string | null;
  currencies: MarketRateValue[];
  keyRate: { asOf: string; value: number } | null;
  monetaryPolicy: MonetaryPolicyRates | null;
  ruonia: { asOf: string; value: number } | null;
  sources: { currencies: string; keyRate: string; monetaryPolicy: string; ruonia: string };
}

function decimal(value: string): number | null {
  const parsed = Number(value.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

function isoDate(value: string): string | null {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value.trim());
  return match === null ? null : `${match[3]}-${match[2]}-${match[1]}`;
}

function xmlValue(block: string, tag: string): string | null {
  return new RegExp(`<${tag}>([^<]+)</${tag}>`, "i").exec(block)?.[1]?.trim() ?? null;
}

export function parseCbrCurrencies(
  xml: string
): Pick<MarketRatesResponse, "allCurrencies" | "asOf" | "currencies"> {
  const date = /<ValCurs\s+Date="([^"]+)"/i.exec(xml)?.[1];
  const blocks = [...xml.matchAll(/<Valute[^>]*>[\s\S]*?<\/Valute>/gi)].map((match) => match[0]);
  const allCurrencies = blocks
    .map((block): MarketCurrencyRate | null => {
      const code = xmlValue(block, "CharCode");
      const name = xmlValue(block, "Name");
      const nominalRaw = xmlValue(block, "Nominal");
      const valueRaw = xmlValue(block, "Value");
      const unitRaw = xmlValue(block, "VunitRate");
      if (code === null || name === null || nominalRaw === null || valueRaw === null) return null;
      const nominal = decimal(nominalRaw);
      const value = decimal(valueRaw);
      const unitValue = unitRaw === null ? null : decimal(unitRaw);
      if (nominal === null || value === null || unitValue === null) return null;
      return { code, name, nominal, unitValue, value };
    })
    .filter((currency): currency is MarketCurrencyRate => currency !== null);

  const currencies: MarketRateValue[] = [];

  for (const code of ["USD", "EUR", "CNY"] as const) {
    const currency = allCurrencies.find((item) => item.code === code);
    if (currency !== undefined) currencies.push({ code, value: currency.unitValue });
  }

  return { allCurrencies, asOf: date === undefined ? null : isoDate(date), currencies };
}

function cells(row: string): string[] {
  return [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((match) =>
    match[1]!
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;|&#160;/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

export function parseRuonia(html: string): MarketRatesResponse["ruonia"] {
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((match) => cells(match[1]!));
  const dateRow = rows.find((row) => row[0]?.includes("Дата ставки"));
  const rateRow = rows.find((row) => row[0]?.includes("Ставка RUONIA"));
  const latestDate = dateRow?.at(-1);
  const latestRate = rateRow?.at(-1);
  if (latestDate === undefined || latestRate === undefined) return null;
  const asOf = isoDate(latestDate);
  const value = decimal(latestRate);
  return asOf === null || value === null ? null : { asOf, value };
}

export function parseCbrKeyRate(html: string): MarketRatesResponse["keyRate"] {
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((match) => cells(match[1]!));

  for (const row of rows) {
    const asOf = row[0] === undefined ? null : isoDate(row[0]);
    const value = row[1] === undefined ? null : decimal(row[1]);
    if (asOf !== null && value !== null) return { asOf, value };
  }

  return null;
}

export function parseMonetaryPolicyRates(
  html: string
): MarketRatesResponse["monetaryPolicy"] {
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((match) => cells(match[1]!));
  const row = rows.find((candidate) => candidate[0] !== undefined && isoDate(candidate[0]) !== null);
  if (row?.[0] === undefined) return null;
  const asOf = isoDate(row[0]);
  if (asOf === null) return null;
  const rate = (index: number) => (row[index] === undefined ? null : decimal(row[index]!));

  return {
    asOf,
    depositAuction: rate(2),
    depositStanding: rate(1),
    lendingStanding: rate(8),
    repoAuction: rate(3),
    repoOneMonth: rate(4),
    repoOneYear: rate(5)
  };
}
