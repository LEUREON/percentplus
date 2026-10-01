"use client";

import { useId } from "react";
import "./product-operations.css";
import type { ProductEditorValues, ProductOperation } from "@bank-scanner/contracts/product-editor";

const operations = [
  {
    key: "replenishment",
    title: "Пополнение",
    defaultText: "Доступно",
    placeholder: "Например, от 1 000 ₽ в первые 30 дней после открытия."
  },
  {
    key: "withdrawal",
    title: "Частичное снятие",
    defaultText: "Доступно",
    placeholder: "Например, можно снимать деньги, если на счёте остаётся не менее 50 000 ₽."
  },
  {
    key: "renewal",
    title: "Пролонгация",
    defaultText: "Предусмотрена",
    placeholder: "Укажите, как продлевается вклад, на какой срок и по какой ставке."
  }
] as const;

function OperationCard({
  operation,
  disabled,
  hidden,
  value,
  onChange
}: {
  operation: (typeof operations)[number];
  disabled: boolean;
  hidden: boolean;
  value: ProductOperation;
  onChange: (patch: Partial<ProductOperation>) => void;
}) {
  const availabilityId = useId();
  const { enabled, text, hasConditions, conditions } = value;
  const status = enabled ? (hasConditions ? "conditional" : "available") : "unavailable";

  return (
    <fieldset
      className={`deposit-product-type product-operation is-${status}`}
      disabled={disabled}
      hidden={hidden}
    >
      <legend>{operation.title}</legend>
      <div className="deposit-product-type-options">
        <label>
          <input
            type="radio"
            name={availabilityId}
            checked={!enabled}
            onChange={() => onChange({ enabled: false })}
          />
          <span>Не предусмотрено</span>
        </label>
        <label>
          <input
            type="radio"
            name={availabilityId}
            checked={enabled}
            onChange={() => onChange({ enabled: true })}
          />
          <span>{operation.key === "renewal" ? "Предусмотрена" : "Доступно"}</span>
        </label>
      </div>
      {enabled && (
        <div className="product-operation-body">
          <label className="deposit-field">
            <span>Описание на сайте</span>
            <input
              type="text"
              aria-label={`Описание на сайте — ${operation.title.toLowerCase()}`}
              value={text}
              maxLength={500}
              onChange={(event) => onChange({ text: event.target.value })}
            />
          </label>
          <label className="product-operation-conditions-toggle">
            <input
              type="checkbox"
              aria-label={`Есть дополнительные условия — ${operation.title.toLowerCase()}`}
              checked={hasConditions}
              onChange={(event) => onChange({ hasConditions: event.target.checked })}
            />
            <span>Есть дополнительные условия</span>
            {hasConditions && (
              <span className="product-operation-warning" aria-hidden="true">
                ⚠
              </span>
            )}
          </label>
          {hasConditions && (
            <label className="deposit-field">
              <span>Условия на сайте</span>
              <textarea
                aria-label={`Условия на сайте — ${operation.title.toLowerCase()}`}
                rows={2}
                maxLength={4000}
                value={conditions}
                placeholder={operation.placeholder}
                onChange={(event) => onChange({ conditions: event.target.value })}
              />
            </label>
          )}
        </div>
      )}
    </fieldset>
  );
}

export function ProductOperations({
  isDeposit,
  disabled,
  values,
  onChange
}: {
  isDeposit: boolean;
  disabled: boolean;
  values: ProductEditorValues["operations"];
  onChange: (
    key: keyof ProductEditorValues["operations"],
    patch: Partial<ProductOperation>
  ) => void;
}) {
  return (
    <div className="product-operations">
      {operations.map((operation) => (
        <OperationCard
          key={operation.key}
          operation={operation}
          value={values[operation.key]}
          onChange={(patch) => onChange(operation.key, patch)}
          disabled={disabled}
          hidden={operation.key === "renewal" && !isDeposit}
        />
      ))}
    </div>
  );
}
