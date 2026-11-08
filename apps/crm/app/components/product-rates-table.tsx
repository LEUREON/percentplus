"use client";
import type {
  ProductAccrualRules,
  ProductInterestPayment,
  ProductRateKind,
  ProductRateRow
} from "@bank-scanner/contracts/product-editor";
import {
  calendarPaymentRow,
  normalizeDraftParameters,
  productRateKind,
  productRateKindLabels
} from "@bank-scanner/contracts/product-editor";
import { ProductRateAccrualFields } from "./product-rate-accrual-fields";
import { Fragment, useId, useState } from "react";
import { CbrOffsetInput, PercentInput, WholeNumberInput, AmountInput } from "./product-rate-inputs";
import { useCbrRate } from "../lib/use-cbr-rate";
import { RateTablePeriods } from "./rate-table-periods";
import { parseReturnPercent } from "../lib/product-rate-rows";
import { defaultAccrualRules, newTableRow, tableRows } from "../lib/rate-table-model";
import {
  currentOpeningDate,
  calculationDayLabel,
  calculationHorizon
} from "@bank-scanner/contracts/product-editor-periods";
import { tableYield } from "../lib/rate-table-calculation";
import { defaultPeriods, durationMode } from "../lib/product-rate-variants";
import { safeRandomUUID } from "../lib/safe-uuid";
import { ProductEditorIcon } from "./product-editor-icon";
import "./rate-editor-table.css";
export function ProductRatesTable({
  currencyCode,
  isDeposit,
  disabled,
  bankName,
  rows,
  onRowsChange,
  interestPayment = {
    frequency: "",
    frequencyDescription: "",
    destination: "",
    destinationDescription: ""
  },
  accrualRules = defaultAccrualRules
}: {
  currencyCode: string;
  isDeposit: boolean;
  disabled: boolean;
  bankName: string;
  rows: ProductRateRow[];
  onRowsChange: (rows: ProductRateRow[]) => void;
  accrualRules?: ProductAccrualRules;
  interestPayment?: ProductInterestPayment;
}) {
  const heading = useId();
  const { keyRate: cbrKeyRate, asOf: cbrAsOf, isOverride: isCbrOverride } = useCbrRate();
  const entries = tableRows(rows, bankName).map((row) =>
    calendarPaymentRow(row, isDeposit, interestPayment.frequency)
  );
  const [openConditions, setOpenConditions] = useState<string[]>([]);
  const amount = true;
  const channel = true;
  const organizedRows = entries.some((row) => row.parameters?.length)
    ? entries.map((row) => ({
        ...row,
        conditions: [...(row.conditions ?? [])],
        parameters: [...(row.parameters ?? [])]
      }))
    : [];
  const misplacedParameters = organizedRows.length
    ? normalizeDraftParameters({ rates: organizedRows, currencyCode })
    : 0;
  const update = (id: string, patch: Partial<ProductRateRow>) =>
    onRowsChange(
      entries.map((r) =>
        r.id === id
          ? calendarPaymentRow({ ...r, ...patch }, isDeposit, interestPayment.frequency)
          : r
      )
    );
  const toggleConditions = (id: string) =>
    setOpenConditions((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id]));
  const moveRow = (index: number, offset: number) => {
    const next = [...entries];
    const target = index + offset;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target]!, next[index]!];
    onRowsChange(next);
  };
  const addRow = () =>
    onRowsChange([
      ...entries,
      {
        ...newTableRow(safeRandomUUID(), isDeposit),
        amountEnabled: entries.length ? amount : true,
        channelEnabled: entries.length ? channel : true,
        parameters: []
      }
    ]);
  const columnHeaders = (
    <thead>
      <tr>
        <th>Вариант ставки</th>
        <th>{isDeposit ? "Срок вклада, дней" : "Срок доходности"}</th>
        {amount && <th>Сумма, {currencyCode}</th>}
        {channel && <th>Открытие</th>}
        <th>Ставка, % годовых</th>
        <th>Доходность за срок, %</th>
      </tr>
    </thead>
  );
  return (
    <section className="deposit-panel unified-rates" aria-labelledby={heading}>
      <div className="rate-table-toolbar">
        <h3 id={heading}>Ставки</h3>
        {misplacedParameters > 0 && (
          <button
            className="rate-parameters-organize"
            type="button"
            disabled={disabled}
            title="Перенести обычные условия в условия ставок. Проценты, суммы, сроки и периоды сохраняются."
            onClick={() => onRowsChange(organizedRows)}
          >
            Упорядочить параметры ({misplacedParameters})
          </button>
        )}
        <div className="rate-cbr-toolbar-info">
          <span className="rate-cbr-tag" title="Ключевая ставка Центрального Банка РФ">
            Ставка ЦБ: <strong>{String(cbrKeyRate).replace(".", ",")}%</strong>
            {cbrAsOf ? (
              <small>
                {" "}
                (на{" "}
                {new Date(`${cbrAsOf}T00:00:00Z`).toLocaleDateString("ru-RU", { timeZone: "UTC" })})
              </small>
            ) : null}
            {isCbrOverride ? <small> · вручную</small> : null}
          </span>
        </div>
      </div>
      <fieldset disabled={disabled} className="rate-table-fieldset">
        <div className="rate-card-list">
          {entries.map((row, index) => {
            const number = index + 1,
              mode = durationMode(row),
              rowRules = row.accrualRules ?? accrualRules,
              result = tableYield(
                row,
                entries,
                isDeposit,
                rowRules,
                currentOpeningDate(),
                interestPayment.frequency,
                row.checkAmount ?? undefined,
                currencyCode
              );
            const horizon = calculationHorizon(
              row,
              isDeposit,
              currentOpeningDate(),
              rowRules,
              interestPayment.frequency
            );
            const value =
              row.manualReturn?.input ??
              (result.value === null
                ? ""
                : String(Number(result.value.toFixed(4))).replace(".", ","));
            const hasDate =
              (mode === "periods" &&
                row.periods?.some((p) => p.unit === "months" || p.unit === "calendar_months")) ||
              rowRules.dayCount === "actual" ||
              rowRules.balance === "minimum_monthly" ||
              row.includeCapitalization;
            const conditions = row.conditions ?? [];
            const totalColumns = 4 + (amount ? 1 : 0) + (channel ? 1 : 0);
            return (
              <Fragment key={row.id}>
                {row.sectionTitle !== undefined && (
                  <div className="rate-section-editor">
                    <label>
                      <span>Разделитель перед ставкой {number}</span>
                      <input
                        aria-label={`Текст разделителя перед ставкой ${number}`}
                        placeholder="Например, Для всех клиентов или С подпиской Only"
                        maxLength={180}
                        value={row.sectionTitle}
                        onChange={(e) => update(row.id, { sectionTitle: e.target.value })}
                      />
                    </label>
                    <button
                      type="button"
                      aria-label={`Удалить разделитель перед ставкой ${number}`}
                      title="Удалить разделитель"
                      onClick={() => {
                        const rest = { ...row };
                        delete rest.sectionTitle;
                        onRowsChange(entries.map((entry) => (entry.id === row.id ? rest : entry)));
                      }}
                    >
                      <ProductEditorIcon name="trash" />
                    </button>
                  </div>
                )}
                <article className="rate-editor-card">
                  <header className="rate-card-heading">
                    <h4>
                      Ставка <span>{number}</span>
                    </h4>
                    <div className="rate-card-actions">
                      <button
                        type="button"
                        aria-label={`Переместить ставку ${number} вверх`}
                        title="Переместить вверх"
                        disabled={index === 0}
                        onClick={() => moveRow(index, -1)}
                      >
                        <ProductEditorIcon name="up" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Переместить ставку ${number} вниз`}
                        title="Переместить вниз"
                        disabled={index === entries.length - 1}
                        onClick={() => moveRow(index, 1)}
                      >
                        <ProductEditorIcon name="down" />
                      </button>
                      {row.sectionTitle === undefined && (
                        <button
                          type="button"
                          title="Добавить разделитель перед этой ставкой"
                          onClick={() => update(row.id, { sectionTitle: "" })}
                        >
                          + Разделитель
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Копировать строку ${number}`}
                        title="Копировать"
                        disabled={entries.length >= 200}
                        onClick={() => {
                          const copy = { ...structuredClone(row), id: safeRandomUUID() };
                          delete copy.sectionTitle;
                          const next = [...entries];
                          next.splice(index + 1, 0, copy);
                          onRowsChange(next);
                        }}
                      >
                        <ProductEditorIcon name="copy" /> Копировать
                      </button>
                      <button
                        type="button"
                        aria-label={`Удалить строку ${number}`}
                        title="Удалить"
                        onClick={() => onRowsChange(entries.filter((r) => r.id !== row.id))}
                      >
                        <ProductEditorIcon name="trash" />
                      </button>
                    </div>
                  </header>
                  <ProductRateAccrualFields
                    number={number}
                    value={rowRules}
                    payment={row.interestPayment ?? interestPayment}
                    onPaymentChange={(interestPayment) => update(row.id, { interestPayment })}
                    onChange={(accrualRules) => update(row.id, { accrualRules })}
                  />
                  <div className="rate-table-scroll">
                    <table className="rate-editor-table">
                      {columnHeaders}
                      <tbody aria-label={`Строка ставки ${number}`}>
                        <tr className="rate-card-fields">
                          <td data-label="Вариант ставки">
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
                              aria-label={`Короткое описание варианта — строка ${number}`}
                              placeholder="Короткое описание"
                              maxLength={2000}
                              rows={2}
                              value={row.variantDescription ?? ""}
                              onChange={(e) =>
                                update(row.id, { variantDescription: e.target.value })
                              }
                              style={{ marginTop: 4, width: "100%", resize: "vertical" }}
                            />

                            <button
                              type="button"
                              className="rate-text-button rate-conditions-toggle"
                              aria-expanded={openConditions.includes(row.id)}
                              onClick={() => toggleConditions(row.id)}
                            >
                              Условия{row.conditions?.length ? ` (${row.conditions.length})` : ""}
                            </button>
                          </td>
                          <td data-label={isDeposit ? "Срок вклада, дней" : "Срок доходности"}>
                            {isDeposit && (
                              <>
                                <select
                                  aria-label={`Тип срока — строка ${number}`}
                                  value={row.termMode}
                                  onChange={(e) =>
                                    update(row.id, {
                                      termMode: e.target.value as "exact" | "range"
                                    })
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
                                    onChange={(calculationDays) =>
                                      update(row.id, { calculationDays })
                                    }
                                  />
                                </label>
                              )
                            )}
                          </td>
                          {amount && (
                            <td data-label={`Сумма, ${currencyCode}`}>
                              <AmountInput
                                label={`Сумма от — строка ${number}`}
                                value={row.amountEnabled === false ? null : row.amountFrom}
                                placeholder="От"
                                onChange={(amountFrom) =>
                                  update(row.id, { amountFrom, amountEnabled: true })
                                }
                              />
                              <AmountInput
                                label={`Сумма до — строка ${number}`}
                                value={row.amountEnabled === false ? null : row.amountTo}
                                placeholder="До · без ограничения"
                                onChange={(amountTo) =>
                                  update(row.id, { amountTo, amountEnabled: true })
                                }
                              />
                            </td>
                          )}
                          {channel && (
                            <td data-label="Открытие">
                              <select
                                aria-label={`Открытие — строка ${number}`}
                                value={
                                  row.channelEnabled === false
                                    ? "any"
                                    : (row.openingChannel ?? "any")
                                }
                                onChange={(e) =>
                                  update(row.id, {
                                    channelEnabled: true,
                                    openingChannel: e.target.value as NonNullable<ProductRateRow["openingChannel"]>
                                  })
                                }
                              >
                                <option value="any">Любым способом</option>
                                <option value="online">Онлайн</option>
                                <option value="branch">В отделении</option>
                                <option value="atm">В банкомате</option>
                              </select>
                            </td>
                          )}
                          <td data-label="Ставка, % годовых">
                            <select
                              aria-label={`Действие ставки — строка ${number}`}
                              value={mode}
                              onChange={(e) => {
                                const m = e.target.value as "all" | "periods" | "custom" | "cbr";
                                if (m === "cbr") {
                                  const offset = row.cbrOffset ?? 0;
                                  const nextRate = Math.max(
                                    0,
                                    Number((cbrKeyRate + offset).toFixed(4))
                                  );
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
                                      : defaultPeriods(
                                          { ...row, rateFixed: row.rateFixed ?? isDeposit },
                                          entries
                                        )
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
                                <div
                                  className="rate-cbr-preview"
                                  title="Расчётная процентная ставка"
                                >
                                  {row.cbrOffset !== null && row.cbrOffset !== undefined ? (
                                    <span>
                                      ЦБ {String(cbrKeyRate).replace(".", ",")}%{" "}
                                      {row.cbrOffset > 0
                                        ? `+ ${String(row.cbrOffset).replace(".", ",")}%`
                                        : row.cbrOffset < 0
                                          ? `− ${String(Math.abs(row.cbrOffset)).replace(".", ",")}%`
                                          : ""}{" "}
                                      ={" "}
                                      <strong>
                                        {row.ratePercent != null
                                          ? `${String(row.ratePercent).replace(".", ",")}%`
                                          : "—"}
                                      </strong>
                                    </span>
                                  ) : (
                                    <span className="rate-cell-note">
                                      Укажите смещение (напр. -3 или +1)
                                    </span>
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
                          <td data-label="Доходность за срок, %">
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
                                  title={
                                    result.assumptions?.join(" ") ||
                                    "Ориентировочный расчёт доходности."
                                  }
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
                                <header className="rate-conditions-heading">
                                  <h5>Условия ставки</h5>
                                  <span>
                                    {conditions.length
                                      ? `Добавлено: ${conditions.length}`
                                      : "Не добавлены"}
                                  </span>
                                </header>
                                {conditions.map((condition, i) => (
                                  <div key={condition.id}>
                                    <strong className="rate-condition-caption">
                                      Условие {i + 1}
                                    </strong>
                                    <input
                                      aria-label={`Название условия ${i + 1} — строка ${number}`}
                                      placeholder="Короткое название"
                                      maxLength={180}
                                      value={condition.title}
                                      onChange={(e) =>
                                        update(row.id, {
                                          conditions: conditions.map((c) =>
                                            c.id === condition.id
                                              ? { ...c, title: e.target.value }
                                              : c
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
                                    <div className="rate-condition-link-fields">
                                      <label className="rate-small-label">
                                        Текст кнопки (необязательно)
                                        <input
                                          aria-label={`Текст кнопки условия ${i + 1} — строка ${number}`}
                                          maxLength={180}
                                          value={
                                            condition.buttonLabel ?? condition.actionLabel ?? ""
                                          }
                                          onChange={(e) =>
                                            update(row.id, {
                                              conditions: conditions.map((c) =>
                                                c.id === condition.id
                                                  ? {
                                                      ...c,
                                                      buttonLabel: e.target.value,
                                                      actionLabel: e.target.value
                                                    }
                                                  : c
                                              )
                                            })
                                          }
                                        />
                                      </label>
                                      <label className="rate-small-label">
                                        Ссылка кнопки (необязательно)
                                        <input
                                          type="url"
                                          aria-label={`Ссылка кнопки условия ${i + 1} — строка ${number}`}
                                          placeholder="https://..."
                                          maxLength={2048}
                                          value={condition.buttonUrl ?? condition.actionUrl ?? ""}
                                          onChange={(e) =>
                                            update(row.id, {
                                              conditions: conditions.map((c) =>
                                                c.id === condition.id
                                                  ? {
                                                      ...c,
                                                      buttonUrl: e.target.value,
                                                      actionUrl: e.target.value
                                                    }
                                                  : c
                                              )
                                            })
                                          }
                                        />
                                      </label>
                                    </div>
                                    <button
                                      type="button"
                                      aria-label={`Удалить условие ${i + 1} — строка ${number}`}
                                      onClick={() =>
                                        update(row.id, {
                                          conditions: conditions.filter(
                                            (c) => c.id !== condition.id
                                          )
                                        })
                                      }
                                    >
                                      <ProductEditorIcon name="close" />
                                    </button>
                                  </div>
                                ))}

                                {conditions.length === 0 && (
                                  <p className="rate-cell-note">Без доп условий</p>
                                )}
                                <button
                                  type="button"
                                  className="rate-text-button"
                                  disabled={conditions.length >= 30}
                                  onClick={() =>
                                    update(row.id, {
                                      conditions: [
                                        ...conditions,
                                        { id: safeRandomUUID(), title: "", description: "" }
                                      ]
                                    })
                                  }
                                >
                                  + Добавить условие
                                </button>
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
                    </table>
                  </div>
                  {!!row.parameters?.length && (
                    <details className="rate-row-parameters">
                      <summary>Дополнительные параметры ({row.parameters.length})</summary>
                      <p className="rate-cell-note">
                        Параметры относятся только к этой ставке. Особый расчёт нужен, если условие
                        не учтено в сумме, сроке, ставке или её периодах.
                      </p>
                      {row.parameters.map((parameter, parameterIndex) => (
                        <div className="rate-parameter-item" key={parameter.id}>
                          <label>
                            Название
                            <input
                              aria-label={`Название параметра ${parameterIndex + 1} — строка ${number}`}
                              maxLength={180}
                              value={parameter.name}
                              onChange={(event) =>
                                update(row.id, {
                                  parameters: row.parameters!.map((item) =>
                                    item.id === parameter.id
                                      ? { ...item, name: event.target.value }
                                      : item
                                  )
                                })
                              }
                            />
                          </label>
                          <label>
                            Значение
                            <input
                              aria-label={`Значение параметра ${parameterIndex + 1} — строка ${number}`}
                              maxLength={1000}
                              value={parameter.value}
                              onChange={(event) =>
                                update(row.id, {
                                  parameters: row.parameters!.map((item) =>
                                    item.id === parameter.id
                                      ? { ...item, value: event.target.value }
                                      : item
                                  )
                                })
                              }
                            />
                          </label>
                          <button
                            type="button"
                            aria-label={`Удалить параметр ${parameterIndex + 1} — строка ${number}`}
                            onClick={() =>
                              update(row.id, {
                                parameters: row.parameters!.filter(
                                  (item) => item.id !== parameter.id
                                )
                              })
                            }
                          >
                            <ProductEditorIcon name="close" />
                          </button>
                          <label className="rate-checkbox rate-parameter-item__calculation">
                            <input
                              type="checkbox"
                              aria-label={`Особый расчёт параметра ${parameterIndex + 1} — строка ${number}`}
                              checked={parameter.affectsReturn}
                              onChange={(event) =>
                                update(row.id, {
                                  parameters: row.parameters!.map((item) =>
                                    item.id === parameter.id
                                      ? { ...item, affectsReturn: event.target.checked }
                                      : item
                                  )
                                })
                              }
                            />
                            Требует особого расчёта доходности
                          </label>
                        </div>
                      ))}
                    </details>
                  )}
                </article>
              </Fragment>
            );
          })}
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
