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

  const termMonths = contractTermMonths(termDays);
  const years = termMonths / 12;
  const periods = periodsPerYear[interestPaymentFrequency as DepositInterestPaymentFrequency];

  if (!capitalizationAvailable || periods === undefined) return rate;

  const totalPeriods = periods * years;
  const completedPeriods = Math.floor(totalPeriods + Number.EPSILON);
  const partialPeriod = totalPeriods - completedPeriods;
  const periodRate = rate / 100 / periods;
  const capitalizedYield = Math.pow(1 + periodRate, completedPeriods);
  const partialPeriodYield = 1 + periodRate * partialPeriod;
  const termYield = capitalizedYield * partialPeriodYield - 1;

  if (years > 0) {
    return (Math.pow(1 + termYield, 1 / years) - 1) * 100;
  }
  return rate;
}

export function effectiveDepositRateDecimal(input: EffectiveDepositRateInput): string | null {
  const rate = calculateEffectiveDepositRate(input);

  return rate === null ? null : rate.toFixed(4);
}
