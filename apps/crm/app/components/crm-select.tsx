"use client";

import React, {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode
} from "react";
import "./crm-select.css";

export interface CrmSelectOption {
  value: string;
  label: ReactNode;
  disabled?: boolean;
}

export type CrmSelectChangeEvent = {
  target: { value: string; name?: string };
  currentTarget: { value: string; name?: string };
  value: string;
};

export interface CrmSelectProps {
  value?: string;
  defaultValue?: string;
  onChange?: (event: CrmSelectChangeEvent) => void;
  onValueChange?: (value: string) => void;
  options?: readonly CrmSelectOption[];
  children?: ReactNode;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  style?: CSSProperties;
  triggerStyle?: CSSProperties;
  variant?: "default" | "filter" | "compact";
  name?: string;
  id?: string;
  align?: "start" | "end";
  searchable?: boolean;
  block?: boolean;
  "aria-label"?: string;
  ariaLabel?: string;
}

function extractOptionsFromChildren(children: ReactNode): CrmSelectOption[] {
  const result: CrmSelectOption[] = [];

  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;

    const props = child.props as Record<string, unknown> | undefined;
    if (child.type === "option" || (props && "value" in props)) {
      result.push({
        value: String(props?.value ?? ""),
        label: (props?.children as ReactNode) ?? String(props?.value ?? ""),
        disabled: Boolean(props?.disabled)
      });
    } else if (props && props.children) {
      result.push(...extractOptionsFromChildren(props.children as ReactNode));
    }
  });

  return result;
}

