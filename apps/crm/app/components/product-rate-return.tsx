"use client";

import { parseOpeningDate } from "../lib/product-rate-periods";
import { useId } from "react";
import {
  parseReturnPercent,
  parseWholeAmount,
  productRateActualReturn,
  productRateCalculationDays,
  type ProductRateRow
} from "../lib/product-rate-rows";
import { CrmSelect } from "./crm-select";

export function ProductRateReturn({
  row,
  number,
  isDeposit,
  compact = false,
  hideTerm = false,
  needsDate = false,
  onChange
}: {
  row: ProductRateRow;
  number: number | string;
  isDeposit: boolean;
  compact?: boolean;
  hideTerm?: boolean;
  needsDate?: boolean;
  onChange: (patch: Partial<ProductRateRow>) => void;
}) {
  const hintId = useId();
  const days = productRateCalculationDays(row, isDeposit);
  const result = productRateActualReturn(row, isDeposit);
  const value =
    row.manualReturn?.input ??
    (result === null ? "" : String(Number(result.toFixed(4))).replace(".", ","));
  const manual = row.manualReturn != null;
  const periodMode = row.rateMode === "periods";
  const needsOpeningDate =
    periodMode &&
    row.periods?.some((p) => p.unit === "months" || p.unit === "calendar_months") &&
    !parseOpeningDate(row.openingDate ?? "");
  return (
    <div className="product-rate-return">
      <div className="product-rate-return-value">
        <label>
          <span>Доходность за срок, %</span>
          <input
            type="text"
            inputMode="decimal"
            aria-label={`Доходность за срок, % — ставка ${number}`}
            aria-describedby={days !== null && days > 0 ? hintId : undefined}
            value={value}
            placeholder={needsOpeningDate ? "Укажите дату открытия" : "Укажите ставку и срок"}
            maxLength={16}
            onChange={(event) => {
              const parsed = parseReturnPercent(event.target.value);
              if (parsed !== undefined)
                onChange({ manualReturn: { value: parsed, input: event.target.value } });
            }}
          />
        </label>
        {!compact && periodMode && !manual && needsOpeningDate && (
          <p>Для авторасчёта по месяцам укажите дату открытия.</p>
        )}
        {!compact && periodMode && !manual && days !== null && days > 36500 && (
          <p>Авторасчёт доступен для срока до 36 500 дней.</p>
        )}
        {!compact && periodMode && !manual && result !== null && (
          <p title="Модель расчёта: 365 дней в году; капитализация — ежедневно либо через 1/12, 1/4 или 1 год. Пополнения и снятия не учитываются.">
            Ориентировочно, при неизменной сумме и указанных ставках.
          </p>
        )}
        {!compact && periodMode && row.periods?.some((p) => p.bankCanChange) && (
          <p>Банк может изменить ставку — будущий доход не гарантирован.</p>
        )}
        {manual && (
          <div className="product-rate-return-status">
            <span>Изменено вручную</span>
            <button
              type="button"
              aria-label={`Вернуть авторасчёт — ставка ${number}`}
              onClick={() => onChange({ manualReturn: null })}
            >
              Вернуть авторасчёт
            </button>
          </div>
        )}
        {days !== null && days > 0 && (
          <p id={hintId}>
            {isDeposit && row.termMode === "range"
              ? `За максимальный срок: ${days} дн.`
              : `За ${days} дн.`}
          </p>
        )}
      </div>
      <div className="product-rate-return-options">
        <label className="product-rate-capitalization">
          <input
            type="checkbox"
            aria-label={`Учитывать капитализацию — ставка ${number}`}
            checked={row.includeCapitalization ?? false}
            onChange={(event) => onChange({ includeCapitalization: event.target.checked })}
          />
          <span>Учитывать капитализацию</span>
        </label>
        {(row.includeCapitalization || (!isDeposit && !hideTerm) || needsDate) && (
          <div className="product-rate-return-settings">
            {needsDate && (
              <label>
                <span>Дата открытия</span>
                <input
                  type="date"
                  aria-label={`Дата открытия — ставка ${number}`}
                  value={row.openingDate ?? ""}
                  onChange={(e) => onChange({ openingDate: e.target.value })}
                  onBlur={(e) => {
                    if (e.target.value !== (row.openingDate ?? ""))
                      onChange({ openingDate: e.target.value });
                  }}
                />
              </label>
            )}
            {row.includeCapitalization && (
              <label>
                <span>Как часто добавляют проценты</span>
                <CrmSelect
                  block
                  aria-label={`Периодичность капитализации — ставка ${number}`}
                  value={row.capitalizationFrequency ?? "monthly"}
                  onChange={(event) =>
                    onChange({
                      capitalizationFrequency: event.target
                        .value as ProductRateRow["capitalizationFrequency"]
                    })
                  }
                >
                  <option value="monthly">Ежемесячно</option>
                  <option value="quarterly">Ежеквартально</option>
                  <option value="annually">Ежегодно</option>
                  <option value="daily">Ежедневно</option>
                </CrmSelect>
              </label>
            )}
            {!isDeposit && !hideTerm && (
              <label>
                <span>Срок расчёта, дней</span>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label={`Срок расчёта, дней — ставка ${number}`}
                  value={row.calculationDays ?? ""}
                  maxLength={5}
                  placeholder="365"
                  onChange={(event) => {
                    const parsed = parseWholeAmount(event.target.value);
                    if (parsed !== undefined) onChange({ calculationDays: parsed });
                  }}
                />
              </label>
            )}
          </div>
        )}
        {!compact && row.includeCapitalization && (
          <p>Проценты добавляются к сумме и тоже приносят доход.</p>
        )}
        {!compact && manual && (
          <p>Ручное значение не пересчитывается при изменении ставки или срока.</p>
        )}
      </div>
    </div>
  );
}
