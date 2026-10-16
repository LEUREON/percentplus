"use client";

import { MoneyInput } from "@bank-scanner/ui/money-input";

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

export function DepositCurrencyFields({
  amount,
  currency
}: {
  amount: string;
  currency: CurrencyCode;
}) {
  const [selectedCurrency, setSelectedCurrency] = useState(currency);
  const [amountValue, setAmountValue] = useState(() => Number(amount) || 500_000);

  return (
    <>
      <label className="catalog-filter-control catalog-top-filter__amount">
        <span>Сумма размещения</span>
        <span className="catalog-filter-input">
          <MoneyInput
            name="amount"
            aria-label="Сумма размещения"
            inputMode="numeric"
            onValueChange={(raw) => setAmountValue(Number(raw))}
            value={amountValue || ""}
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
