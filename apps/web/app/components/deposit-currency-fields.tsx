"use client";

import { useState } from "react";

import { SiteSelect } from "./site-select";

const currencySymbols = {
  CHF: "₣",
  CNY: "¥",
  EUR: "€",
  RUB: "₽",
  USD: "$"
} as const;

type CurrencyCode = keyof typeof currencySymbols;

const currencyOptions = [
  { label: "₽ Российский рубль", value: "RUB" },
  { label: "$ Доллар США", value: "USD" },
  { label: "€ Евро", value: "EUR" },
  { label: "¥ Китайский юань", value: "CNY" },
  { label: "₣ Швейцарский франк", value: "CHF" }
] as const;

function formatAmount(value: number): string {
  return new Intl.NumberFormat("ru-RU").format(value);
}

export function DepositCurrencyFields({
  amount,
  currency
}: {
  amount: string;
  currency: CurrencyCode;
}) {
  const [selectedCurrency, setSelectedCurrency] = useState(currency);
  const [amountValue, setAmountValue] = useState(() => Number(amount) || 500_000);
  const [amountInput, setAmountInput] = useState(() => formatAmount(Number(amount) || 500_000));

  return (
    <>
      <label className="catalog-filter-control catalog-top-filter__amount">
        <span>Сумма размещения</span>
        <span className="catalog-filter-input">
          <input name="amount" type="hidden" value={amountValue} />
          <input
            aria-label="Сумма размещения"
            inputMode="numeric"
            onChange={(e) => {
              const raw = e.target.value.replace(/\D/g, "");
              setAmountInput(raw.length > 0 ? formatAmount(Number(raw)) : "");
              setAmountValue(Number(raw) || 0);
            }}
            type="text"
            value={amountInput}
          />
          <i>{currencySymbols[selectedCurrency]}</i>
        </span>
      </label>
      <div className="catalog-filter-control catalog-top-filter__currency">
        <span>Валюта</span>
        <SiteSelect
          ariaLabel="Валюта"
          name="currency"
          onValueChange={(nextValue) => setSelectedCurrency(nextValue as CurrencyCode)}
          options={currencyOptions}
          value={selectedCurrency}
        />
      </div>
    </>
  );
}
