import {
  calculateEffectiveDepositRate,
  type DepositTerms
} from "@bank-scanner/contracts/deposit-rate";

export interface NominalIncomeInput {
  amount: number;
  nominalRate: number;
  termDays: number;
  includeCapitalization?: boolean;
  effectiveRate?: number | null;
  interestPaymentFrequency?: string;
  capitalizationInterval?: number | null;
  terms?: DepositTerms | undefined;
}

export function calculateNominalIncome({
  amount,
  nominalRate,
  termDays,
  includeCapitalization,
  interestPaymentFrequency = "monthly",
  capitalizationInterval,
  terms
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

  const yieldPercent = calculateEffectiveDepositRate({
    capitalizationAvailable: includeCapitalization ?? false,
    interestPaymentFrequency,
    capitalizationInterval,
    nominalRate,
    termDays,
    terms
  });
  return yieldPercent === null ? 0 : Math.round((amount * yieldPercent) / 100);
}

/** Eligibility conditions do not make a fixed rate uncertain. Only an assumed rate or calendar does. */
export function nominalIncomeIsApproximate({
  productType,
  includeCapitalization,
  capitalizationInterval,
  interestPaymentFrequency = "monthly",
  terms
}: Pick<
  NominalIncomeInput,
  "includeCapitalization" | "capitalizationInterval" | "interestPaymentFrequency" | "terms"
> & { productType: string }): boolean {
  return (
    productType === "savings_account" ||
    terms?.rateModel === "indexed" ||
    Boolean(
      includeCapitalization &&
      capitalizationInterval == null &&
      ["monthly", "calendar_monthly", "quarterly", "annually"].includes(interestPaymentFrequency)
    )
  );
}
