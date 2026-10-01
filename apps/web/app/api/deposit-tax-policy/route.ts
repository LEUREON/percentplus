import { NextResponse } from "next/server";
import { parseAnnualTaxFreeLimit, type DepositTaxPolicy } from "../../../lib/deposit-tax-policy";

export async function GET(request: Request) {
  const now = new Date();
  const taxYear = Number(new URL(request.url).searchParams.get("year"));
  if (!Number.isSafeInteger(taxYear) || taxYear < 2025 || taxYear > now.getUTCFullYear() + 100) {
    return NextResponse.json({ error: "Unsupported tax year" }, { status: 400 });
  }
  const referenceYear = Math.min(taxYear, now.getUTCFullYear());
  const asOf = now.toISOString().slice(0, 10);
  const source = new URL("https://www.cbr.ru/hd_base/KeyRate/");
  source.searchParams.set("UniDbQuery.Posted", "True");
  source.searchParams.set("UniDbQuery.From", `01.12.${referenceYear - 1}`);
  source.searchParams.set(
    "UniDbQuery.To",
    referenceYear < now.getUTCFullYear()
      ? `31.12.${referenceYear}`
      : `${asOf.slice(8, 10)}.${asOf.slice(5, 7)}.${referenceYear}`
  );
  const policy: DepositTaxPolicy = {
    taxYear,
    referenceYear,
    taxFreeLimit: null,
    isFinal: taxYear < now.getUTCFullYear(),
    source: source.href
  };
  try {
    const response = await fetch(source, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(5000)
    });
    if (response.ok)
      policy.taxFreeLimit = parseAnnualTaxFreeLimit(await response.text(), referenceYear, asOf);
  } catch {
    // Missing source data must never turn into a zero-tax promise.
  }
  return NextResponse.json(policy, {
    headers: { "cache-control": "public, s-maxage=3600, stale-while-revalidate=3600" }
  });
}
