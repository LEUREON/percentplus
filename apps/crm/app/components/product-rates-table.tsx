"use client";
import type {
  ProductAccrualRules,
  ProductRateKind,
  ProductRateRow
} from "@bank-scanner/contracts/product-editor";
import { productRateKind, productRateKindLabels } from "@bank-scanner/contracts/product-editor";
import { useId, useState } from "react";
import { CbrOffsetInput, PercentInput, WholeNumberInput } from "./product-rate-inputs";
import { useCbrRate } from "../lib/use-cbr-rate";
import { RateTablePeriods } from "./rate-table-periods";
import { parseReturnPercent } from "../lib/product-rate-rows";
import { defaultAccrualRules, newTableRow, tableRows } from "../lib/rate-table-model";
import {
  currentOpeningDate,
  calculationDayLabel,
  introductoryHorizon
} from "@bank-scanner/contracts/product-editor-periods";
import { tableYield } from "../lib/rate-table-calculation";
import { defaultPeriods, durationMode } from "../lib/product-rate-variants";
import { safeRandomUUID } from "../lib/safe-uuid";
import "./rate-editor-table.css";
export function ProductRatesTable({
  currencyCode,
  isDeposit,
  disabled,
  bankName,
  rows,
  onRowsChange,
  accrualRules = defaultAccrualRules,
  onAccrualRulesChange
}: {
  currencyCode: string;
  isDeposit: boolean;
  disabled: boolean;
  bankName: string;
  rows: ProductRateRow[];
  onRowsChange: (rows: ProductRateRow[]) => void;
  accrualRules?: ProductAccrualRules;
  onAccrualRulesChange?: (rules: ProductAccrualRules) => void;
}) {
  const heading = useId();
  const { keyRate: cbrKeyRate, asOf: cbrAsOf, isOverride: isCbrOverride } = useCbrRate();
  const entries = tableRows(rows, bankName);
  const [openConditions, setOpenConditions] = useState<string[]>([]);
  const amount = true;
  const channel = true;
  const parameters = Array.from(
    new Map(entries.flatMap((r) => (r.parameters ?? []).map((p) => [p.id, p] as const))).values()
  );
  const update = (id: string, patch: Partial<ProductRateRow>) =>
    onRowsChange(entries.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const toggleConditions = (id: string) =>
    setOpenConditions((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id]));
  const addRow = () =>
    onRowsChange([
      ...entries,
      {
        ...newTableRow(safeRandomUUID(), isDeposit),
        amountEnabled: entries.length ? amount : true,
        channelEnabled: entries.length ? channel : true,
        parameters: parameters.map((p) => ({ ...p, value: "" }))
      }
    ]);
  return (
    <section className="deposit-panel unified-rates" aria-labelledby={heading}>
      <div className="rate-table-toolbar">
        <h3 id={heading}>Ставки</h3>
        <div className="rate-cbr-toolbar-info">
          <span className="rate-cbr-tag" title="Ключевая ставка Центрального Банка РФ">
            Ставка ЦБ: <strong>{String(cbrKeyRate).replace(".", ",")}%</strong>
            {cbrAsOf ? (
              <small>
                {" "}
                (на {new Date(`${cbrAsOf}T00:00:00Z`).toLocaleDateString("ru-RU", { timeZone: "UTC" })})
              </small>
            ) : null}
            {isCbrOverride ? <small> · вручную</small> : null}
          </span>
        </div>
      </div>
      <fieldset disabled={disabled} className="rate-table-fieldset">
        {onAccrualRulesChange && (
          <details className="rate-accrual">
            <summary>Правила начисления</summary>
            <div className="rate-accrual-fields">
              <label>
                Начисление на
                <select
                  aria-label="Остаток для начисления"
                  value={accrualRules.balance}
                  onChange={(e) =>
                    onAccrualRulesChange({
                      ...accrualRules,
                      balance: e.target.value as ProductAccrualRules["balance"]
                    })
                  }
                >
                  <option value="daily">Ежедневный остаток</option>
                  <option value="minimum_monthly">Минимальный остаток за месяц</option>
                </select>
              </label>
              <label>
                Дней в году
                <select
                  value={accrualRules.dayCount}
                  onChange={(e) =>
                    onAccrualRulesChange({
                      ...accrualRules,
                      dayCount: e.target.value as ProductAccrualRules["dayCount"]
                    })
                  }
                >
                  <option value="365">365</option>
                  <option value="actual">365 / 366 по календарю</option>
                </select>
              </label>
              <label>
                Начало начисления
                <select
                  value={accrualRules.start}
                  onChange={(e) =>
                    onAccrualRulesChange({
                      ...accrualRules,
                      start: e.target.value as ProductAccrualRules["start"]
                    })
                  }
                >
                  <option value="opening">С даты открытия</option>
                  <option value="next_day">Со следующего дня</option>
                </select>
              </label>
              <label>
                Капитализация по месяцам
                <select
                  value={accrualRules.capitalizationTiming}
                  onChange={(e) =>
                    onAccrualRulesChange({
                      ...accrualRules,
                      capitalizationTiming: e.target
                        .value as ProductAccrualRules["capitalizationTiming"]
                    })
                  }
                >
                  <option value="anniversary">В дату открытия</option>
                  <option value="month_end">В конце календарного периода</option>
                </select>
              </label>
              {accrualRules.balance === "minimum_monthly" && (
                <label>
                  Неполный месяц открытия
                  <select
                    value={accrualRules.openingMonth}
                    onChange={(e) =>
                      onAccrualRulesChange({
                        ...accrualRules,
                        openingMonth: e.target.value as ProductAccrualRules["openingMonth"]
                      })
                    }
                  >
                    <option value="partial">Начислять за дни после открытия</option>
                    <option value="full_only">Начислять со следующего месяца</option>
                  </select>
                </label>
              )}
            </div>
            <p className="rate-cell-note">
              Доходность рассчитывается при неизменной сумме, без пополнений и снятий.
            </p>
          </details>
        )}
        <div className="rate-table-scroll">
          <table className="rate-editor-table">
            <thead>
              <tr>
                <th>Вариант ставки</th>
                <th>{isDeposit ? "Срок вклада, дней" : "Срок доходности"}</th>
                {amount && <th>Сумма, {currencyCode}</th>}
                {channel && <th>Открытие</th>}
                {parameters.map((p) => (
                  <th key={p.id}>
                    {p.name}
                    <button
                      type="button"
                      aria-label={`Удалить параметр ${p.name}`}
                      onClick={() =>
                        onRowsChange(
                          entries.map((r) => ({
                            ...r,
                            parameters: r.parameters?.filter((x) => x.id !== p.id) ?? []
                          }))
                        )
                      }
                    >
                      ×
                    </button>
                  </th>
                ))}
                <th>Ставка, % годовых</th>
                <th>Доходность за срок, %</th>
                <th>
                  <span className="rate-sr-only">Действия</span>
                </th>
              </tr>
            </thead>
            {entries.map((row, index) => {
              const number = index + 1,
                mode = durationMode(row),
                result = tableYield(row, entries, isDeposit, accrualRules, currentOpeningDate());
              const horizon = introductoryHorizon(
                row,
                isDeposit,
                currentOpeningDate(),
                accrualRules
              );
              const value =
                row.manualReturn?.input ??
                (result.value === null
                  ? ""
                  : String(Number(result.value.toFixed(4))).replace(".", ","));
              const hasDate =
                (mode === "periods" &&
                  row.periods?.some((p) => p.unit === "months" || p.unit === "calendar_months")) ||
                accrualRules.dayCount === "actual" ||
                accrualRules.balance === "minimum_monthly" ||
                row.includeCapitalization;
              const conditions = row.conditions?.length
                ? row.conditions
                : [{ id: `${row.id}-condition`, title: "", description: "" }];
              const totalColumns = 5 + (amount ? 1 : 0) + (channel ? 1 : 0) + parameters.length;
              return (
                <tbody key={row.id} aria-label={`Строка ставки ${number}`}>
                  <tr>
                    <td>
                      <select
                        aria-label={`Вариант ставки — строка ${number}`}
                        value={productRateKind(row)}
                        onChange={(e) => {
                          const rateKind = e.target.value as ProductRateKind;
                          const name =
                            rateKind === "custom"
                              ? (row.titles.custom ?? "")
                              : productRateKindLabels[rateKind];
                          update(row.id, {
                            rateKind,
                            variantName: name,
                            customTitle: rateKind === "custom" ? name : "",
                            titles: { ...row.titles, [rateKind]: name }
                          });
                        }}
                      >
                        {Object.entries(productRateKindLabels).map(([kind, label]) => (
                          <option key={kind} value={kind}>
                            {label}
                          </option>
                        ))}
                      </select>
                      
                      {productRateKind(row) === "custom" && (
                        <input
                          aria-label={`Название варианта — строка ${number}`}
                          placeholder="Название своего варианта"
                          maxLength={180}
                          value={row.variantName ?? row.customTitle}
                          onChange={(e) =>
                            update(row.id, {
                              rateKind: "custom",
                              variantName: e.target.value,
                              customTitle: e.target.value,
                              titles: { ...row.titles, custom: e.target.value }
                            })
                          }
                        />
                      )}
                      {productRateKind(row) !== "custom" && (
                        <input
                          aria-label={`Название варианта — строка ${number}`}
                          placeholder={productRateKindLabels[productRateKind(row)]}
                          maxLength={180}
                          value={row.variantName ?? ""}
                          onChange={(e) => update(row.id, { variantName: e.target.value })}
                          style={{ marginTop: 4 }}
                        />
                      )}
                      <textarea
                        aria-label={`Свой текст варианта — строка ${number}`}
                        placeholder="Свой текст ставки (описание)"
                        maxLength={300}
                        rows={2}
                        value={row.customRateDescription ?? ""}
                        onChange={(e) => update(row.id, { customRateDescription: e.target.value })}
                        style={{ marginTop: 4, width: "100%", resize: "vertical" }}
                      />

                      <button
                        type="button"
                        className="rate-text-button"
                        aria-expanded={openConditions.includes(row.id)}
                        onClick={() => toggleConditions(row.id)}
                      >
                        Условия{row.conditions?.length ? ` (${row.conditions.length})` : ""}
                      </button>
                    </td>
                    <td>
                      {isDeposit && (
                        <>
                          <select
                            aria-label={`Тип срока — строка ${number}`}
                            value={row.termMode}
                            onChange={(e) =>
                              update(row.id, { termMode: e.target.value as "exact" | "range" })
                            }
                          >
                            <option value="exact">Точный</option>
                            <option value="range">Диапазон</option>
                          </select>
                          <div className="rate-two-inputs">
                            <WholeNumberInput
                              label={`Срок от — строка ${number}`}
                              value={row.termFromDays}
                              placeholder={row.termMode === "range" ? "От" : "Дней"}
                              onChange={(termFromDays) => update(row.id, { termFromDays })}
                            />
                            {row.termMode === "range" && (
                              <WholeNumberInput
                                label={`Срок до — строка ${number}`}
                                value={row.termToDays}
                                placeholder="До"
                                onChange={(termToDays) => update(row.id, { termToDays })}
                              />
                            )}
                          </div>
                        </>
                      )}
                      {horizon ? (
                        <span className="rate-cell-note">
                          {horizon.label}
                          <br />
                          {calculationDayLabel(horizon.days)} начисления
                        </span>
                      ) : (
                        (!isDeposit || row.termMode === "range") && (
                          <label className="rate-small-label">
                            {isDeposit ? "Доходность за, дней" : "Дней"}
                            <WholeNumberInput
                              label={`Срок доходности — строка ${number}`}
                              value={row.calculationDays}
                              placeholder="Укажите срок"
                              onChange={(calculationDays) => update(row.id, { calculationDays })}
                            />
                          </label>
                        )
                      )}
                    </td>
                    {amount && (
                      <td>
                        <WholeNumberInput
                          label={`Сумма от — строка ${number}`}
                          value={row.amountEnabled === false ? null : row.amountFrom}
                          placeholder="От"
                          onChange={(amountFrom) =>
                            update(row.id, { amountFrom, amountEnabled: true })
                          }
                        />
                        <WholeNumberInput
                          label={`Сумма до — строка ${number}`}
                          value={row.amountEnabled === false ? null : row.amountTo}
                          placeholder="До · без ограничения"
                          onChange={(amountTo) => update(row.id, { amountTo, amountEnabled: true })}
                        />
                      </td>
                    )}
                    {channel && (
                      <td>
                        <select
                          aria-label={`Открытие — строка ${number}`}
                          value={
                            row.channelEnabled === false ? "any" : (row.openingChannel ?? "any")
                          }
                          onChange={(e) =>
                            update(row.id, {
                              channelEnabled: true,
                              openingChannel: e.target.value as "any" | "online" | "branch"
                            })
                          }
                        >
                          <option value="any">Любым способом</option>
                          <option value="online">Онлайн</option>
                          <option value="branch">В отделении</option>
                        </select>
                      </td>
                    )}
                    {parameters.map((p) => {
                      const own = row.parameters?.find((x) => x.id === p.id) ?? { ...p, value: "" };
                      return (
                        <td key={p.id}>
                          <input
                            aria-label={`${p.name} — строка ${number}`}
                            maxLength={1000}
                            value={own.value}
                            onChange={(e) =>
                              update(row.id, {
                                parameters: [
                                  ...(row.parameters ?? []).filter((x) => x.id !== p.id),
                                  { ...own, value: e.target.value }
                                ]
                              })
                            }
                          />
                          <label className="rate-checkbox">
                            <input
                              type="checkbox"
                              checked={own.affectsReturn}
                              onChange={(e) =>
                                update(row.id, {
                                  parameters: [
                                    ...(row.parameters ?? []).filter((x) => x.id !== p.id),
                                    { ...own, affectsReturn: e.target.checked }
                                  ]
                                })
                              }
                            />
                            Влияет на расчёт
                          </label>
                        </td>
                      );
                    })}
                    <td>
                      <select
                        aria-label={`Действие ставки — строка ${number}`}
                        value={mode}
                        onChange={(e) => {
                          const m = e.target.value as "all" | "periods" | "custom" | "cbr";
                          if (m === "cbr") {
                            const offset = row.cbrOffset ?? 0;
                            const nextRate = Math.max(0, Number((cbrKeyRate + offset).toFixed(4)));
                            update(row.id, {
                              durationMode: "cbr",
                              rateMode: "single",
                              cbrOffset: offset,
                              ratePercent: nextRate,
                              rateFixed: false
                            });
                          } else {
                            update(row.id, {
                              durationMode: m,
                              rateMode: m === "periods" ? "periods" : "single",
                              periods: row.periods?.length
                                ? row.periods
                                : defaultPeriods({ ...row, rateFixed: row.rateFixed ?? isDeposit }, entries)
                            });
                          }
                        }}
                      >
                        <option value="all">Одна ставка</option>
                        <option value="periods">По периодам</option>
                        <option value="cbr">От ставки ЦБ</option>
                        <option value="custom">Свой расчёт</option>
                      </select>
                      {mode === "cbr" && (
                        <div className="rate-cbr-inputs">
                          <CbrOffsetInput
                            label={`Смещение от ставки ЦБ — строка ${number}`}
                            value={row.cbrOffset}
                            onChange={(offset) => {
                              const nextRate =
                                offset === null
                                  ? null
                                  : Math.max(0, Number((cbrKeyRate + offset).toFixed(4)));
                              update(row.id, {
                                cbrOffset: offset,
                                ratePercent: nextRate,
                                rateFixed: false
                              });
                            }}
                          />
                          <div className="rate-cbr-preview" title="Расчётная процентная ставка">
                            {row.cbrOffset !== null && row.cbrOffset !== undefined ? (
                              <span>
                                ЦБ {String(cbrKeyRate).replace(".", ",")}% {row.cbrOffset > 0 ? `+ ${String(row.cbrOffset).replace(".", ",")}%` : row.cbrOffset < 0 ? `− ${String(Math.abs(row.cbrOffset)).replace(".", ",")}%` : ""} = <strong>{row.ratePercent != null ? `${String(row.ratePercent).replace(".", ",")}%` : "—"}</strong>
                              </span>
                            ) : (
                              <span className="rate-cell-note">Укажите смещение (напр. -3 или +1)</span>
                            )}
                          </div>
                          <span className="rate-cbr-status-badge">Может меняться</span>
                        </div>
                      )}
                      {mode !== "periods" && mode !== "cbr" && (
                        <>
                          {mode === "all" && (
                            <PercentInput
                              label={`Ставка — строка ${number}`}
                              value={row.ratePercent}
                              onChange={(ratePercent) => update(row.id, { ratePercent })}
                            />
                          )}
                          <select
                            aria-label={`Фиксация ставки — строка ${number}`}
                            value={(row.rateFixed ?? isDeposit) ? "fixed" : "variable"}
                            onChange={(e) =>
                              update(row.id, { rateFixed: e.target.value === "fixed" })
                            }
                          >
                            <option value="fixed">Фиксированная</option>
                            <option value="variable">Может меняться</option>
                          </select>
                        </>
                      )}
                    </td>
                    <td>
                      <div className="rate-yield-field">
                        <input
                          aria-label={`Доходность за срок — строка ${number}`}
                          inputMode="decimal"
                          maxLength={16}
                          placeholder="—"
                          value={value}
                          onChange={(e) => {
                            const parsed = parseReturnPercent(e.target.value);
                            if (parsed !== undefined)
                              update(row.id, {
                                manualReturn:
                                  e.target.value === ""
                                    ? null
                                    : { value: parsed, input: e.target.value },
                                ...(e.target.value
                                  ? {
                                      openingDate: hasDate ? currentOpeningDate() : "",
                                      calculationDays: result.days
                                    }
                                  : {})
                              });
                          }}
                        />
                        {result.approximate && (
                          <span
                            className="rate-yield-approximate"
                            aria-label="Ориентировочный расчёт"
                            title="Без даты открытия капитализация рассчитана ориентировочно: месяц — 1/12 года, квартал — 1/4 года."
                          >
                            ≈
                          </span>
                        )}
                      </div>
                      {row.manualReturn && (
                        <button
                          type="button"
                          className="rate-text-button"
                          onClick={() => update(row.id, { manualReturn: null })}
                        >
                          Вручную · вернуть расчёт
                        </button>
                      )}
                      <label className="rate-checkbox">
                        <input
                          type="checkbox"
                          aria-label={`Капитализация — строка ${number}`}
                          checked={row.includeCapitalization}
                          onChange={(e) =>
                            update(row.id, { includeCapitalization: e.target.checked })
                          }
                        />
                        Капитализация
                      </label>
                      {row.includeCapitalization && (
                        <select
                          aria-label={`Частота капитализации — строка ${number}`}
                          value={row.capitalizationFrequency}
                          onChange={(e) =>
                            update(row.id, {
                              capitalizationFrequency: e.target
                                .value as ProductRateRow["capitalizationFrequency"]
                            })
                          }
                        >
                          <option value="daily">Ежедневно</option>
                          <option value="monthly">Ежемесячно</option>
                          <option value="quarterly">Ежеквартально</option>
                          <option value="annually">Ежегодно</option>
                        </select>
                      )}
                      {hasDate && (
                        <span className="rate-cell-note">
                          Расчёт с{" "}
                          {new Date(`${currentOpeningDate()}T00:00:00Z`).toLocaleDateString(
                            "ru-RU",
                            { timeZone: "UTC" }
                          )}
                        </span>
                      )}
                      {result.error && <p className="rate-cell-error">{result.error}</p>}
                    </td>
                    <td className="rate-row-actions">
                      <button
                        type="button"
                        aria-label={`Копировать строку ${number}`}
                        title="Копировать"
                        disabled={entries.length >= 200}
                        onClick={() => {
                          const copy = { ...structuredClone(row), id: safeRandomUUID() };
                          const next = [...entries];
                          next.splice(index + 1, 0, copy);
                          onRowsChange(next);
                        }}
                      >
                        ⧉
                      </button>
                      <button
                        type="button"
                        aria-label={`Удалить строку ${number}`}
                        title="Удалить"
                        onClick={() => onRowsChange(entries.filter((r) => r.id !== row.id))}
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                  {mode === "periods" && (
                    <tr>
                      <td colSpan={totalColumns}>
                        <RateTablePeriods
                          row={row}
                          rows={entries}
                          number={number}
                          isDeposit={isDeposit}
                          onChange={(patch) => update(row.id, patch)}
                        />
                      </td>
                    </tr>
                  )}
                  {mode === "custom" && (
                    <tr>
                      <td colSpan={totalColumns}>
                        <label className="rate-small-label">
                          Правило расчёта
                          <textarea
                            rows={2}
                            maxLength={4000}
                            value={row.customRateDescription ?? ""}
                            onChange={(e) =>
                              update(row.id, { customRateDescription: e.target.value })
                            }
                          />
                        </label>
                      </td>
                    </tr>
                  )}
                  {openConditions.includes(row.id) && (
                    <tr>
                      <td colSpan={totalColumns}>
                        <div className="rate-row-conditions">
                          {conditions.map((condition, i) => (
                            <div key={condition.id}>
                              <input
                                aria-label={`Название условия ${i + 1} — строка ${number}`}
                                placeholder="Короткое название"
                                maxLength={180}
                                value={condition.title}
                                onChange={(e) =>
                                  update(row.id, {
                                    conditions: conditions.map((c) =>
                                      c.id === condition.id ? { ...c, title: e.target.value } : c
                                    )
                                  })
                                }
                              />
                              <textarea
                                aria-label={`Описание условия ${i + 1} — строка ${number}`}
                                rows={2}
                                placeholder="Полное описание"
                                maxLength={4000}
                                value={condition.description}
                                onChange={(e) =>
                                  update(row.id, {
                                    conditions: conditions.map((c) =>
                                      c.id === condition.id
                                        ? { ...c, description: e.target.value }
                                        : c
                                    )
                                  })
                                }
                              />
                              <button
                                type="button"
                                aria-label={`Удалить условие ${i + 1} — строка ${number}`}
                                onClick={() =>
                                  update(row.id, {
                                    conditions: conditions.filter((c) => c.id !== condition.id)
                                  })
                                }
                              >
                                ×
                              </button>
                            </div>
                          ))}

                          {row.periodDescription && (
                            <label className="rate-small-label">
                              Ранее сохранённое описание
                              <textarea
                                rows={2}
                                value={row.periodDescription}
                                onChange={(e) =>
                                  update(row.id, { periodDescription: e.target.value })
                                }
                              />
                            </label>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              );
            })}
          </table>
        </div>
        <button
          type="button"
          className="rate-add-row"
          disabled={entries.length >= 200}
          onClick={addRow}
        >
          + Добавить строку
        </button>
      </fieldset>
    </section>
  );
}
