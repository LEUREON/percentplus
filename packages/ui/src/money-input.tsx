"use client";

import { useLayoutEffect, useRef, useState, type InputHTMLAttributes } from "react";

export function formatMoneyInput(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  const raw = String(value).replace(/\s/g, "");
  const [whole = "", separator] = raw.split(/([.,])/);
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + (separator ? raw.slice(whole.length) : "");
}

type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "defaultValue" | "onChange" | "type" | "maxLength"
> & {
  value: string | number | null | undefined;
  onValueChange: (raw: string) => void;
  allowDecimals?: boolean;
  maxDigits?: number;
};

function caretPosition(text: string, characters: number) {
  let position = 0,
    count = 0;
  while (position < text.length && count < characters) {
    if (text[position] !== " ") count++;
    position++;
  }
  while (text[position] === " ") position++;
  return position;
}

/** Grouping is visual; callbacks and named form fields receive the ungrouped amount. */
export function MoneyInput({
  value,
  onValueChange,
  allowDecimals = false,
  maxDigits = 16,
  name,
  min,
  max,
  step,
  onKeyDown,
  ...props
}: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [selection, setSelection] = useState<{ start: number; end: number } | null>(null);
  const text = formatMoneyInput(value);
  const rawValue = String(value ?? "")
    .replace(/\s/g, "")
    .replace(",", ".");
  useLayoutEffect(() => {
    const field = input.current;
    if (!field) return;
    const amount = Number(rawValue);
    field.setCustomValidity(
      rawValue !== "" && min !== undefined && amount < Number(min)
        ? `Введите сумму не меньше ${formatMoneyInput(min)}.`
        : rawValue !== "" && max !== undefined && amount > Number(max)
          ? `Введите сумму не больше ${formatMoneyInput(max)}.`
          : rawValue !== "" &&
              step !== undefined &&
              step !== "any" &&
              Number(step) > 0 &&
              Math.abs(
                (amount - Number(min ?? 0)) / Number(step) -
                  Math.round((amount - Number(min ?? 0)) / Number(step))
              ) > 1e-7
            ? `Введите сумму с шагом ${formatMoneyInput(step)}.`
            : ""
    );
    if (selection && document.activeElement === field)
      field.setSelectionRange(
        caretPosition(text, selection.start),
        caretPosition(text, selection.end)
      );
  }, [text, rawValue, min, max, step, selection]);

  function edit(proposed: string, start: number, end = start) {
    const raw = proposed.replace(/\s/g, "");
    const valid = allowDecimals ? /^\d*(?:[.,]\d*)?$/.test(raw) : /^\d*$/.test(raw);
    const whole = raw.split(/[.,]/)[0] ?? "";
    if (!valid || whole.length > maxDigits || Number(whole) > Number.MAX_SAFE_INTEGER) {
      if (input.current) input.current.value = text;
      return;
    }
    const normalized = raw.replace(/^0+(?=\d)/, "");
    const before = (position: number) =>
      proposed
        .slice(0, position)
        .replace(/\s/g, "")
        .replace(/^0+(?=\d)/, "").length;
    if (input.current) input.current.value = formatMoneyInput(normalized);
    onValueChange(normalized);
    setSelection({ start: before(start), end: before(end) });
  }
  return (
    <>
      {name ? <input type="hidden" name={name} value={rawValue} disabled={props.disabled} /> : null}
      <input
        {...props}
        ref={input}
        type="text"
        data-money-name={name}
        inputMode={allowDecimals ? "decimal" : "numeric"}
        pattern={allowDecimals ? "[0-9 ]*([.,][0-9]*)?" : "[0-9 ]*"}
        value={text}
        onChange={(event) =>
          edit(
            event.currentTarget.value,
            event.currentTarget.selectionStart ?? event.currentTarget.value.length,
            event.currentTarget.selectionEnd ?? event.currentTarget.value.length
          )
        }
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (
            event.defaultPrevented ||
            event.ctrlKey ||
            event.metaKey ||
            event.altKey ||
            props.readOnly
          )
            return;
          const field = event.currentTarget,
            position = field.selectionStart ?? 0;
          if (position !== field.selectionEnd) return;
          const index =
            event.key === "Backspace" && field.value[position - 1] === " "
              ? position - 2
              : event.key === "Delete" && field.value[position] === " "
                ? position + 1
                : -1;
          if (index < 0) return;
          event.preventDefault();
          edit(
            field.value.slice(0, index) + field.value.slice(index + 1),
            event.key === "Backspace" ? index : position
          );
        }}
      />
    </>
  );
}
