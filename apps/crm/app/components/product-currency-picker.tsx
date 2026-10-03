"use client";

import { useId, useState } from "react";
import { CrmSelect } from "./crm-select";
import styles from "./product-currency-picker.module.css";

const currencies = [
  ["RUB", "Российский рубль"],
  ["USD", "Доллар США"],
  ["EUR", "Евро"],
  ["CNY", "Китайский юань"],
  ["AED", "Дирхам ОАЭ"],
  ["BYN", "Белорусский рубль"],
  ["KZT", "Казахстанский тенге"],
  ["GBP", "Фунт стерлингов"],
  ["CHF", "Швейцарский франк"]
] as const;

export function ProductCurrencyPicker({ value, onChange }: {
  value: string;
  onChange: (code: string) => void;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  function applyCurrency() {
    const normalized = code.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(normalized)) {
      setError("Введите код из трёх латинских букв, например JPY.");
      return;
    }
    onChange(normalized);
    setExpanded(false);
    setError("");
  }

  return (
    <div className={styles.field}>
      <div className={styles.heading}>
        <label htmlFor={id}>Валюта</label>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={`${id}-custom`}
          onClick={() => { setExpanded(!expanded); setCode(""); setError(""); }}
        >
          + Другая валюта
        </button>
      </div>
      <CrmSelect id={id} block value={value} onChange={(event) => {
        onChange(event.target.value);
        setExpanded(false);
        setError("");
      }}>
        {currencies.map(([currency, name]) => (
          <option key={currency} value={currency}>{name} ({currency})</option>
        ))}
        {!currencies.some(([currency]) => currency === value) && (
          <option value={value}>{value}</option>
        )}
      </CrmSelect>
      {expanded && (
        <div className={styles.custom} id={`${id}-custom`}>
          <label htmlFor={`${id}-code`}>Код валюты</label>
          <div className={styles.controls}>
            <input
              id={`${id}-code`}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              maxLength={3}
              placeholder="Например, JPY"
              value={code}
              aria-invalid={!!error}
              aria-describedby={`${id}-hint`}
              onChange={(event) => { setCode(event.target.value.toUpperCase()); setError(""); }}
              onKeyDown={(event) => {
                if (event.key === "Enter") { event.preventDefault(); applyCurrency(); }
                if (event.key === "Escape") { event.preventDefault(); setExpanded(false); }
              }}
            />
            <button type="button" onClick={applyCurrency}>Выбрать</button>
            <button type="button" onClick={() => setExpanded(false)}>Отмена</button>
          </div>
          <p id={`${id}-hint`} role={error ? "alert" : undefined}>
            {error || "Укажите трёхбуквенный код валюты ISO 4217."}
          </p>
        </div>
      )}
      <p className={styles.hint}>Одна валюта для всех сумм и ставок этой карточки. Суммы не пересчитываются автоматически.</p>
    </div>
  );
}
