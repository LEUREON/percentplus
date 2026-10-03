"use client";
import type { ProductRateRow } from "@bank-scanner/contracts/product-editor";
import { ProductRateReturn } from "./product-rate-return";
import { WholeNumberInput } from "./product-rate-inputs";
import { productRateActualReturn } from "../lib/product-rate-rows";
import { resolveVariant } from "../lib/product-rate-variants";
import { CrmSelect } from "./crm-select";
export function ProductRateCheck({
  row,
  base,
  currency,
  number,
  onChange
}: {
  row: ProductRateRow;
  base: ProductRateRow[];
  currency: string;
  number: number;
  onChange: (patch: Partial<ProductRateRow>) => void;
}) {
  const resolved = resolveVariant(row, base);
  const percent = productRateActualReturn(resolved.row, false);
  return (
    <details className="rate-disclosure">
      <summary>Проверить расчёт</summary>
      <div className="rate-check-body">
        <div className="rate-tier-fields">
          <label>
            <span>Сумма, {currency}</span>
            <WholeNumberInput
              label={`Сумма для расчёта — вариант ${number}`}
              value={row.checkAmount ?? null}
              placeholder="Например, 100000"
              onChange={(checkAmount) => onChange({ checkAmount })}
            />
          </label>
          <label>
            <span>Дата открытия</span>
            <input
              type="date"
              aria-label={`Дата открытия — вариант ${number}`}
              value={row.openingDate ?? ""}
              onChange={(e) => onChange({ openingDate: e.target.value })}
              onBlur={(e) => {
                if (e.target.value !== (row.openingDate ?? ""))
                  onChange({ openingDate: e.target.value });
              }}
            />
          </label>
          <label>
            <span>Способ открытия</span>
            <CrmSelect
              block
              value={row.checkChannel ?? "any"}
              aria-label={`Способ открытия для расчёта — вариант ${number}`}
              onChange={(e) =>
                onChange({
                  checkChannel: e.target.value as NonNullable<ProductRateRow["checkChannel"]>
                })
              }
            >
              <option value="any">Не выбран</option>
              <option value="online">Онлайн</option>
              <option value="branch">В отделении</option>
            </CrmSelect>
          </label>
        </div>
        {resolved.error && (
          <p className="rate-check-warning" role="status">
            {resolved.error}
          </p>
        )}
        <ProductRateReturn
          row={resolved.row}
          number={number}
          isDeposit={false}
          onChange={onChange}
        />
        {percent !== null && row.checkAmount != null && (
          <strong>
            Доход за срок:{" "}
            {((row.checkAmount * percent) / 100).toLocaleString("ru-RU", {
              maximumFractionDigits: 2
            })}{" "}
            {currency} до налога
          </strong>
        )}
        <p className="product-rate-card-hint">
          Оценка по текущим условиям при неизменной сумме. Дата открытия задаёт границы периодов;
          прошлые ставки смотрите в истории изменений.
        </p>
      </div>
    </details>
  );
}
