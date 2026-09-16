import type { DepositInterestPaymentFrequency } from "./catalog.js";

export interface EffectiveDepositRateInput {
  capitalizationAvailable: boolean;
  interestPaymentFrequency: DepositInterestPaymentFrequency | string;
  nominalRate: number | string;
  termDays?: number;
}

const periodsPerYear: Partial<Record<DepositInterestPaymentFrequency, number>> = {
  annually: 1,
  monthly: 12,
  quarterly: 4
};

const AVERAGE_DAYS_PER_MONTH = 30.4;

function contractTermMonths(termDays: number | undefined): number {
  if (termDays === undefined || !Number.isFinite(termDays) || termDays <= 0) return 12;
  return Math.max(1, Math.round(termDays / AVERAGE_DAYS_PER_MONTH));
}

export function calculateEffectiveDepositRate({
  capitalizationAvailable,
  interestPaymentFrequency,
  nominalRate,
  termDays
}: EffectiveDepositRateInput): number | null {
  const rate = typeof nominalRate === "number" ? nominalRate : Number(nominalRate);

  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    return null;
  }

  if (!capitalizationAvailable) return rate;

  let periods = 1;
  if (interestPaymentFrequency === 'monthly' || interestPaymentFrequency === 'at_maturity') periods = 12;
  else if (interestPaymentFrequency === 'quarterly') periods = 4;
  else if (interestPaymentFrequency === 'annually') periods = 1;
  else return rate;

  return (Math.pow(1 + rate / 100 / periods, periods) - 1) * 100;
}

export function effectiveDepositRateDecimal(input: EffectiveDepositRateInput): string | null {
  const rate = calculateEffectiveDepositRate(input);

  return rate === null ? null : rate.toFixed(4);
}
