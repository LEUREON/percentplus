import type { ProductRateRow } from "@bank-scanner/contracts/product-editor";
import { productRateCalculationDays } from "./product-rate-rows";
import { dimensions, durationMode, inheritsBounds } from "./product-rate-variants";

// A yield belongs to the displayed rate, not to a separately selected simulation band.
export function inlineReturn(row: ProductRateRow, base: ProductRateRow[], isDeposit: boolean) {
  const termRows = row.rateKind !== "base" && inheritsBounds(row) ? base : [row];
  const terms = termRows.map((r) =>
    dimensions([r]).term ? productRateCalculationDays(r, true) : null
  );
  const days =
    isDeposit && terms.length && terms[0] != null && terms.every((n) => n === terms[0])
      ? terms[0]
      : null;
  let resolved: ProductRateRow = { ...row, calculationDays: days ?? row.calculationDays };
  const mode = durationMode(row);
  let reason = "";
  const rates = [row.ratePercent, ...(row.tiers ?? []).map((t) => t.ratePercent)];
  if (!inheritsBounds(row) && rates.some((rate) => rate !== row.ratePercent))
    reason = "Доходность зависит от диапазона. Можно указать её вручную.";
  if (mode === "custom") reason = "Для этих условий укажите доходность вручную.";
  if (mode === "intro" || mode === "periods") {
    const candidates = base.filter((r) => {
      const d = resolved.calculationDays;
      return (
        !dimensions([r]).term ||
        d === null ||
        ((r.termFromDays === null || d >= r.termFromDays) &&
          ((r.termMode === "exact" ? r.termFromDays : r.termToDays) === null ||
            d <= (r.termMode === "exact" ? r.termFromDays : r.termToDays)!))
      );
    });
    const linked = row.periods?.some((p) => p.rateSource === "base");
    const sameBase =
      candidates.length > 0 &&
      candidates.every(
        (r) =>
          durationMode(r) === "all" &&
          r.ratePercent !== null &&
          r.ratePercent === candidates[0]!.ratePercent
      );
    if (linked && !sameBase)
      reason = "Для выбранного срока нет единой базовой ставки. Укажите доходность вручную.";
    resolved = {
      ...resolved,
      rateMode: "periods",
      periods: (row.periods ?? []).map((p, i) => ({
        ...p,
        rateSource: "fixed",
        ratePercent:
          p.rateSource === "base"
            ? sameBase
              ? candidates[0]!.ratePercent
              : null
            : mode === "intro" && i === 0
              ? row.ratePercent
              : p.ratePercent
      }))
    };
  } else resolved.rateMode = "single";
  if (reason) resolved = { ...resolved, ratePercent: null, periods: [] };
  return { row: resolved, fixedDays: days, reason };
}
