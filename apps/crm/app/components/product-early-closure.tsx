"use client";

import type {
  ProductEarlyClosureValue,
  ProductClosureKind
} from "@bank-scanner/contracts/product-editor";
import { parseRatePercent } from "../lib/product-rate-rows";
import { CrmSelect } from "./crm-select";
import "./product-early-closure.css";

const closureOptions = {
  recalculate: "По ставке до востребования",
  keep: "Сохранение ставки за фактический срок",
  conditional: "Условия зависят от срока",
  custom: "Свой вариант"
} as const;

type ClosureKind = ProductClosureKind;

export function ProductEarlyClosure({
  isDeposit,
  disabled,
  value,
  onChange
}: {
  isDeposit: boolean;
  disabled: boolean;
  value: ProductEarlyClosureValue;
  onChange: (patch: Partial<ProductEarlyClosureValue>) => void;
}) {
  const { kind, rate, rateInput, descriptions } = value;
  const automaticDescription =
    kind === "recalculate"
      ? rate === null
        ? ""
        : `При досрочном закрытии проценты за фактический срок пересчитываются по ставке ${String(rate).replace(".", ",")}% годовых.`
      : kind === "keep"
        ? "При досрочном закрытии проценты выплачиваются за дни, когда деньги находились во вкладе. Ставка по вкладу сохраняется."
        : "";
  const edited = descriptions[kind] !== undefined;

  return (
    <fieldset
      className="deposit-product-type product-early-closure"
      disabled={disabled}
      hidden={!isDeposit}
    >
      <legend>Досрочное закрытие</legend>
      <div className="product-closure-fields">
        <label>
          <span>Что будет с процентами</span>
          <CrmSelect
            block
            value={kind}
            onChange={(event) => onChange({ kind: event.target.value as ClosureKind })}
          >
            {Object.entries(closureOptions).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </CrmSelect>
        </label>
        {kind === "recalculate" && (
          <label className="product-closure-rate">
            <span>Ставка при закрытии, % годовых</span>
            <input
              type="text"
              inputMode="decimal"
              value={rateInput}
              maxLength={8}
              onChange={(event) => {
                const parsed = parseRatePercent(event.target.value);
                if (parsed !== undefined) {
                  onChange({ rate: parsed, rateInput: event.target.value });
                }
              }}
              onBlur={() =>
                onChange({ rateInput: rate === null ? "" : String(rate).replace(".", ",") })
              }
            />
          </label>
        )}
      </div>
      <label className="product-closure-description">
        <span>Описание условий на сайте</span>
        <textarea
          rows={2}
          maxLength={4000}
          value={descriptions[kind] ?? automaticDescription}
          placeholder={
            kind === "conditional"
              ? "Например: до 90 дней — 0,01% годовых за весь срок; с 90-го дня — половина ставки по вкладу за весь срок."
              : "Опишите, какие проценты получит клиент и что будет с уже выплаченными процентами."
          }
          onChange={(event) =>
            onChange({ descriptions: { ...descriptions, [kind]: event.target.value } })
          }
        />
      </label>
      {edited && (kind === "recalculate" || kind === "keep") && (
        <button
          type="button"
          className="product-closure-reset"
          onClick={() =>
            onChange({
              descriptions: Object.fromEntries(
                Object.entries(descriptions).filter(([key]) => key !== kind)
              )
            })
          }
        >
          Вернуть стандартное описание
        </button>
      )}
    </fieldset>
  );
}
