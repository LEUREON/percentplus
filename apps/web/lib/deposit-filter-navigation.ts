import type { FacetSelection } from "./deposit-facets";
export const DEPOSIT_MODAL_PARAMETERS = [
  "modal",
  "deposit",
  "variant",
  "calcAmount",
  "calcTermDays",
  "calcRateBand"
];
export function clearDepositModalParameters(params: URLSearchParams): URLSearchParams {
  DEPOSIT_MODAL_PARAMETERS.forEach((key) => params.delete(key));
  return params;
}
const legacy = [
  "premium",
  "salary",
  "pension",
  "nonResident",
  "replenishment",
  "partialWithdrawal",
  "capitalization",
  "autoRenewal",
  "accrualBalance",
  "interestPaymentFrequency",
  "earlyTerminationRule"
];
export function selectionUrl(current: string, selection: FacetSelection): string {
  const params = clearDepositModalParameters(new URLSearchParams(current));
  for (const key of [
    ...legacy,
    "filter",
    "bank",
    "openingChannel",
    "rateFrom",
    "rateTo",
    "p",
    "cursor"
  ])
    params.delete(key);
  selection.ids.forEach((id) => params.append("filter", id));
  selection.banks.forEach((bank) => params.append("bank", bank));
  if (selection.opening) params.set("openingChannel", selection.opening);
  if (selection.minRate > 0) params.set("rateFrom", String(selection.minRate));
  if (selection.maxRate < 100) params.set("rateTo", String(selection.maxRate));
  return `/deposits?${params}#catalog`;
}
