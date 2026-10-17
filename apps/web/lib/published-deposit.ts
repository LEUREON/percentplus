import { currentOpeningDate } from "@bank-scanner/contracts/product-editor-periods";
import { normalizeProductEditorValues } from "@bank-scanner/contracts/product-editor";
import type { PublicDepositOfferListItem } from "@bank-scanner/contracts/catalog";
import {
  editorEstimate as editorCalculation,
  headlineRate,
  matchingEditorRows
} from "@bank-scanner/contracts/product-editor-public";
export function publishedCalculation(item: PublicDepositOfferListItem, amount: number) {
  if (!item.offer.editorValues) return null;
  const values = normalizeProductEditorValues(item.offer.editorValues);
  const row = matchingEditorRows(
    values,
    amount,
    item.offer.editorTermDays,
    item.offer.editorChannel
  )
    .filter((r) => !item.offer.editorRateIds || item.offer.editorRateIds.includes(r.id))
    .sort((a, b) => (headlineRate(b) ?? -1) - (headlineRate(a) ?? -1))[0];
  const isDeposit = values.productType === "deposit";
  const days = !isDeposit
    ? 30
    : (item.offer.editorTermDays ??
      (row?.termMode === "exact"
        ? row.termFromDays
        : (row?.calculationDays ?? row?.termFromDays)) ??
      30);
  const result = row ? editorCalculation(values, row, days, currentOpeningDate(), amount) : null;
  return {
    row,
    days: result?.days ?? days,
    result,
    rate: row ? headlineRate(row) : null
  };
}
