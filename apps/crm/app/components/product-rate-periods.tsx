"use client";

import { useId } from "react";
import type { ProductRatePeriod, ProductRateRow } from "@bank-scanner/contracts/product-editor";
import { WholeNumberInput, PercentInput } from "./product-rate-inputs";
import {
  illustrativeOpeningDate,
  parseOpeningDate,
  periodDatePreview,
  periodDescription
} from "../lib/product-rate-periods";
import { safeRandomUUID } from "../lib/safe-uuid";
import { CrmSelect } from "./crm-select";
import "./product-rate-periods.css";

type Props = {
  row: ProductRateRow;
  number: number;
  onChange: (patch: Partial<ProductRateRow>) => void;
  baseLabel?: string;
  hideExtras?: boolean;
};
const newPeriod = (unit: ProductRatePeriod["unit"]): ProductRatePeriod => ({
  id: safeRandomUUID(),
  unit,
  duration: null,
  ratePercent: null,
  countStartMonth: true,
  bankCanChange: false
});

export function ProductRateMode({ row, number, onChange }: Props) {
  const group = useId();
  return (
    <div className="product-period-mode" role="group" aria-label={`Как действует ставка ${number}`}>
      <span className="product-rate-field-label">Как действует ставка</span>
      <div className="deposit-product-type-options">
        <label>
          <input
            type="radio"
            name={group}
            checked={row.rateMode !== "periods"}
            onChange={() => onChange({ rateMode: "single" })}
          />
          <span>Одна ставка на весь срок</span>
        </label>
        <label>
          <input
            type="radio"
            name={group}
            checked={row.rateMode === "periods"}
            onChange={() =>
              onChange({
                rateMode: "periods",
                periods: row.periods?.length
                  ? row.periods
                  : [
                      { ...newPeriod("months"), ratePercent: row.ratePercent },
                      newPeriod("remainder")
                    ]
              })
            }
          />
          <span>Меняется по периодам</span>
        </label>
      </div>
    </div>
  );
}

