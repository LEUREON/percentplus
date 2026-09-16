export interface NominalIncomeInput {
  amount: number;
  nominalRate: number;
  termDays: number;
  includeCapitalization?: boolean;
  effectiveRate?: number | null;
}

export function calculateNominalIncome({
  amount,
  nominalRate,
  termDays,
  includeCapitalization,
  effectiveRate
}: NominalIncomeInput): number {
  if (
    !Number.isFinite(amount) ||
    !Number.isFinite(nominalRate) ||
    !Number.isFinite(termDays) ||
    amount <= 0 ||
    nominalRate < 0 ||
    termDays <= 0
  ) {
    return 0;
  }

  if (includeCapitalization) {
    // Exact compound interest over the term using nominal rate (assuming monthly for simplicity)
    const years = termDays / 365;
    // We approximate capitalization by compounding monthly
    const periods = 12;
    const termYield = Math.pow(1 + nominalRate / 100 / periods, periods * years) - 1;
    return Math.round(amount * termYield);
  }

  return Math.round((amount * nominalRate * termDays) / 36_500);
}
