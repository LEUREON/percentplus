import sys

content = """import type { DepositInterestPaymentFrequency } from "./catalog.js";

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
  
  if (!termDays || termDays <= 0) return rate;
  const years = termDays / 365;

  const p = rate / 100;
  let termYield = 0;

  if (!capitalizationAvailable) {
    // Simple interest over the exact term
    termYield = p * years;
  } else {
    // Compound interest
    let periodsPerYear = 12; // Default to monthly compounding
    if (interestPaymentFrequency === 'quarterly') periodsPerYear = 4;
    else if (interestPaymentFrequency === 'annually') periodsPerYear = 1;
    
    // Calculate the exact compound yield over the term
    termYield = Math.pow(1 + p / periodsPerYear, periodsPerYear * years) - 1;
  }

  // Annualize the term yield to get the standard Effective Rate (ЕСВ/ПСК)
  const esv = (Math.pow(1 + termYield, 1 / years) - 1) * 100;
  return esv;
}

export function effectiveDepositRateDecimal(input: EffectiveDepositRateInput): string | null {
  const rate = calculateEffectiveDepositRate(input);

  return rate === null ? null : rate.toFixed(4);
}
"""

with open('/Users/vyacheslav/Documents/bank scaner crm/packages/contracts/src/deposit-rate.ts', 'w') as f:
    f.write(content)
