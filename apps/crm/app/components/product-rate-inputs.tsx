"use client";
import { useState } from "react";
import { MoneyInput } from "@bank-scanner/ui/money-input";
import {
  parseCbrOffset,
  parseMoneyAmount,
  parseRatePercent,
  parseWholeAmount
} from "../lib/product-rate-rows";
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

export function AmountInput({
  label,
  value,
  onChange,
  placeholder,
  disabled
}: Parameters<typeof WholeNumberInput>[0] & { disabled?: boolean }) {
  const [input, setInput] = useState({ value, text: value === null ? "" : String(value) });
  const text = input.value === value ? input.text : value === null ? "" : String(value);
  return (
    <MoneyInput
      aria-label={label}
      allowDecimals
      value={text}
      placeholder={placeholder}
      disabled={disabled}
      onValueChange={(raw) => {
        const amount = parseMoneyAmount(raw);
        if (amount === undefined) return;
        setInput({ value: amount, text: raw });
        onChange(amount);
      }}
      onBlur={() => {
        const amount = parseMoneyAmount(text);
        if (amount !== undefined)
          setInput({ value: amount, text: amount === null ? "" : String(amount) });
      }}
    />
  );
}

export function PercentInput({
  label,
  value,
  onChange,
  placeholder = "15,5"
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  placeholder?: string;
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
      placeholder={placeholder}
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

export function CbrOffsetInput({
  label,
  value,
  onChange,
  placeholder = "-3 или +1"
}: {
  label: string;
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  placeholder?: string;
}) {
  const [input, setInput] = useState({
    value: value ?? null,
    text:
      value === null || value === undefined
        ? ""
        : value > 0
          ? `+${String(value).replace(".", ",")}`
          : String(value).replace(".", ",")
  });
  const text =
    input.value === (value ?? null)
      ? input.text
      : value === null || value === undefined
        ? ""
        : value > 0
          ? `+${String(value).replace(".", ",")}`
          : String(value).replace(".", ",");
  return (
    <input
      type="text"
      inputMode="text"
      aria-label={label}
      placeholder={placeholder}
      maxLength={8}
      value={text}
      onChange={(event) => {
        const raw = event.target.value;
        if (raw === "-" || raw === "+") {
          setInput({ value: null, text: raw });
          return;
        }
        const val = parseCbrOffset(raw);
        if (val === undefined && raw !== "") return;
        setInput({ value: val ?? null, text: raw });
        onChange(val ?? null);
      }}
      onBlur={() => {
        const val = parseCbrOffset(text);
        if (val !== null && val !== undefined) {
          const formatted =
            val > 0 ? `+${String(val).replace(".", ",")}` : String(val).replace(".", ",");
          setInput({ value: val, text: formatted });
        }
      }}
    />
  );
}
