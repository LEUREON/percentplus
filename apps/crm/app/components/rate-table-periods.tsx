"use client";
import type { ProductRatePeriod, ProductRateRow } from "@bank-scanner/contracts/product-editor";
import { PercentInput, WholeNumberInput } from "./product-rate-inputs";
export function RateTablePeriods({
  row,
  rows,
  number,
  isDeposit,
  onChange
}: {
  row: ProductRateRow;
  rows: ProductRateRow[];
  number: number;
  isDeposit: boolean;
  onChange: (patch: Partial<ProductRateRow>) => void;
}) {
  const periods = row.periods ?? [];
  const update = (id: string, patch: Partial<ProductRatePeriod>) =>
    onChange({ periods: periods.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  return (
    <div className="rate-period-table">
      {periods.map((p, i) => (
        <div className="rate-period-line" key={p.id}>
          <span className="rate-period-index">{i + 1}</span>
          {p.unit === "remainder" ? (
            <strong>Далее</strong>
          ) : (
            <div className="rate-period-duration">
              <WholeNumberInput
                label={`Длительность периода ${i + 1} — строка ${number}`}
                value={p.duration}
                placeholder="Количество"
                onChange={(duration) => {
                  if (duration === null || duration <= 36500) update(p.id, { duration });
                }}
              />
              <select
                aria-label={`Единица периода ${i + 1} — строка ${number}`}
                value={p.unit}
                onChange={(e) =>
                  update(p.id, { unit: e.target.value as ProductRatePeriod["unit"] })
                }
              >
                <option value="days">Дней</option>
                <option value="months">Месяцев с начала периода</option>
                <option value="calendar_months">Календарных месяцев</option>
              </select>
              {p.unit === "calendar_months" && (
                <select
                  aria-label={`Месяц начала периода ${i + 1} — строка ${number}`}
                  value={p.countStartMonth ? "include" : "extra"}
                  onChange={(e) => update(p.id, { countStartMonth: e.target.value === "include" })}
                >
                  <option value="include">Месяц начала — первый</option>
                  <option value="extra">Остаток месяца + полные месяцы</option>
                </select>
              )}
            </div>
          )}
          <select
            aria-label={`Источник ставки периода ${i + 1} — строка ${number}`}
            value={
              p.rateSource === "row" ? `row:${p.sourceRowId ?? ""}` : (p.rateSource ?? "fixed")
            }
            onChange={(e) =>
              update(
                p.id,
                e.target.value.startsWith("row:")
                  ? { rateSource: "row", sourceRowId: e.target.value.slice(4) }
                  : { rateSource: e.target.value as "base" | "fixed" }
              )
            }
          >
            <option value="base">Базовая ставка</option>
            <option value="fixed">Указать процент</option>
            {p.rateSource === "row" && !rows.some((r) => r.id === p.sourceRowId) && (
              <option value={`row:${p.sourceRowId ?? ""}`}>Строка удалена — выберите другую</option>
            )}
            {rows
              .filter((r) => r.id !== row.id)
              .map((r) => (
                <option key={r.id} value={`row:${r.id}`}>
                  {r.variantName || "Без названия"} · строка{" "}
                  {rows.findIndex((x) => x.id === r.id) + 1}
                  {r.ratePercent !== null ? ` · ${r.ratePercent}%` : ""}
                </option>
              ))}
          </select>
          <div className="rate-period-value">
            {!p.rateSource || p.rateSource === "fixed" ? (
              <PercentInput
                label={`Процент периода ${i + 1} — строка ${number}`}
                value={p.ratePercent}
                onChange={(ratePercent) => update(p.id, { ratePercent })}
              />
            ) : (
              <span className="rate-cell-note">
                {p.rateSource === "base" ? "Из базовой строки" : "Из выбранной строки"}
              </span>
            )}
            <select
              aria-label={`Фиксация периода ${i + 1} — строка ${number}`}
              value={p.bankCanChange ? "variable" : "fixed"}
              onChange={(e) => update(p.id, { bankCanChange: e.target.value === "variable" })}
            >
              <option value="fixed">Фиксированная</option>
              <option value="variable">Может меняться</option>
            </select>
          </div>
          {p.unit !== "remainder" && (
            <button
              type="button"
              aria-label={`Удалить период ${i + 1} — строка ${number}`}
              onClick={() => onChange({ periods: periods.filter((x) => x.id !== p.id) })}
            >
              ×
            </button>
          )}
        </div>
      ))}
      <button
        type="button"
        className="rate-text-button"
        disabled={periods.length >= 30}
        onClick={() => {
          const next = [...periods];
          next.splice(Math.max(0, next.length - 1), 0, {
            id: crypto.randomUUID(),
            unit: "months",
            duration: null,
            ratePercent: null,
            countStartMonth: true,
            bankCanChange: !isDeposit
          });
          onChange({ periods: next });
        }}
      >
        + Добавить период
      </button>
    </div>
  );
}
