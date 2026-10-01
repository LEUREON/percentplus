"use client";
import type { ProductRateRow } from "@bank-scanner/contracts/product-editor";
import { inlineReturn } from "../lib/product-inline-return";
import { ProductRateReturn } from "./product-rate-return";

export function ProductInlineReturn({
  row,
  base,
  number,
  isDeposit,
  onChange
}: {
  row: ProductRateRow;
  base: ProductRateRow[];
  number: number | string;
  isDeposit: boolean;
  onChange: (patch: Partial<ProductRateRow>) => void;
}) {
  const result = inlineReturn(row, base, isDeposit);
  const needsDate =
    result.row.rateMode === "periods" &&
    result.row.periods?.some((p) => p.unit === "months" || p.unit === "calendar_months");
  return (
    <div className="rate-inline-return">
      <ProductRateReturn
        row={result.row}
        number={number}
        isDeposit={false}
        onChange={onChange}
        compact
        hideTerm={result.fixedDays !== null}
        needsDate={Boolean(needsDate)}
      />
      {result.reason && !row.manualReturn && (
        <p className="product-rate-card-hint">{result.reason}</p>
      )}
    </div>
  );
}
