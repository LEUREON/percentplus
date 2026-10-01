"use client";

import { useId } from "react";
import type { ProductConditionsValue } from "@bank-scanner/contracts/product-editor";
import "./product-conditions.css";

export function ProductConditions({
  value,
  onChange,
  disabled
}: {
  value: ProductConditionsValue;
  onChange: (value: ProductConditionsValue) => void;
  disabled: boolean;
}) {
  const group = useId();
  const emptyItem = () => ({ id: crypto.randomUUID(), title: "", description: "" });
  function update(id: string, patch: Partial<ProductConditionsValue["items"][number]>) {
    onChange({
      ...value,
      items: value.items.map((item) => (item.id === id ? { ...item, ...patch } : item))
    });
  }
  return (
    <fieldset className="deposit-product-type product-conditions" disabled={disabled}>
      <legend>Условия</legend>
      <div className="deposit-product-type-options">
        <label>
          <input
            type="radio"
            name={group}
            checked={!value.enabled}
            onChange={() => onChange({ ...value, enabled: false })}
          />
          <span>Без условий</span>
        </label>
        <label>
          <input
            type="radio"
            name={group}
            checked={value.enabled}
            onChange={() =>
              onChange({ enabled: true, items: value.items.length ? value.items : [emptyItem()] })
            }
          />
          <span>Есть условия</span>
        </label>
      </div>
      {value.enabled && (
        <div className="product-conditions-list">
          {value.items.map((item, index) => (
            <section
              className="product-condition-item"
              key={item.id}
              aria-label={`Условие ${index + 1}`}
            >
              <div className="product-condition-heading">
                <h3>Условие {index + 1}</h3>
                <button
                  type="button"
                  className="product-condition-remove"
                  aria-label={`Удалить условие ${index + 1}`}
                  onClick={() => {
                    const items = value.items.filter((candidate) => candidate.id !== item.id);
                    onChange({ enabled: items.length > 0, items });
                  }}
                >
                  Удалить
                </button>
              </div>
              <label className="deposit-field">
                <span>Короткое наименование</span>
                <input
                  type="text"
                  value={item.title}
                  maxLength={180}
                  placeholder="Например, Получать зарплату в банке"
                  onChange={(event) => update(item.id, { title: event.target.value })}
                />
              </label>
              <label className="deposit-field">
                <span>Полное описание</span>
                <textarea
                  value={item.description}
                  rows={3}
                  maxLength={4000}
                  placeholder="Опишите, что нужно сделать и какие есть ограничения"
                  onChange={(event) => update(item.id, { description: event.target.value })}
                />
              </label>
            </section>
          ))}
          <button
            type="button"
            className="secondary-button product-condition-add"
            disabled={disabled || value.items.length >= 50}
            onClick={() => onChange({ ...value, items: [...value.items, emptyItem()] })}
          >
            + Добавить условие
          </button>
        </div>
      )}
    </fieldset>
  );
}
