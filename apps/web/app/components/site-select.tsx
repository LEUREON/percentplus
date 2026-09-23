"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

export interface SiteSelectOption {
  disabled?: boolean;
  label: string;
  value: string;
}

interface SiteSelectProps {
  align?: "end" | "start";
  ariaLabel: string;
  className?: string;
  defaultValue?: string;
  disabled?: boolean;
  form?: string;
  menuAriaLabel?: string;
  name?: string;
  autoSubmit?: boolean;
  onValueChange?: (value: string) => void;
  options: readonly SiteSelectOption[];
  value?: string;
}

export function SiteSelect({
  align = "start",
  ariaLabel,
  className,
  defaultValue,
  disabled = false,
  form,
  menuAriaLabel,
  name,
  autoSubmit = false,
  onValueChange,
  options,
  value
}: SiteSelectProps) {
  const fallbackValue = defaultValue ?? options[0]?.value ?? "";
  const [internalSelection, setInternalSelection] = useState(() => ({
    source: fallbackValue,
    value: fallbackValue
  }));
  const [isOpen, setIsOpen] = useState(false);
  const [opensUpward, setOpensUpward] = useState(false);
  const internalValue =
    internalSelection.source === fallbackValue ? internalSelection.value : fallbackValue;
  const selectedValue = value ?? internalValue;
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === selectedValue)
  );
  const [highlightedIndex, setHighlightedIndex] = useState(selectedIndex);
  const selectedOption = options[selectedIndex];
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const shouldFocusOptionRef = useRef(false);
  const listboxId = useId();

  useEffect(() => {
    if (!isOpen || !shouldFocusOptionRef.current) return;
    optionRefs.current[highlightedIndex]?.focus();
    shouldFocusOptionRef.current = false;
  }, [highlightedIndex, isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    function closeOnOutsideClick(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false);
    }

    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [isOpen]);

  function openMenu(index = selectedIndex, focusOption = false) {
    const triggerBounds = triggerRef.current?.getBoundingClientRect();
    const filterBounds = rootRef.current
      ?.closest<HTMLElement>(".catalog-top-filter__advanced")
      ?.getBoundingClientRect();
    const maxMenuHeight = filterBounds ? 172 : 366;
    const estimatedHeight = Math.min(maxMenuHeight, options.length * 42 + 16);
    const filterAvailableBelow =
      filterBounds && triggerBounds ? filterBounds.bottom - triggerBounds.bottom : Infinity;
    const availableBelow = triggerBounds
      ? Math.min(window.innerHeight - triggerBounds.bottom, filterAvailableBelow)
      : Infinity;
    const availableAbove = triggerBounds
      ? Math.min(triggerBounds.top, triggerBounds.top - (filterBounds?.top ?? 0))
      : 0;

    shouldFocusOptionRef.current = focusOption;
    setOpensUpward(availableBelow < estimatedHeight + 12 && availableAbove > availableBelow);
    setHighlightedIndex(index);
    setIsOpen(true);
  }

  function selectOption(nextValue: string) {
    if (value === undefined) {
      setInternalSelection({ source: fallbackValue, value: nextValue });
    }
    onValueChange?.(nextValue);
    setIsOpen(false);
    triggerRef.current?.focus();
    if (autoSubmit) {
      setTimeout(() => {
        const formEl = form ? document.getElementById(form) : rootRef.current?.closest('form');
        if (formEl instanceof HTMLFormElement) formEl.requestSubmit();
      }, 0);
    }
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      openMenu(event.key === "ArrowDown" ? selectedIndex : Math.max(0, options.length - 1), true);
    } else if (event.key === "Escape" && isOpen) {
      event.preventDefault();
      setIsOpen(false);
    }
  }

  function handleOptionKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex = index;

    if (event.key === "ArrowDown") nextIndex = (index + 1) % options.length;
    else if (event.key === "ArrowUp") nextIndex = (index - 1 + options.length) % options.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = options.length - 1;
    else if (event.key === "Escape" || event.key === "Tab") {
      setIsOpen(false);
      if (event.key === "Escape") {
        event.preventDefault();
        triggerRef.current?.focus();
      }
      return;
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const option = options[index];
      if (option && !option.disabled) selectOption(option.value);
      return;
    } else return;

    event.preventDefault();
    let attempts = 0;
    while (options[nextIndex]?.disabled && attempts < options.length) {
      nextIndex =
        event.key === "ArrowUp"
          ? (nextIndex - 1 + options.length) % options.length
          : (nextIndex + 1) % options.length;
      attempts += 1;
    }
    shouldFocusOptionRef.current = true;
    setHighlightedIndex(nextIndex);
  }

  const rootClassName = [
    "site-select",
    isOpen ? "site-select--open" : "",
    align === "end" ? "site-select--align-end" : "",
    opensUpward ? "site-select--up" : "",
    className ?? ""
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={rootClassName} ref={rootRef}>
      <button
        aria-controls={listboxId}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-label={`${ariaLabel}: ${selectedOption?.label ?? "Не выбрано"}`}
        className="site-select__trigger"
        disabled={disabled}
        onClick={() => (isOpen ? setIsOpen(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
        ref={triggerRef}
        type="button"
      >
        <span>{selectedOption?.label ?? "Не выбрано"}</span>
        <svg aria-hidden="true" viewBox="0 0 20 20">
          <path d="m5.5 7.75 4.5 4.5 4.5-4.5" />
        </svg>
      </button>

      {name ? (
        <input
          className="site-select__native"
          disabled={disabled}
          form={form}
          name={name}
          type="hidden"
          value={selectedValue}
        />
      ) : null}

      {isOpen ? (
        <div
          aria-label={menuAriaLabel ?? ariaLabel}
          className="site-select__menu"
          id={listboxId}
          role="listbox"
        >
          {options.map((option, index) => (
            <button
              aria-selected={option.value === selectedValue}
              className={`site-select__option${option.value === selectedValue ? " is-selected" : ""}`}
              disabled={option.disabled}
              id={`${listboxId}-option-${index}`}
              key={option.value}
              onClick={() => selectOption(option.value)}
              onKeyDown={(event) => handleOptionKeyDown(event, index)}
              ref={(element) => {
                optionRefs.current[index] = element;
              }}
              role="option"
              type="button"
            >
              <span>{option.label}</span>
              {option.value === selectedValue ? (
                <svg aria-hidden="true" className="site-select__check" viewBox="0 0 20 20">
                  <path d="m5.25 10.25 3.1 3.1 6.4-7.1" />
                </svg>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
