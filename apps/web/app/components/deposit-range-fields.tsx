"use client";

import { useState } from "react";

import { SiteSelect } from "./site-select";

const termOptions = [
  { label: "1 месяц", value: "30" },
  { label: "3 месяца", value: "90" },
  { label: "6 месяцев", value: "181" },
  { label: "1 год", value: "365" },
  { label: "2 года", value: "730" },
  { label: "3 года", value: "1095" },
  { label: "5 лет", value: "1825" }
] as const;

const selectableTermOptions = [
  { label: "Любой срок", value: "" },
  ...termOptions,
  { label: "Свой срок", value: "custom" }
] as const;

export function DepositTermField({ days }: { days: string }) {
  const preset = days === "" || termOptions.some((option) => option.value === days);
  const [selection, setSelection] = useState(preset ? days : "custom");
  const [customMonths, setCustomMonths] = useState(
    preset ? "12" : String(Math.max(1, Math.round((Number(days) || 365) / 30.4)))
  );
  const submittedDays =
    selection === "custom"
      ? customMonths.length === 0
        ? ""
        : String(Math.max(1, Math.round(Number(customMonths) * 30.4)))
      : selection;

  return (
    <div className={`catalog-term-field ${selection === "custom" ? "is-custom" : ""}`}>
      <SiteSelect
        ariaLabel="Срок вклада"
        menuAriaLabel="Варианты срока вклада"
        onValueChange={setSelection}
        options={selectableTermOptions}
        value={selection}
      />
      {selection === "custom" ? (
        <label className="catalog-filter-input catalog-term-field__custom">
          <input
            aria-label="Свой срок в месяцах"
            inputMode="numeric"
            max="1200"
            min="1"
            onChange={(event) => setCustomMonths(event.target.value)}
            required
            type="number"
            value={customMonths}
          />
          <i>мес.</i>
        </label>
      ) : null}
      <input name="termDays" type="hidden" value={submittedDays} />
    </div>
  );
}

export function DepositTermRange({ from, to }: { from: string; to: string }) {
  const [fromValue, setFromValue] = useState(from);
  const [toValue, setToValue] = useState(to);

  function changeFrom(value: string) {
    setFromValue(value);
    if (Number(value) > Number(toValue)) setToValue(value);
  }

  function changeTo(value: string) {
    setToValue(value);
    if (Number(value) < Number(fromValue)) setFromValue(value);
  }

  return (
    <div className="catalog-range-fields">
      <label>
        <span>От</span>
        <SiteSelect
          ariaLabel="Срок от"
          name="termFromDays"
          onValueChange={changeFrom}
          options={termOptions}
          value={fromValue}
        />
      </label>
      <i aria-hidden="true">—</i>
      <label>
        <span>До</span>
        <SiteSelect
          ariaLabel="Срок до"
          name="termToDays"
          onValueChange={changeTo}
          options={termOptions}
          value={toValue}
        />
      </label>
    </div>
  );
}

export function DepositRateRange({ from, to }: { from: string; to: string }) {
  const [fromValue, setFromValue] = useState(from);
  const [toValue, setToValue] = useState(to);

  function changeFrom(value: string) {
    setFromValue(value);
    if (value.length > 0 && toValue.length > 0 && Number(value) > Number(toValue)) {
      setToValue(value);
    }
  }

  function changeTo(value: string) {
    setToValue(value);
    if (value.length > 0 && fromValue.length > 0 && Number(value) < Number(fromValue)) {
      setFromValue(value);
    }
  }

  return (
    <div className="catalog-range-fields catalog-range-fields--rate">
      <label>
        <span>От</span>
        <span className="catalog-filter-input">
          <input
            aria-label="Ставка от"
            inputMode="decimal"
            max="100"
            min="0"
            name="rateFrom"
            onChange={(event) => changeFrom(event.target.value)}
            placeholder="0"
            step="0.1"
            type="number"
            value={fromValue}
          />
          <i>%</i>
        </span>
      </label>
      <i aria-hidden="true">—</i>
      <label>
        <span>До</span>
        <span className="catalog-filter-input">
          <input
            aria-label="Ставка до"
            inputMode="decimal"
            max="100"
            min="0"
            name="rateTo"
            onChange={(event) => changeTo(event.target.value)}
            placeholder="100"
            step="0.1"
            type="number"
            value={toValue}
          />
          <i>%</i>
        </span>
      </label>
    </div>
  );
}
