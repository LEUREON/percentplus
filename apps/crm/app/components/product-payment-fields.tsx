"use client";

import type { ProductInterestPayment } from "@bank-scanner/contracts/product-editor";
import { CrmSelect } from "./crm-select";
import "./product-payment-fields.css";

const currencies = [
  ["RUB", "Российский рубль (RUB)"],
  ["USD", "Доллар США (USD)"],
  ["EUR", "Евро (EUR)"],
  ["CNY", "Китайский юань (CNY)"],
  ["AED", "Дирхам ОАЭ (AED)"],
  ["CHF", "Швейцарский франк (CHF)"]
];
export function ProductCurrency({
  value,
  onChange,
  disabled
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const known = currencies.some(([code]) => code === value);
  return (
    <fieldset className="deposit-product-type product-payment-fields" disabled={disabled}>
      <legend>Валюта</legend>
      <div className="product-payment-body">
        <CrmSelect
          block
          aria-label="Валюта продукта"
          value={known ? value : "other"}
          onChange={(event) => onChange(event.target.value === "other" ? "" : event.target.value)}
        >
          {currencies.map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
          <option value="other">Другая валюта</option>
        </CrmSelect>
        {!known && (
          <label className="deposit-field">
            <span>Код валюты</span>
            <input
              type="text"
              maxLength={3}
              value={value}
              placeholder="Например, KZT"
              onChange={(event) =>
                onChange(event.target.value.toUpperCase().replace(/[^A-Z]/g, ""))
              }
            />
          </label>
        )}
      </div>
    </fieldset>
  );
}

export function ProductInterestFields({
  value,
  onChange,
  disabled
}: {
  value: ProductInterestPayment;
  onChange: (value: ProductInterestPayment) => void;
  disabled: boolean;
}) {
  return (
    <>
      <fieldset className="deposit-product-type product-payment-fields" disabled={disabled}>
        <legend>Когда выплачиваются проценты</legend>
        <div className="product-payment-body">
          <CrmSelect
            block
            aria-label="Когда выплачиваются проценты"
            value={value.frequency}
            onChange={(event) =>
              onChange({
                ...value,
                frequency: event.target.value as ProductInterestPayment["frequency"]
              })
            }
          >
            <option value="">Выберите периодичность</option>
            <option value="at_maturity">В конце срока</option>
            <option value="monthly">Ежемесячно</option>
            <option value="quarterly">Ежеквартально</option>
            <option value="annually">Ежегодно</option>
            <option value="daily">Ежедневно</option>
            <option value="custom">Свой вариант</option>
          </CrmSelect>
          <label className="deposit-field">
            <span>
              {value.frequency === "custom" ? "Описание выплаты" : "Уточнение (необязательно)"}
            </span>
            <textarea
              rows={2}
              maxLength={4000}
              value={value.frequencyDescription}
              placeholder="Например, в последний день каждого календарного месяца"
              onChange={(event) => onChange({ ...value, frequencyDescription: event.target.value })}
            />
          </label>
        </div>
      </fieldset>
      <fieldset className="deposit-product-type product-payment-fields" disabled={disabled}>
        <legend>Куда поступают проценты</legend>
        <div className="product-payment-body">
          <CrmSelect
            block
            aria-label="Куда поступают проценты"
            value={value.destination}
            onChange={(event) =>
              onChange({
                ...value,
                destination: event.target.value as ProductInterestPayment["destination"]
              })
            }
          >
            <option value="">Выберите способ зачисления</option>
            <option value="separate_account">На отдельный счёт</option>
            <option value="capitalize">Добавляются к сумме вклада или счёта (капитализация)</option>
            <option value="choice">На выбор клиента</option>
            <option value="custom">Свой вариант</option>
          </CrmSelect>
          <label className="deposit-field">
            <span>
              {value.destination === "custom" ? "Описание зачисления" : "Уточнение (необязательно)"}
            </span>
            <textarea
              rows={2}
              maxLength={4000}
              value={value.destinationDescription}
              placeholder="Например, на текущий счёт в этом же банке"
              onChange={(event) =>
                onChange({ ...value, destinationDescription: event.target.value })
              }
            />
          </label>
        </div>
      </fieldset>
    </>
  );
}
