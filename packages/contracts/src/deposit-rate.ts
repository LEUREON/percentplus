import type { DepositInterestPaymentFrequency } from "./catalog.js";
import { depositCalculationUnavailable, type DepositTerms } from "./deposit-terms.js";
export * from "./deposit-terms.js";

export interface EffectiveDepositRateInput {
  capitalizationAvailable: boolean;
  interestPaymentFrequency: DepositInterestPaymentFrequency | string;
  nominalRate: number | string;
  termDays?: number;
  capitalizationInterval?: number | null | undefined;
  terms?: DepositTerms | null | undefined;
}

export function calculateEffectiveDepositRate({
  capitalizationAvailable,
  interestPaymentFrequency,
  nominalRate,
  termDays = 365,
  capitalizationInterval,
  terms
}: EffectiveDepositRateInput): number | null {
  const rate = typeof nominalRate === "number" ? nominalRate : Number(nominalRate);

  if (!Number.isFinite(rate) || rate < 0 || rate > 100 || !Number.isFinite(termDays) || termDays <= 0) {
    return null;
  }
  if (depositCalculationUnavailable(terms, capitalizationAvailable)) return null;
  if (terms?.rateModel === "stepped") {
    const lastDay = terms.periods.at(-1)?.toDay ?? 0;
    if (lastDay < termDays && !terms.followingRate) return null;
    return terms.periods.reduce((sum, period) => sum + Math.max(0, Math.min(period.toDay, termDays) - period.fromDay + 1) * period.rate / 365, 0)
      + Math.max(0, termDays - lastDay) * Number(terms.followingRate || 0) / 365;
  }
  // Indicative Actual/365 calculation, not a bank settlement calendar. Capitalize
  // completed periods only; accrue a final partial period without reinvesting it.
  const periods = { monthly: 12, calendar_monthly: 12, quarterly: 4, annually: 1 };
  const frequency = periods[interestPaymentFrequency as keyof typeof periods];
  const interval = capitalizationInterval ?? (frequency ? 365 / frequency : null);
  if (capitalizationInterval != null && (!Number.isFinite(capitalizationInterval) || capitalizationInterval <= 0)) return null;
  if (!capitalizationAvailable || interval === null) return rate * termDays / 365;
  const completed = Math.floor(termDays / interval + 1e-10);
  const remaining = Math.max(0, termDays - completed * interval);
  const factor = Math.pow(1 + rate / 100 * interval / 365, completed);
  return (factor * (1 + rate / 100 * remaining / 365) - 1) * 100;
}

export function effectiveDepositRateDecimal(input: EffectiveDepositRateInput): string | null {
  const rate = calculateEffectiveDepositRate(input);
  return rate === null ? null : rate.toFixed(4);
}
