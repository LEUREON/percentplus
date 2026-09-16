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
    return Math.round((amount * effectiveRate * termDays) / 36_500);
  }

  return Math.round((amount * nominalRate * termDays) / 36_500);
}
