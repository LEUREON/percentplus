export interface DepositTaxPolicy {
  taxYear: number;
  referenceYear: number;
  taxFreeLimit: number | null;
  isFinal: boolean;
  source: string;
}

// CBR rows are business-day observations. Carry the latest observation forward
// to the first calendar day of each month, including January holidays.
export function parseAnnualTaxFreeLimit(html: string, year: number, asOf: string): number | null {
  const rates = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map((row) => {
      const cells = [...row[1]!.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((cell) =>
        cell[1]!
          .replace(/<[^>]+>/g, "")
          .replace(/&nbsp;|&#160;/g, " ")
          .trim()
      );
      const date = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(cells[0] ?? "");
      const value = Number((cells[1] ?? "").replace(/\s/g, "").replace(",", "."));
      return date && Number.isFinite(value) && value > 0
        ? { date: `${date[3]}-${date[2]}-${date[1]}`, value }
        : null;
    })
    .filter((row) => row !== null)
    .sort((a, b) => a.date.localeCompare(b.date));
  const monthly: number[] = [];
  for (let month = 1; month <= 12; month++) {
    const first = `${year}-${String(month).padStart(2, "0")}-01`;
    if (first > asOf) break;
    const observed = rates.findLast((row) => row.date <= first);
    if (!observed) return null;
    monthly.push(observed.value);
  }
  return monthly.length ? Math.round((1_000_000 * Math.max(...monthly)) / 100) : null;
}

export function taxPaymentYear(
  openingDate: string,
  days: number,
  frequency: string
): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(openingDate) || !Number.isSafeInteger(days) || days <= 0)
    return null;
  const start = new Date(`${openingDate}T00:00:00Z`);
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== openingDate)
    return null;
  const end = new Date(start.getTime() + days * 86_400_000);
  if (frequency === "at_maturity") {
    const longTerm = new Date(start);
    longTerm.setUTCMonth(longTerm.getUTCMonth() + 15);
    // Long-term maturity deposits can carry unused exemptions across years.
    if (end > longTerm) return null;
    return end.getUTCFullYear();
  }
  // Do not present a single annual exemption for multi-year periodic payouts.
  if (!["daily", "monthly", "quarterly", "annually"].includes(frequency)) return null;
  return start.getUTCFullYear() === end.getUTCFullYear() ? end.getUTCFullYear() : null;
}
