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
  includeCapitalization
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

  const p = nominalRate / 100;
  const years = termDays / 365;

  if (includeCapitalization) {
    // Assuming monthly compounding for standard capitalization
    const periodsPerYear = 12;
    const termYield = Math.pow(1 + p / periodsPerYear, periodsPerYear * years) - 1;
    return Math.round(amount * termYield);
  }

  // Simple interest
  return Math.round(amount * p * years);
}
