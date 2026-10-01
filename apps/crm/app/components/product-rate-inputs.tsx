"use client";
import { useState } from "react";
import { parseRatePercent, parseWholeAmount } from "../lib/product-rate-rows";
export function WholeNumberInput({
  label,
  value,
  onChange,
  placeholder
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  placeholder: string;
}) {
  return (
    <input
      aria-label={label}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      maxLength={16}
      placeholder={placeholder}
      value={value ?? ""}
      onChange={(event) => {
        const amount = parseWholeAmount(event.target.value);
        if (amount !== undefined) onChange(amount);
      }}
    />
  );
}

export function PercentInput({
  label,
  value,
  onChange
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  const [input, setInput] = useState({
    value,
    text: value === null ? "" : String(value).replace(".", ",")
  });
  const text =
    input.value === value ? input.text : value === null ? "" : String(value).replace(".", ",");
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={label}
      placeholder="15,5"
      maxLength={8}
      value={text}
      onChange={(event) => {
        const raw = event.target.value;
        const value = parseRatePercent(raw);
        if (value === undefined) return;
        setInput({ value, text: raw });
        onChange(value);
      }}
      onBlur={() => {
        const value = parseRatePercent(text);
        if (value !== null && value !== undefined)
          setInput({ value, text: String(value).replace(".", ",") });
      }}
    />
  );
}