export function ProductRatePeriods({
  row,
  number,
  onChange,
  baseLabel,
  hideExtras = false
}: Props) {
  const periods = row.periods ?? [];
  const update = (id: string, patch: Partial<ProductRatePeriod>) =>
    onChange({ periods: periods.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const needsDate = periods.some((p) => p.unit === "months" || p.unit === "calendar_months");
  const actualDate = parseOpeningDate(row.openingDate ?? "");
  const preview = periodDatePreview(
    periods,
    actualDate ? row.openingDate! : illustrativeOpeningDate
  );
  const text = row.periodDescription ?? periodDescription(periods);
  return (
    <div className="product-periods">
      {periods.map((period, index) => (
        <section
          key={period.id}
          className="product-period"
          aria-label={`Период ${index + 1} — ставка ${number}`}
        >
          <header>
            <h5>Период {index + 1}</h5>
            {period.unit !== "remainder" && (
              <button
                type="button"
                className="product-rate-remove"
                onClick={() => onChange({ periods: periods.filter((p) => p.id !== period.id) })}
                aria-label={`Удалить период ${index + 1} — ставка ${number}`}
              >
                Удалить
              </button>
            )}
          </header>
          <div className="product-period-fields">
            {period.unit === "remainder" ? (
              <p className="product-period-remainder">Всё оставшееся время</p>
            ) : (
              <>
                <label>
                  <span>Продолжительность</span>
                  <WholeNumberInput
                    label={`Продолжительность периода ${index + 1} — ставка ${number}`}
                    value={period.duration}
                    placeholder="Например, 2"
                    onChange={(duration) => {
                      if (duration === null || duration <= 36500) update(period.id, { duration });
                    }}
                  />
                </label>
                <label>
                  <span>Единица срока</span>
                  <CrmSelect
                    block
                    aria-label={`Единица срока периода ${index + 1} — ставка ${number}`}
                    value={period.unit}
                    onChange={(event) =>
                      update(period.id, { unit: event.target.value as ProductRatePeriod["unit"] })
                    }
                  >
                    <option value="days">Дни</option>
                    <option value="months">
                      {index === 0 ? "Месяцы с даты открытия" : "Месяцы с начала периода"}
                    </option>
                    <option value="calendar_months">Календарные месяцы</option>
                  </CrmSelect>
                </label>
              </>
            )}
            {period.unit === "remainder" && baseLabel && (
              <label>
                <span>Что действует потом</span>
                <CrmSelect
                  block
                  aria-label="Ставка после периодов"
                  value={period.rateSource ?? "fixed"}
                  onChange={(event) =>
                    update(period.id, { rateSource: event.target.value as "fixed" | "base" })
                  }
                >
                  <option value="base">{baseLabel}</option>
                  <option value="fixed">Другая указанная ставка</option>
                </CrmSelect>
              </label>
            )}
            {period.rateSource !== "base" && (
              <label>
                <span>
                  {period.bankCanChange ? "Текущая ставка, % годовых" : "Ставка, % годовых"}
                </span>
                <PercentInput
                  label={`Ставка периода ${index + 1}, % годовых — ставка ${number}`}
                  value={period.ratePercent}
                  onChange={(ratePercent) => update(period.id, { ratePercent })}
                />
              </label>
            )}
          </div>
          {period.unit === "calendar_months" && (
            <label className="product-period-calendar">
              <span>
                {index === 0 ? "Как считать месяц открытия" : "Как считать месяц начала периода"}
              </span>
              <CrmSelect
                block
                value={period.countStartMonth ? "include" : "extra"}
                onChange={(event) =>
                  update(period.id, { countStartMonth: event.target.value === "include" })
                }
              >
                <option value="include">
                  {index === 0
                    ? "Месяц открытия считается первым"
                    : "Месяц начала считается первым"}
                </option>
                <option value="extra">Остаток месяца + полные месяцы</option>
              </CrmSelect>
            </label>
          )}
          <label className="product-rate-capitalization">
            <input
              type="checkbox"
              checked={period.bankCanChange}
              onChange={(event) => update(period.id, { bankCanChange: event.target.checked })}
            />
            <span>Банк может изменить эту ставку</span>
          </label>
        </section>
      ))}
      <button
        type="button"
        className="product-rate-add"
        disabled={periods.length >= 30}
        onClick={() => {
          const next = [...periods];
          next.splice(Math.max(0, next.length - 1), 0, newPeriod("months"));
          onChange({ periods: next });
        }}
      >
        + Добавить период
      </button>
      {needsDate && !hideExtras && (
        <div className="product-period-dates">
          <label>
            <span>Дата открытия для расчёта</span>
            <input
              type="date"
              aria-label={`Дата открытия для расчёта — ставка ${number}`}
              value={row.openingDate ?? ""}
              onBlur={(event) => {
                if (event.target.value !== (row.openingDate ?? ""))
                  onChange({ openingDate: event.target.value });
              }}
              onChange={(event) => onChange({ openingDate: event.target.value })}
            />
          </label>
          <div className="product-period-example">
            <strong>{actualDate ? "Границы периодов" : "Пример при открытии 15.09.2026"}</strong>
            {preview.map((p, index) => (
              <p key={p.id}>
                Период {index + 1}:{" "}
                {p.through ? `${p.from}–${p.through} включительно` : `с ${p.from} и далее`}
              </p>
            ))}
            {!preview.length && <p>Укажите продолжительность периода, чтобы увидеть даты.</p>}
          </div>
        </div>
      )}
      {!hideExtras && (
        <label className="product-period-description">
          <span>Описание периодов на сайте</span>
          <textarea
            rows={3}
            maxLength={4000}
            value={text}
            onChange={(event) => onChange({ periodDescription: event.target.value })}
          />
        </label>
      )}
      {!hideExtras && row.periodDescription != null && (
        <div className="product-rate-return-status">
          <span>Изменено вручную</span>
          <button type="button" onClick={() => onChange({ periodDescription: null })}>
            Вернуть автоматическое описание
          </button>
        </div>
      )}
    </div>
  );
}
