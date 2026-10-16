import type { ProductAccrualRules, ProductRateRow } from "@bank-scanner/contracts/product-editor";
import { rowTitle } from "@bank-scanner/contracts/product-editor-public";
import { emptyProductRateRow, productRatePresentation } from "./product-rate-rows";
import { durationMode, inheritsBounds, dimensions } from "./product-rate-variants";
export const defaultAccrualRules: ProductAccrualRules = {
  balance: "daily",
  dayCount: "365",
  openingMonth: "partial",
  start: "opening",
  capitalizationTiming: "anniversary"
};
export function newTableRow(id: string, isDeposit?: boolean): ProductRateRow {
  return {
    ...emptyProductRateRow(id),
    tableVersion: 1,
    ...(isDeposit === undefined ? {} : { rateFixed: isDeposit }),
    variantName: "Базовая",
    boundsMode: "custom",
    calculationDays: null,
    termEnabled: true,
    amountEnabled: true,
    channelEnabled: true
  };
}
export function tableRows(rows: ProductRateRow[], bankName: string): ProductRateRow[] {
  const base = rows.filter((r) => r.rateKind === "base");
  return rows.flatMap((saved) => {
    // Preserve old full descriptions in the editable conditions panel, not the short text field.
    const fullDescription = saved.customRateDescription?.trim();
    const original =
      fullDescription && durationMode(saved) !== "custom"
        ? {
            ...saved,
            customRateDescription: "",
            conditions: saved.conditions?.some((c) => c.description.trim() === fullDescription)
              ? saved.conditions
              : [
                  ...(saved.conditions ?? []),
                  {
                    id: `${saved.id}-legacy-description`,
                    title: rowTitle(saved),
                    description: fullDescription
                  }
                ]
          }
        : saved;
    // Keep entered percentages; use the base rate only for an unfilled following period.
    const row = original.periods?.some(
      (p) => p.unit === "remainder" && !p.rateSource && p.ratePercent === null
    )
      ? {
          ...original,
          periods: original.periods.map((p) =>
            p.unit === "remainder" && !p.rateSource && p.ratePercent === null
              ? { ...p, rateSource: "base" as const }
              : p
          )
        }
      : original;
    if (row.tableVersion === 1) return [row];
    const bounds = row.rateKind !== "base" && inheritsBounds(row) && base.length ? base : [row];
    return bounds.flatMap((bound, b) =>
      [null, ...(row.tiers ?? [])].map((tier, t) => {
        const description = row.descriptions?.[row.rateKind] ?? "";
        const mode = durationMode(row);
        const name =
          row.rateKind === "base"
            ? (row.titles.base ?? "Основная")
            : productRatePresentation(row, bankName).title;
        return {
          ...row,
          ...tier,
          ...(b !== 0 || t !== 0 ? { sectionTitle: undefined } : {}),
          id: b === 0 && t === 0 ? row.id : `${row.id}-b${b}-t${t}`,
          tableVersion: 1 as const,
          variantName: name,
          boundsMode: "custom" as const,
          tiers: [],
          amountFrom: tier ? tier.amountFrom : bound.amountFrom,
          amountTo: tier ? tier.amountTo : bound.amountTo,
          termFromDays: tier ? tier.termFromDays : bound.termFromDays,
          termToDays: tier ? tier.termToDays : bound.termToDays,
          termMode: tier ? ("range" as const) : bound.termMode,
          openingChannel: tier?.openingChannel ?? bound.openingChannel ?? "any",
          amountEnabled: dimensions([bound]).amount,
          channelEnabled: dimensions([bound]).channel,
          termEnabled: true,
          conditions:
            row.conditions ??
            (description ? [{ id: `${row.id}-condition`, title: name, description }] : []),
          durationMode: mode === "intro" ? ("periods" as const) : mode,
          periods:
            row.periods?.map((p, i) =>
              mode === "intro" && i === 0
                ? { ...p, ratePercent: tier ? tier.ratePercent : row.ratePercent }
                : p
            ) ?? []
        };
      })
    );
  });
}
