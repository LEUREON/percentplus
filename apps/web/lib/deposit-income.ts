export interface NominalIncomeInput {
  amount: number;
  nominalRate: number;
  termDays: number;
}

export function calculateNominalIncome({
  amount,
  nominalRate,
  termDays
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

  return Math.round((amount * nominalRate * termDays) / 36_500);
}
