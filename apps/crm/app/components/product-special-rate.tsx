"use client";
import type { ProductRatePeriod, ProductRateRow } from "@bank-scanner/contracts/product-editor";
import { PercentInput, WholeNumberInput } from "./product-rate-inputs";
import { ProductRatePeriods } from "./product-rate-periods";
import { ProductInlineReturn } from "./product-inline-return";
import { CustomRateBounds } from "./product-rate-bounds";
import { productRatePresentation, rateVariants } from "../lib/product-rate-rows";
import {
  baseRateLabel,
  defaultPeriods,
  durationMode,
  inheritsBounds,
  switchDuration,
  variantSummary
} from "../lib/product-rate-variants";
import { illustrativeOpeningDate, periodDatePreview } from "../lib/product-rate-periods";
import { safeRandomUUID } from "../lib/safe-uuid";
import { CrmSelect } from "./crm-select";
export function RateSiteText({
  row,
  base,
  bankName,
  onChange
}: {
  row: ProductRateRow;
  base: ProductRateRow[];
  bankName: string;
  onChange: (patch: Partial<ProductRateRow>) => void;
}) {
  const presentation = productRatePresentation(row, bankName);
  return (
    <div className="product-rate-details">
      <label>
        <span>Заголовок на сайте</span>
        <input
          value={presentation.title}
          maxLength={180}
          onChange={(e) => onChange({ titles: { ...row.titles, [row.rateKind]: e.target.value } })}
        />
      </label>
      <label>
        <span>Кому доступна ставка и что нужно сделать</span>
        <textarea
          rows={2}
          value={presentation.description}
          maxLength={4000}
          onChange={(e) =>
            onChange({ descriptions: { ...row.descriptions, [row.rateKind]: e.target.value } })
          }
        />
      </label>
      <label>
        <span>Описание действия ставки</span>
        <textarea
          rows={3}
          maxLength={4000}
          value={variantSummary(row, base)}
          onChange={(e) => onChange({ periodDescription: e.target.value })}
        />
      </label>
      {row.periodDescription != null && (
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
export function SpecialRate({
  row,
  base,
  currency,
  isDeposit,
  bankName,
  number,
  onChange,
  onRemove
}: {
  row: ProductRateRow;
  base: ProductRateRow[];
  currency: string;
  isDeposit: boolean;
  bankName: string;
  number: number;
  onChange: (patch: Partial<ProductRateRow>) => void;
  onRemove: () => void;
}) {
  const mode = durationMode(row),
    inherit = inheritsBounds(row);
  const periods = row.periods?.length ? row.periods : defaultPeriods(row);
  const first = periods[0]!,
    tail = periods.at(-1)!;
  const updatePeriod = (id: string, patch: Partial<ProductRatePeriod>) =>
    onChange({ periods: periods.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const example = periodDatePreview(periods, illustrativeOpeningDate);
  return (
    <article className="product-rate-card rate-special" aria-label={`Специальная ставка ${number}`}>
      <header className="product-rate-card-header">
        <h4>Специальная ставка {number}</h4>
        <button type="button" className="product-rate-remove" onClick={onRemove}>
          Удалить вариант
        </button>
      </header>
      <label>
        <span>Кому доступна</span>
        <CrmSelect
          block
          value={row.rateKind}
          aria-label={`Кому доступна — вариант ${number}`}
          onChange={(e) => onChange({ rateKind: e.target.value as ProductRateRow["rateKind"] })}
        >
          {Object.entries(rateVariants)
            .filter(([key]) => key !== "base")
            .map(([key, v]) => (
              <option value={key} key={key}>
                {v.label}
              </option>
            ))}
        </CrmSelect>
      </label>
      <div className="rate-special-main">
        {inherit && mode !== "periods" && mode !== "custom" && (
          <label>
            <span>{mode === "intro" ? "Начальная ставка, % годовых" : "Ставка, % годовых"}</span>
            <PercentInput
              label={`Специальная ставка ${number}, % годовых`}
              value={row.ratePercent}
              onChange={(ratePercent) => onChange({ ratePercent })}
            />
          </label>
        )}
        <label>
          <span>Как долго действует</span>
          <CrmSelect
            block
            aria-label={`Длительность — вариант ${number}`}
            value={mode}
            onChange={(e) =>
              onChange(
                switchDuration(row, e.target.value as NonNullable<ProductRateRow["durationMode"]>)
              )
            }
          >
            <option value="all">Всё время</option>
            <option value="intro" disabled={periods.length > 2}>
              Первые дни или месяцы
            </option>
            <option value="periods">По нескольким периодам</option>
            <option value="custom">Нестандартные условия</option>
          </CrmSelect>
        </label>
      </div>
      <label className="product-rate-capitalization">
        <input
          type="checkbox"
          checked={!inherit}
          onChange={(e) => onChange({ boundsMode: e.target.checked ? "custom" : "inherit" })}
        />
        <span>У этого варианта другие суммы или сроки</span>
      </label>
      {inherit ? (
        <p className="product-rate-card-hint">
          Суммы, сроки и способы открытия — как у базовой ставки.
        </p>
      ) : (
        <CustomRateBounds row={row} currency={currency} onChange={onChange} />
      )}
      {mode === "intro" && (
        <div className="rate-intro">
          <div className="rate-special-main">
            <label>
              <span>Первые</span>
              <WholeNumberInput
                label={`Продолжительность — вариант ${number}`}
                value={first.duration}
                placeholder="Например, 2"
                onChange={(duration) => {
                  if (duration === null || duration <= 36500) updatePeriod(first.id, { duration });
                }}
              />
            </label>
            <label>
              <span>Единица срока</span>
              <CrmSelect
                block
                aria-label={`Единица срока — вариант ${number}`}
                value={first.unit}
                onChange={(e) =>
                  updatePeriod(first.id, { unit: e.target.value as ProductRatePeriod["unit"] })
                }
              >
                <option value="days">Дни</option>
                <option value="months">Месяцы с даты открытия</option>
                <option value="calendar_months">Календарные месяцы</option>
              </CrmSelect>
            </label>
          </div>
          {first.unit === "calendar_months" && (
            <label>
              <span>Как считать месяц открытия</span>
              <CrmSelect
                block
                value={first.countStartMonth ? "include" : "extra"}
                onChange={(e) =>
                  updatePeriod(first.id, { countStartMonth: e.target.value === "include" })
                }
              >
                <option value="include">Считать месяц открытия первым</option>
                <option value="extra">Остаток месяца + полные месяцы</option>
              </CrmSelect>
            </label>
          )}
          <label>
            <span>Что действует потом</span>
            <CrmSelect
              block
              aria-label={`Что действует потом — вариант ${number}`}
              value={tail.rateSource === "base" ? "base" : "fixed"}
              onChange={(e) =>
                e.target.value === "periods"
                  ? onChange({
                      durationMode: "periods",
                      periods: [
                        { ...first, ratePercent: row.ratePercent },
                        {
                          ...first,
                          id: safeRandomUUID(),
                          duration: null,
                          ratePercent: null,
                          rateSource: "fixed"
                        },
                        tail
                      ]
                    })
                  : updatePeriod(tail.id, { rateSource: e.target.value as "base" | "fixed" })
              }
            >
              <option value="base">{baseRateLabel(base)}</option>
              <option value="fixed">Другая указанная ставка</option>
              <option value="periods">Ещё один период</option>
            </CrmSelect>
          </label>
          {tail.rateSource !== "base" && (
            <label>
              <span>Ставка после окончания, % годовых</span>
              <PercentInput
                label={`Ставка после окончания — вариант ${number}`}
                value={tail.ratePercent}
                onChange={(ratePercent) => updatePeriod(tail.id, { ratePercent })}
              />
            </label>
          )}
          <label className="product-rate-capitalization">
            <input
              type="checkbox"
              checked={tail.bankCanChange}
              onChange={(e) => updatePeriod(tail.id, { bankCanChange: e.target.checked })}
            />
            <span>Банк может изменить ставку после начального периода</span>
          </label>
          {example[0]?.through && (
            <p className="rate-example">
              Пример: при открытии 15.09.2026 начальная ставка действует до {example[0].through}{" "}
              включительно.
            </p>
          )}
        </div>
      )}
      {mode === "periods" && (
        <ProductRatePeriods
          row={row}
          number={number}
          onChange={onChange}
          baseLabel={baseRateLabel(base)}
          hideExtras
        />
      )}
      {mode === "custom" && (
        <label>
          <span>Опишите, как действует ставка</span>
          <textarea
            rows={3}
            maxLength={4000}
            value={row.customRateDescription ?? ""}
            onChange={(e) => onChange({ customRateDescription: e.target.value })}
          />
          <span className="product-rate-card-hint">
            Автоматический расчёт для нестандартных условий недоступен.
          </span>
        </label>
      )}
      <ProductInlineReturn
        row={row}
        base={base}
        number={number}
        isDeposit={isDeposit}
        onChange={onChange}
      />
      <p className="rate-summary">{variantSummary(row, base)}</p>
      <details className="rate-disclosure">
        <summary>Изменить текст для сайта</summary>
        <RateSiteText row={row} base={base} bankName={bankName} onChange={onChange} />
      </details>
    </article>
  );
}
