"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { CrmBank } from "@bank-scanner/contracts/crm-catalog";
import "./product-bank-picker.css";

function BankLogo({ bank }: { bank: CrmBank }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="product-bank-logo" aria-hidden="true">
      {bank.logoUrl && !failed ? (
        // Editorial bank logos use the same sources as the bank catalogue.
        <img src={bank.logoUrl} alt="" onError={() => setFailed(true)} />
      ) : (
        <span>{bank.name.slice(0, 2).toUpperCase()}</span>
      )}
    </span>
  );
}

const normalize = (text: string) =>
  text
    .toLocaleLowerCase("ru")
    .replace(/ё/g, "е")
    .replace(/[\s\-–—]+/g, "");

export function ProductBankPicker({
  banks,
  value,
  disabled,
  onChange
}: {
  banks: CrmBank[];
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const selected = banks.find((bank) => bank.publicId === value);
  const matches = banks
    .filter((bank) => bank.status === "active" || bank.publicId === value)
    .filter((bank) =>
      normalize([bank.name, bank.shortName, bank.legalName].filter(Boolean).join(" ")).includes(
        normalize(query)
      )
    )
    .sort((a, b) => a.name.localeCompare(b.name, "ru"));

  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  useEffect(() => {
    if (open)
      document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, id, open]);

  const choose = (bank: CrmBank) => {
    onChange(bank.publicId);
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <div
      className="product-bank-picker deposit-field"
      ref={root}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <span id={`${id}-label`}>Банк</span>
      <button
        className="product-bank-trigger"
        type="button"
        ref={trigger}
        disabled={disabled}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-haspopup="listbox"
        onClick={() => {
          setQuery("");
          setActive(0);
          setOpen(!open);
        }}
      >
        {selected ? (
          <BankLogo key={`${selected.publicId}-${selected.logoUrl}`} bank={selected} />
        ) : (
          <span className="product-bank-logo product-bank-placeholder" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="m3 9 9-5 9 5H3Zm2 2v7m7-7v7m7-7v7M3 21h18M3 18h18" />
            </svg>
          </span>
        )}
        <span id={`${id}-value`}>{selected?.name ?? "Выберите банк"}</span>
        <svg
          className="product-bank-chevron"
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        >
          <path d="m5 7 5 5 5-5" />
        </svg>
      </button>
      {open && (
        <div className="product-bank-dropdown">
          <div className="product-bank-search">
            <input
              ref={search}
              role="combobox"
              aria-label="Поиск по банкам"
              aria-autocomplete="list"
              aria-expanded="true"
              aria-controls={`${id}-list`}
              aria-activedescendant={matches[active] ? `${id}-option-${active}` : undefined}
              placeholder="Найти банк по названию"
              autoComplete="off"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  setOpen(false);
                  trigger.current?.focus();
                } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  setActive((current) =>
                    Math.max(
                      0,
                      Math.min(matches.length - 1, current + (event.key === "ArrowDown" ? 1 : -1))
                    )
                  );
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  if (matches[active]) choose(matches[active]);
                }
              }}
            />
          </div>
          <div className="product-bank-options" role="listbox" aria-label="Банки" id={`${id}-list`}>
            {matches.map((bank, index) => (
              <button
                type="button"
                role="option"
                key={bank.publicId}
                id={`${id}-option-${index}`}
                aria-selected={bank.publicId === value}
                className={`product-bank-option${active === index ? " is-active" : ""}`}
                tabIndex={-1}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(bank)}
              >
                <BankLogo bank={bank} />
                <span>{bank.name}</span>
                {bank.publicId === value && (
                  <span className="product-bank-check" aria-hidden="true">
                    ✓
                  </span>
                )}
              </button>
            ))}
          </div>
          {!matches.length && (
            <p className="product-bank-empty" role="status">
              Банк не найден. Попробуйте другое название.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