export function CrmSelect({
  value,
  defaultValue,
  onChange,
  onValueChange,
  options,
  children,
  placeholder = "Выберите значение",
  disabled = false,
  className,
  style,
  triggerStyle,
  variant = "default",
  name,
  id: customId,
  align = "start",
  searchable,
  block = false,
  "aria-label": ariaLabelProp,
  ariaLabel
}: CrmSelectProps) {
  const generatedId = useId();
  const id = customId ?? generatedId;
  const listboxId = `${id}-listbox`;

  const parsedOptions = useMemo<CrmSelectOption[]>(() => {
    if (options && options.length > 0) return options as CrmSelectOption[];
    if (children) return extractOptionsFromChildren(children);
    return [];
  }, [options, children]);

  const isControlled = value !== undefined;
  const initialValue = defaultValue ?? parsedOptions[0]?.value ?? "";
  const [internalValue, setInternalValue] = useState<string>(initialValue);
  const selectedValue = isControlled ? value : internalValue;

  const [isOpen, setIsOpen] = useState(false);
  const [opensUpward, setOpensUpward] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const optionsListRef = useRef<HTMLDivElement>(null);

  // Automatically show search when options count > 8, unless explicitly disabled
  const shouldShowSearch =
    searchable === true || (searchable !== false && parsedOptions.length > 8);

  const filteredOptions = useMemo(() => {
    if (!shouldShowSearch || !searchQuery.trim()) return parsedOptions;
    const q = searchQuery.toLowerCase().trim();
    return parsedOptions.filter((opt) => {
      const text = typeof opt.label === "string" ? opt.label : String(opt.value);
      return text.toLowerCase().includes(q);
    });
  }, [parsedOptions, searchQuery, shouldShowSearch]);

  const selectedIndex = useMemo(() => {
    return filteredOptions.findIndex((opt) => opt.value === selectedValue);
  }, [filteredOptions, selectedValue]);

  const selectedOption = useMemo(() => {
    return parsedOptions.find((opt) => opt.value === selectedValue);
  }, [parsedOptions, selectedValue]);

  // Handle position checking when opening
  useEffect(() => {
    if (!isOpen) return;

    const triggerRect = triggerRef.current?.getBoundingClientRect();
    if (triggerRect) {
      const spaceBelow = window.innerHeight - triggerRect.bottom;
      const spaceAbove = triggerRect.top;
      const estimatedHeight = Math.min(340, parsedOptions.length * 40 + (shouldShowSearch ? 52 : 12));
      setOpensUpward(spaceBelow < estimatedHeight + 16 && spaceAbove > spaceBelow);
    }

    setHighlightedIndex(selectedIndex >= 0 ? selectedIndex : 0);

    if (shouldShowSearch) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 20);
    }
  }, [isOpen, selectedIndex, parsedOptions.length, shouldShowSearch]);

  // Scroll active option into view
  useEffect(() => {
    if (!isOpen || highlightedIndex < 0) return;
    const optionEl = document.getElementById(`${listboxId}-opt-${highlightedIndex}`);
    if (optionEl) {
      optionEl.scrollIntoView({ block: "nearest" });
    }
  }, [highlightedIndex, isOpen, listboxId]);

  // Click outside listener
  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDown(e: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setSearchQuery("");
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isOpen]);

  function handleSelect(nextValue: string) {
    if (!isControlled) {
      setInternalValue(nextValue);
    }

    onValueChange?.(nextValue);

    if (onChange) {
      const event: CrmSelectChangeEvent = {
        target: { value: nextValue, ...(name ? { name } : {}) },
        currentTarget: { value: nextValue, ...(name ? { name } : {}) },
        value: nextValue
      };
      onChange(event);
    }

    setIsOpen(false);
    setSearchQuery("");
    triggerRef.current?.focus();
  }

  function handleTriggerKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setIsOpen(true);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setIsOpen((prev) => !prev);
    } else if (e.key === "Escape" && isOpen) {
      e.preventDefault();
      setIsOpen(false);
      setSearchQuery("");
    }
  }

  function handleListKeyDown(e: KeyboardEvent<HTMLDivElement | HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        let next = (prev + 1) % filteredOptions.length;
        let count = 0;
        while (filteredOptions[next]?.disabled && count < filteredOptions.length) {
          next = (next + 1) % filteredOptions.length;
          count++;
        }
        return next;
      });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) => {
        let next = (prev - 1 + filteredOptions.length) % filteredOptions.length;
        let count = 0;
        while (filteredOptions[next]?.disabled && count < filteredOptions.length) {
          next = (next - 1 + filteredOptions.length) % filteredOptions.length;
          count++;
        }
        return next;
      });
    } else if (e.key === "Enter") {
      e.preventDefault();
      const targetOption = filteredOptions[highlightedIndex];
      if (targetOption && !targetOption.disabled) {
        handleSelect(targetOption.value);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      setIsOpen(false);
      setSearchQuery("");
      triggerRef.current?.focus();
    } else if (e.key === "Tab") {
      setIsOpen(false);
      setSearchQuery("");
    }
  }

  const effectiveAriaLabel = ariaLabelProp ?? ariaLabel;
  const labelToDisplay = selectedOption?.label ?? placeholder;

  return (
    <div
      ref={rootRef}
      className={`crm-select crm-select--variant-${variant}${isOpen ? " crm-select--open" : ""}${
        opensUpward ? " crm-select--up" : ""
      }${align === "end" ? " crm-select--align-end" : ""}${block ? " crm-select--block" : ""}${
        className ? ` ${className}` : ""
      }`}
      style={style}
    >
      <button
        ref={triggerRef}
        type="button"
        id={id}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-label={
          effectiveAriaLabel
            ? `${effectiveAriaLabel}: ${typeof labelToDisplay === "string" ? labelToDisplay : ""}`
            : undefined
        }
        className="crm-select__trigger"
        style={triggerStyle}
        onClick={() => {
          if (!disabled) setIsOpen((prev) => !prev);
        }}
        onKeyDown={handleTriggerKeyDown}
      >
        <span
          className={`crm-select__value${
            !selectedOption && placeholder ? " crm-select__value--placeholder" : ""
          }`}
        >
          {labelToDisplay}
        </span>
        <svg
          className="crm-select__chevron"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m5 7.5 5 5 5-5" />
        </svg>
      </button>

      {/* Hidden input for HTML form submissions */}
      {name ? (
        <input
          type="hidden"
          name={name}
          value={selectedValue ?? ""}
          className="crm-select__native-hidden"
        />
      ) : null}

      {/* Styled Dropdown Window */}
      {isOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={effectiveAriaLabel}
          className="crm-select__dropdown"
          onKeyDown={handleListKeyDown}
        >
          {shouldShowSearch && (
            <div className="crm-select__search-box">
              <svg
                className="crm-select__search-icon"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="9" cy="9" r="6" />
                <path d="m13.5 13.5 4 4" />
              </svg>
              <input
                ref={searchInputRef}
                type="search"
                className="crm-select__search-input"
                placeholder="Поиск..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setHighlightedIndex(0);
                }}
                onKeyDown={handleListKeyDown}
              />
            </div>
          )}

          <div ref={optionsListRef} className="crm-select__options">
            {filteredOptions.length === 0 ? (
              <p className="crm-select__empty" role="status">
                Ничего не найдено
              </p>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.value === selectedValue;
                const isHighlighted = idx === highlightedIndex;

                return (
                  <button
                    key={`${opt.value}-${idx}`}
                    id={`${listboxId}-opt-${idx}`}
                    type="button"
                    role="option"
                    disabled={opt.disabled}
                    aria-selected={isSelected}
                    className={`crm-select__option${isSelected ? " is-selected" : ""}${
                      isHighlighted ? " is-highlighted" : ""
                    }`}
                    onClick={() => handleSelect(opt.value)}
                    onMouseEnter={() => setHighlightedIndex(idx)}
                  >
                    <span className="crm-select__option-label">{opt.label}</span>
                    {isSelected && (
                      <svg
                        className="crm-select__check"
                        viewBox="0 0 20 20"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="m4.5 10 3.5 3.5 7.5-8" />
                      </svg>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
