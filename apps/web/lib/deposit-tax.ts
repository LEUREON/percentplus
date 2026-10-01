export const DEPOSIT_TAX_FREE_LIMIT_2025 = 210_000;
export const DEPOSIT_TAX_HIGH_RATE_THRESHOLD = 2_400_000;

export type DepositTaxEstimate = {
  isAvailable: boolean;
  isExempt: boolean;
  reason: "below_limit" | "currency_conversion_required" | "low_ruble_rate" | "taxable";
  tax: number;
  taxableInterest: number;
};

export function calculateDepositTaxEstimate({
  currencyCode,
  interestIncome,
  nominalRate,
  taxFreeLimit
}: {
  currencyCode: string;
  interestIncome: number;
  nominalRate: number;
  taxFreeLimit: number;
}): DepositTaxEstimate {
  if (
    !Number.isFinite(interestIncome) ||
    !Number.isFinite(nominalRate) ||
    interestIncome <= 0 ||
    nominalRate < 0
  ) {
    return { isAvailable: true, isExempt: true, reason: "below_limit", tax: 0, taxableInterest: 0 };
  }

  if (currencyCode !== "RUB") {
    return {
      isAvailable: false,
      isExempt: false,
      reason: "currency_conversion_required",
      tax: 0,
      taxableInterest: 0
    };
  }

  if (currencyCode === "RUB" && nominalRate <= 1) {
    return {
      isAvailable: true,
      isExempt: true,
      reason: "low_ruble_rate",
      tax: 0,
      taxableInterest: 0
    };
  }

  if (!Number.isFinite(taxFreeLimit) || taxFreeLimit < 0) {
    throw new Error("A valid annual tax-free limit is required.");
  }
  const taxableInterest = Math.max(0, interestIncome - taxFreeLimit);
  if (taxableInterest === 0) {
    return { isAvailable: true, isExempt: true, reason: "below_limit", tax: 0, taxableInterest: 0 };
  }

  const interestAtBasicRate = Math.min(taxableInterest, DEPOSIT_TAX_HIGH_RATE_THRESHOLD);
  const interestAtHighRate = Math.max(0, taxableInterest - DEPOSIT_TAX_HIGH_RATE_THRESHOLD);

  return {
    isAvailable: true,
    isExempt: false,
    reason: "taxable",
    tax: Math.round(interestAtBasicRate * 0.13 + interestAtHighRate * 0.15),
    taxableInterest
  };
}
