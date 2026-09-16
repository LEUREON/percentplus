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

  if (includeCapitalization && effectiveRate) {
    const years = termDays / 365;
    const apy = effectiveRate / 100;
    const termYield = Math.pow(1 + apy, years) - 1;
    return Math.round(amount * termYield);
  }

  return Math.round((amount * nominalRate * termDays) / 36_500);
}
