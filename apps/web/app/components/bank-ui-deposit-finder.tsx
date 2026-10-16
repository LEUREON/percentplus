"use client";

import { MoneyInput } from "@bank-scanner/ui/money-input";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type FormEvent,
  type ReactNode,
  type SetStateAction
} from "react";
import { useRouter } from "next/navigation";

import { BankMark } from "./bank-mark";
import { SiteSelect } from "./site-select";
import { SystemIcon, type SystemIconName } from "./system-icon";
import { matchesBankSearch } from "../../lib/bank-aliases";
import { PREMIUM_DEPOSIT_THRESHOLD } from "../../lib/premium-deposit";

const FEATURE_FILTERS = [
  {
    id: "replenishment",
    icon: "plus",
    label: "Пополнение",
    description: "Можно увеличить сумму после открытия"
  },
  {
    id: "partialWithdrawal",
    icon: "cashOut",
    label: "Частичное снятие",
    description: "Доступ к части денег без закрытия"
  },
  {
    id: "capitalization",
    icon: "chart",
    label: "Капитализация",
    description: "Проценты прибавляются к сумме вклада"
  },
  {
    id: "autoRenewal",
    icon: "refresh",
    label: "Автопродление",
    description: "Вклад может продлиться автоматически"
  }
] as const satisfies ReadonlyArray<{
  description: string;
  icon: SystemIconName;
  id: FeatureId;
  label: string;
}>;

const AUDIENCE_FILTERS = [
  {
    id: "nonResident",
    icon: "user",
    label: "Нерезидентам",
    description: "Без требования российского резидентства"
  },
  {
    id: "premium",
    icon: "star",
    label: "Премиум-клиентам",
    description: "Специальные ставки для Premium-клиентов"
  },
  {
    id: "salary",
    icon: "wallet",
    label: "Зарплатным клиентам",
    description: "Ставки для участников зарплатных проектов"
  },
  {
    id: "pension",
    icon: "calendar",
    label: "Получающим пенсию в банке",
    description: "Ставки при зачислении пенсии в выбранный банк"
  }
] as const satisfies ReadonlyArray<{
  description: string;
  icon: SystemIconName;
  id: AudienceId;
  label: string;
}>;

const OPENING_OPTIONS = [
  { value: "", label: "Онлайн или в отделении" },
  { value: "online", label: "Только онлайн" },
  { value: "branch", label: "Только в отделении" }
] as const;

const PRODUCT_OPTIONS = [
  { value: "", label: "Все продукты" },
  { value: "deposit", label: "Вклады" },
  { value: "savings_account", label: "Накопительные счета" }
] as const;

const SORT_VALUES = ["rate_desc", "income_desc", "rate_asc", "amount_asc", "term_asc"] as const;

const TERM_MONTH_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
const TERM_YEAR_OPTIONS = [12, 24, 36, 60] as const;

const MANAGED_FILTER_KEYS = [
  "accrualBalance",
  "amount",
  "autoRenewal",
  "bank",
  "capitalization",
  "currency",
  "earlyTerminationRule",
  "interestPaymentFrequency",
  "nonResident",
  "openingChannel",
  "partialWithdrawal",
  "pension",
  "premium",
  "productType",
  "rateFrom",
  "rateTo",
  "replenishment",
  "salary",
  "termDays",
  "termFromDays",
  "termToDays"
] as const;

type AudienceId = "nonResident" | "pension" | "premium" | "salary";
type FeatureId = "autoRenewal" | "capitalization" | "partialWithdrawal" | "replenishment";
type OpeningMode = (typeof OPENING_OPTIONS)[number]["value"];
type ProductType = "" | "deposit" | "savings_account";
type TermMode = "any" | "exact" | "range";

interface FinderBank {
  logoUrl: string | null;
  name: string;
  publicId: string;
  shortName: string | null;
  slug: string;
}

interface FinderCurrency {
  label: string;
  symbol: string;
  value: string;
}

interface BankUiDepositFinderProps {
  amount: string;
  banks: FinderBank[];
  currencies: FinderCurrency[];
  currency: string;
  initialAudiences: Record<AudienceId, boolean>;
  initialFeatures: Record<FeatureId, boolean>;
  initialAccrualBalance?: "" | "daily" | "minimum_monthly" | "principal";
  initialOpeningMode: string;
  initialProduct: ProductType;
  initialRateFrom: string;
  initialRateTo: string;
  initialSelectedBanks: string[];
  initialTermDays: string;
  initialTermFromDays: string;
  initialTermToDays: string;
  resultCount: number | null;
}

interface PrimaryFilterOverrides {
  amountValue?: number;
  currencyValue?: string;
  exactTermMonths?: number[];
  product?: ProductType;
  rangeFromMonths?: number;
  rangeToMonths?: number;
  termMode?: TermMode;
}

function useDismissiblePopover<T extends HTMLElement>(
  isOpen: boolean,
  setIsOpen: Dispatch<SetStateAction<boolean>>
) {
  const rootRef = useRef<T>(null);

  useEffect(() => {
    if (!isOpen) return;

    function dismissOnPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false);
    }

    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setIsOpen(false);
    }

    document.addEventListener("pointerdown", dismissOnPointerDown);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOnPointerDown);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, [isOpen, setIsOpen]);

  return rootRef;
}

function CurrencyPicker({
  currencies,
  onChange,
  value
}: {
  currencies: FinderCurrency[];
  onChange: (currency: string) => void;
  value: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useDismissiblePopover<HTMLSpanElement>(isOpen, setIsOpen);
  const selectedCurrency = currencies.find((item) => item.value === value) ?? currencies[0];

  if (selectedCurrency === undefined) return null;

  return (
    <span className="deposit-finder-currency-picker" ref={rootRef}>
      <button
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-label={`Валюта: ${selectedCurrency.label}. Изменить валюту`}
        className="deposit-finder-currency-trigger"
        onClick={() => setIsOpen((open) => !open)}
        type="button"
      >
        <strong>{selectedCurrency.symbol}</strong>
        <SystemIcon name="chevronDown" size="xs" />
      </button>
      {isOpen ? (
        <span aria-label="Выберите валюту" className="deposit-finder-currency-menu" role="listbox">
          {currencies.map((currency) => (
            <button
              aria-selected={currency.value === value}
              key={currency.value}
              onClick={() => {
                onChange(currency.value);
                setIsOpen(false);
              }}
              role="option"
              type="button"
            >
              <strong>{currency.symbol}</strong>
              <span>{currency.label}</span>
              {currency.value === value ? <SystemIcon name="check" size="xs" /> : null}
            </button>
          ))}
        </span>
      ) : null}
    </span>
  );
}

function normalizeAmount(value: string): number {
  const numericValue = Number(value.replace(/\D/g, ""));
  return numericValue ? Math.min(numericValue, 100_000_000) : 0;
}

function monthsFromDays(days: string): number {
  const value = Number(days);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.max(1, Math.round(value / 30.4));
}

function monthsListFromDays(days: string): number[] {
  return Array.from(
    new Set(
      days
        .split(",")
        .map(monthsFromDays)
        .filter((months) => months > 0)
    )
  );
}

function daysFromMonths(months: number): string {
  if (months % 12 === 0) return String((months / 12) * 365);
  return String(Math.round(months * 30.4));
}

function formatTermMonths(months: number): string {
  if (months % 12 === 0) {
    const years = months / 12;
    const ending = years === 1 ? "год" : years >= 2 && years <= 4 ? "года" : "лет";
    return `${years} ${ending}`;
  }

  const mod100 = months % 100;
  const mod10 = months % 10;
  const ending =
    mod100 >= 11 && mod100 <= 14
      ? "месяцев"
      : mod10 === 1
        ? "месяц"
        : mod10 >= 2 && mod10 <= 4
          ? "месяца"
          : "месяцев";
  return `${months} ${ending}`;
}

function TermPicker({
  exactMonths,
  mode,
  onAny,
  onExact,
  onRange,
  rangeFromMonths,
  rangeToMonths
}: {
  exactMonths: number[];
  mode: TermMode;
  onAny: () => void;
  onExact: (months: number) => void;
  onRange: (fromMonths: number, toMonths: number) => void;
  rangeFromMonths: number;
  rangeToMonths: number;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useDismissiblePopover<HTMLDivElement>(isOpen, setIsOpen);
  const [panelMode, setPanelMode] = useState<"exact" | "range">(
    mode === "range" ? "range" : "exact"
  );
  const [draftFrom, setDraftFrom] = useState(rangeFromMonths);
  const [draftTo, setDraftTo] = useState(rangeToMonths);
  const rangeIsValid = draftFrom >= 1 && draftTo <= 120 && draftFrom <= draftTo;
  const valueLabel =
    mode === "exact"
      ? exactMonths.length <= 2
        ? exactMonths.map(formatTermMonths).join(", ")
        : `Выбрано сроков: ${exactMonths.length}`
      : mode === "range"
        ? `${formatTermMonths(rangeFromMonths)} — ${formatTermMonths(rangeToMonths)}`
        : "Любой срок";

  return (
    <div className="deposit-finder-field">
      <span>Срок размещения</span>
      <div className="deposit-finder-term-picker" ref={rootRef}>
        <button
          aria-controls="deposit-finder-term-menu"
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          className="deposit-finder-term-trigger"
          onClick={() => setIsOpen((open) => !open)}
          type="button"
        >
          <span>{valueLabel}</span>
          <SystemIcon name="chevronDown" size="xs" />
        </button>

        {isOpen ? (
          <div
            aria-label="Выбор срока размещения"
            className="deposit-finder-term-menu"
            id="deposit-finder-term-menu"
            role="dialog"
          >
            <div aria-label="Режим выбора срока" className="deposit-finder-term-modes" role="group">
              <button
                data-selected={panelMode === "exact"}
                onClick={() => setPanelMode("exact")}
                type="button"
              >
                Точный срок
              </button>
              <button
                data-selected={panelMode === "range"}
                onClick={() => setPanelMode("range")}
                type="button"
              >
                Свой диапазон
              </button>
            </div>

            {panelMode === "exact" ? (
              <div className="deposit-finder-term-exact">
                <button
                  className="deposit-finder-term-any"
                  data-selected={mode === "any"}
                  onClick={() => {
                    onAny();
                    setIsOpen(false);
                  }}
                  type="button"
                >
                  Любой срок
                  {mode === "any" ? <SystemIcon name="check" size="xs" /> : null}
                </button>
                <span className="deposit-finder-term-group-label">Месяцы</span>
                <div className="deposit-finder-term-options">
                  {TERM_MONTH_OPTIONS.map((months) => (
                    <button
                      aria-pressed={mode === "exact" && exactMonths.includes(months)}
                      data-selected={mode === "exact" && exactMonths.includes(months)}
                      key={months}
                      onClick={() => onExact(months)}
                      type="button"
                    >
                      {formatTermMonths(months)}
                    </button>
                  ))}
                </div>
                <span className="deposit-finder-term-group-label">Годы</span>
                <div className="deposit-finder-term-options deposit-finder-term-options--years">
                  {TERM_YEAR_OPTIONS.map((months) => (
                    <button
                      aria-pressed={mode === "exact" && exactMonths.includes(months)}
                      data-selected={mode === "exact" && exactMonths.includes(months)}
                      key={months}
                      onClick={() => onExact(months)}
                      type="button"
                    >
                      {formatTermMonths(months)}
                    </button>
                  ))}
                </div>
                <div className="deposit-finder-term-exact-action">
                  <small>
                    {mode === "exact" && exactMonths.length > 0
                      ? `Выбрано: ${exactMonths.length}`
                      : "Можно выбрать несколько сроков"}
                  </small>
                  <button
                    className="ui-button button-primary"
                    onClick={() => setIsOpen(false)}
                    type="button"
                  >
                    Готово
                  </button>
                </div>
              </div>
            ) : (
              <div className="deposit-finder-term-range">
                <p>Укажите границы в месяцах</p>
                <div className="deposit-finder-term-range-fields">
                  <label>
                    <span>От</span>
                    <span>
                      <input
                        aria-invalid={!rangeIsValid}
                        aria-label="Срок от, месяцев"
                        max="120"
                        min="1"
                        onChange={(event) => setDraftFrom(Number(event.target.value))}
                        type="number"
                        value={draftFrom}
                      />
                      <b>мес.</b>
                    </span>
                  </label>
                  <i aria-hidden="true" />
                  <label>
                    <span>До</span>
                    <span>
                      <input
                        aria-invalid={!rangeIsValid}
                        aria-label="Срок до, месяцев"
                        max="120"
                        min="1"
                        onChange={(event) => setDraftTo(Number(event.target.value))}
                        type="number"
                        value={draftTo}
                      />
                      <b>мес.</b>
                    </span>
                  </label>
                </div>
                <div className="deposit-finder-term-range-action">
                  <small>От 1 месяца до 10 лет</small>
                  <button
                    className="ui-button button-primary"
                    disabled={!rangeIsValid}
                    onClick={() => {
                      onRange(draftFrom, draftTo);
                      setIsOpen(false);
                    }}
                    type="button"
                  >
                    Применить
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function offerCountLabel(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return "предложений";
  if (mod10 === 1) return "предложение";
  if (mod10 >= 2 && mod10 <= 4) return "предложения";
  return "предложений";
}

function AdvancedFilterPanel({
  children,
  isOpen,
  onClose
}: {
  children: ReactNode;
  isOpen: boolean;
  onClose: () => void;
}) {
  const [isMobile, setIsMobile] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 820px)");
    const update = () => setIsMobile(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!isMobile || !isOpen || !dialog) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [isMobile, isOpen]);

  if (isMobile) {
    return (
      <dialog
        aria-labelledby="deposit-filters-dialog-title"
        className="deposit-finder-dialog"
        id="deposit-finder-advanced"
        onCancel={(event) => {
          event.preventDefault();
          onClose();
        }}
        ref={dialogRef}
      >
        <div className="deposit-finder-dialog__header">
          <h2 id="deposit-filters-dialog-title">Дополнительные условия</h2>
          <button aria-label="Закрыть фильтры" onClick={onClose} type="button">
            <SystemIcon name="close" />
          </button>
        </div>
        {children}
      </dialog>
    );
  }

  return (
    <div
      aria-hidden={!isOpen}
      className={`deposit-finder-advanced-shell${isOpen ? " is-open" : ""}`}
      id="deposit-finder-advanced"
      inert={!isOpen}
    >
      {children}
    </div>
  );
}

export function BankUiDepositFinder({
  amount,
  banks,
  currencies,
  currency,
  initialAudiences,
  initialFeatures,
  initialAccrualBalance = "",
  initialOpeningMode,
  initialProduct,
  initialRateFrom,
  initialRateTo,
  initialSelectedBanks,
  initialTermDays,
  initialTermFromDays,
  initialTermToDays,
  resultCount
}: BankUiDepositFinderProps) {
  const router = useRouter();
  const autoApplyTimerRef = useRef<number | null>(null);
  const bankListRef = useRef<HTMLDivElement>(null);
  const bankScrollThumbRef = useRef<HTMLSpanElement>(null);
  const [amountValue, setAmountValue] = useState(() => Number(amount) || 500_000);
  const [audiences, setAudiences] = useState<Record<AudienceId, boolean>>(initialAudiences);
  const [bankQuery, setBankQuery] = useState("");
  const [currencyValue, setCurrencyValue] = useState(
    currencies.some((item) => item.value === currency) ? currency : (currencies[0]?.value ?? "RUB")
  );
  const [features, setFeatures] = useState<Record<FeatureId, boolean>>(initialFeatures);
  const [maxRate, setMaxRate] = useState(() => Number(initialRateTo) || 30);
  const [minRate, setMinRate] = useState(() => Number(initialRateFrom) || 0);
  const [accrualBalance, setAccrualBalance] = useState(initialAccrualBalance);
  const [openingMode, setOpeningMode] = useState<OpeningMode>(
    initialOpeningMode === "online" || initialOpeningMode === "branch" ? initialOpeningMode : ""
  );
  const [product, setProduct] = useState<ProductType>(initialProduct);
  const [selectedBanks, setSelectedBanks] = useState(() => new Set(initialSelectedBanks));
  const [termMode, setTermMode] = useState<TermMode>(
    initialTermDays.length > 0
      ? "exact"
      : initialTermFromDays.length > 0 || initialTermToDays.length > 0
        ? "range"
        : "any"
  );
  const [exactTermMonths, setExactTermMonths] = useState(() => {
    const initialMonths = monthsListFromDays(initialTermDays);
    return initialMonths.length > 0 ? initialMonths : [12];
  });
  const [rangeFromMonths, setRangeFromMonths] = useState(
    () => monthsFromDays(initialTermFromDays) || 1
  );
  const [rangeToMonths, setRangeToMonths] = useState(() => monthsFromDays(initialTermToDays) || 60);
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const selectedFilterCount =
    Object.values(features).filter(Boolean).length +
    Object.values(audiences).filter(Boolean).length +
    selectedBanks.size +
    Number(openingMode !== "") +
    Number(accrualBalance !== "") +
    Number(minRate > 0 || maxRate < 30);

  const visibleBanks = useMemo(() => {
    const query = bankQuery.trim();
    return query.length === 0 ? banks : banks.filter((bank) => matchesBankSearch(bank, query));
  }, [bankQuery, banks]);

  useEffect(
    () => () => {
      if (autoApplyTimerRef.current !== null) {
        window.clearTimeout(autoApplyTimerRef.current);
      }
    },
    []
  );

  useEffect(() => {
    const list = bankListRef.current;
    const thumb = bankScrollThumbRef.current;
    if (!list || !thumb) return;

    function updateThumb() {
      if (!list || !thumb) return;
      const trackHeight = Math.max(0, list.clientHeight - 4);
      const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
      const thumbHeight =
        maxScroll > 0
          ? Math.max(48, Math.round(trackHeight * (list.clientHeight / list.scrollHeight)))
          : trackHeight;
      const maxThumbOffset = Math.max(0, trackHeight - thumbHeight);
      const thumbOffset =
        maxScroll > 0 ? Math.round((list.scrollTop / maxScroll) * maxThumbOffset) : 0;

      thumb.style.height = `${thumbHeight}px`;
      thumb.style.opacity = maxScroll > 0 ? "1" : "0";
      thumb.style.transform = `translateY(${thumbOffset}px)`;
    }

    const frame = window.requestAnimationFrame(updateThumb);
    const resizeObserver = new ResizeObserver(updateThumb);
    resizeObserver.observe(list);
    list.addEventListener("scroll", updateThumb, { passive: true });

    return () => {
      window.cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      list.removeEventListener("scroll", updateThumb);
    };
  }, [isAdvancedOpen, visibleBanks.length]);

  const isPremiumEligible = currencyValue === "RUB" && amountValue >= PREMIUM_DEPOSIT_THRESHOLD;
  const rateIsValid = minRate >= 0 && maxRate <= 30 && minRate <= maxRate;

  function applyFilters(
    nextAudiences: Record<AudienceId, boolean> = audiences,
    nextSort?: string,
    overrides: PrimaryFilterOverrides = {},
    revealResults = false
  ) {
    if (!rateIsValid) return;
    const params = new URLSearchParams(window.location.search);
    params.delete("cursor");
    params.delete("p");
    MANAGED_FILTER_KEYS.forEach((key) => params.delete(key));

    const nextAmountValue = overrides.amountValue ?? amountValue;
    const nextCurrencyValue = overrides.currencyValue ?? currencyValue;
    const nextExactTermMonths = overrides.exactTermMonths ?? exactTermMonths;
    const nextProduct = overrides.product ?? product;
    const nextRangeFromMonths = overrides.rangeFromMonths ?? rangeFromMonths;
    const nextRangeToMonths = overrides.rangeToMonths ?? rangeToMonths;
    const nextTermMode = overrides.termMode ?? termMode;

    params.set("amount", String(nextAmountValue));
    params.set("currency", nextCurrencyValue);
    if (nextSort && SORT_VALUES.includes(nextSort as (typeof SORT_VALUES)[number])) {
      if (nextSort === "rate_desc") params.delete("sort");
      else params.set("sort", nextSort);
    }
    if (nextProduct !== "") params.set("productType", nextProduct);
    if (nextTermMode === "exact" && nextExactTermMonths.length > 0) {
      params.set("termDays", nextExactTermMonths.map(daysFromMonths).join(","));
    }
    if (nextTermMode === "range") {
      params.set("termFromDays", daysFromMonths(nextRangeFromMonths));
      params.set("termToDays", daysFromMonths(nextRangeToMonths));
    }
    if (accrualBalance) params.set("accrualBalance", accrualBalance);
    if (openingMode !== "") params.set("openingChannel", openingMode);
    if (minRate > 0) params.set("rateFrom", String(minRate));
    if (maxRate < 30) params.set("rateTo", String(maxRate));
    FEATURE_FILTERS.forEach((feature) => {
      if (features[feature.id]) params.set(feature.id, "true");
    });
    AUDIENCE_FILTERS.forEach((audience) => {
      if (nextAudiences[audience.id]) params.set(audience.id, "true");
    });
    selectedBanks.forEach((slug) => params.append("bank", slug));

    router.replace(`/deposits?${params.toString()}#${revealResults ? "banks" : "catalog"}`, {
      scroll: revealResults
    });
  }

  function applyPrimaryFilters(overrides: PrimaryFilterOverrides, delay = 0) {
    if (autoApplyTimerRef.current !== null) {
      window.clearTimeout(autoApplyTimerRef.current);
      autoApplyTimerRef.current = null;
    }

    if (delay === 0) {
      applyFilters(audiences, undefined, overrides);
      return;
    }

    autoApplyTimerRef.current = window.setTimeout(() => {
      autoApplyTimerRef.current = null;
      applyFilters(audiences, undefined, overrides);
    }, delay);
  }

  function changeAmount(value: string) {
    const nextAmountValue = normalizeAmount(value);
    setAmountValue(nextAmountValue);
    applyPrimaryFilters({ amountValue: nextAmountValue }, 350);
  }

  function changeCurrency(nextCurrencyValue: string) {
    setCurrencyValue(nextCurrencyValue);
    applyPrimaryFilters({ currencyValue: nextCurrencyValue });
  }

  function selectAnyTerm() {
    setTermMode("any");
    applyPrimaryFilters({ termMode: "any" });
  }

  function toggleExactTerm(months: number) {
    const nextExactTermMonths =
      termMode === "exact"
        ? exactTermMonths.includes(months)
          ? exactTermMonths.filter((item) => item !== months)
          : [...exactTermMonths, months].sort((left, right) => left - right)
        : [months];
    const nextTermMode = nextExactTermMonths.length > 0 ? "exact" : "any";

    setExactTermMonths(nextExactTermMonths);
    setTermMode(nextTermMode);
    applyPrimaryFilters({
      exactTermMonths: nextExactTermMonths,
      termMode: nextTermMode
    });
  }

  function selectTermRange(fromMonths: number, toMonths: number) {
    setRangeFromMonths(fromMonths);
    setRangeToMonths(toMonths);
    setTermMode("range");
    applyPrimaryFilters({
      rangeFromMonths: fromMonths,
      rangeToMonths: toMonths,
      termMode: "range"
    });
  }

  function changeProduct(nextProduct: ProductType) {
    setProduct(nextProduct);
    applyPrimaryFilters({ product: nextProduct });
  }

  function submitFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (autoApplyTimerRef.current !== null) {
      window.clearTimeout(autoApplyTimerRef.current);
      autoApplyTimerRef.current = null;
    }
    const sort = new FormData(event.currentTarget).get("sort");
    if (!rateIsValid) return;
    setIsAdvancedOpen(false);
    applyFilters(audiences, typeof sort === "string" ? sort : undefined, {}, true);
  }

  function resetAdvancedFilters() {
    setFeatures({
      autoRenewal: false,
      capitalization: false,
      partialWithdrawal: false,
      replenishment: false
    });
    setAudiences({ nonResident: false, pension: false, premium: false, salary: false });
    setSelectedBanks(new Set());
    setOpeningMode("");
    setAccrualBalance("");
    setMinRate(0);
    setMaxRate(30);
    setBankQuery("");
  }

  function showPremiumProducts() {
    const nextAudiences = { ...audiences, premium: true };
    setAudiences(nextAudiences);
    applyFilters(nextAudiences);
  }

  return (
    <form
      aria-label="Фильтры каталога"
      aria-labelledby="deposit-finder-title"
      className="deposit-finder"
      id="deposit-catalog-form"
      onSubmit={submitFilters}
    >
      <div className="deposit-finder-intro">
        <div>
          <h1 id="deposit-finder-title">Подберите вклад</h1>
          <p>Сравните ставки и доход на вашу сумму.</p>
        </div>
      </div>

      <div
        className={`deposit-finder-quick-grid${isPremiumEligible ? " has-premium-eligibility" : ""}`}
      >
        <div className="deposit-finder-field deposit-finder-amount">
          <label htmlFor="finder-amount">Сумма размещения</label>
          <span className="deposit-finder-input-shell">
            <MoneyInput
              id="finder-amount"
              inputMode="numeric"
              onValueChange={changeAmount}
              value={amountValue || ""}
            />
            <CurrencyPicker
              currencies={currencies}
              onChange={changeCurrency}
              value={currencyValue}
            />
          </span>
        </div>

        <TermPicker
          exactMonths={exactTermMonths}
          mode={termMode}
          onAny={selectAnyTerm}
          onExact={toggleExactTerm}
          onRange={selectTermRange}
          rangeFromMonths={rangeFromMonths}
          rangeToMonths={rangeToMonths}
        />

        <div className="deposit-finder-field deposit-finder-product-field" id="finder-product">
          <span>Продукт</span>
          <SiteSelect
            ariaLabel="Продукт"
            className="deposit-finder-product-select"
            menuAriaLabel="Выберите тип продукта"
            onValueChange={(value) => changeProduct(value as ProductType)}
            options={PRODUCT_OPTIONS}
            value={product}
          />
        </div>

        <div aria-live="polite" className="deposit-finder-result">
          <span>
            <strong>{resultCount ?? "—"}</strong>
            {resultCount === null ? "данные недоступны" : offerCountLabel(resultCount)}
          </span>
          <button className="ui-button button-primary" disabled={!rateIsValid} type="submit">
            Показать предложения
          </button>
        </div>
      </div>

      {isPremiumEligible ? (
        <div aria-live="polite" className="deposit-finder-premium-eligibility" role="status">
          <span aria-hidden="true" className="deposit-finder-premium-eligibility__icon">
            <SystemIcon name={audiences.premium ? "check" : "star"} size="sm" />
          </span>
          <span className="deposit-finder-premium-eligibility__copy">
            <strong>
              {audiences.premium
                ? "Премиум-продукты добавлены в подбор"
                : "Вам доступны Премиум-продукты"}
            </strong>
            <small>
              При размещении от 3 млн ₽ банки предлагают специальные ставки и условия обслуживания.
            </small>
          </span>
          {audiences.premium ? (
            <span className="deposit-finder-premium-eligibility__selected">В подборе</span>
          ) : (
            <button
              className="deposit-finder-premium-eligibility__action"
              onClick={showPremiumProducts}
              type="button"
            >
              Показать Премиум
              <SystemIcon name="chevronRight" size="xs" />
            </button>
          )}
        </div>
      ) : null}

      <button
        aria-controls="deposit-finder-advanced"
        aria-expanded={isAdvancedOpen}
        className="deposit-finder-disclosure"
        onClick={() => setIsAdvancedOpen((open) => !open)}
        type="button"
      >
        <span className="deposit-finder-disclosure-icon">
          <SystemIcon name="sliders" size="sm" />
        </span>
        <span>
          <strong>
            Дополнительные условия
            {selectedFilterCount > 0 ? (
              <span
                className="deposit-finder-disclosure-count"
                aria-label={`Выбрано фильтров: ${selectedFilterCount}`}
              >
                {selectedFilterCount}
              </span>
            ) : null}
          </strong>
          <small>Банки, ставка и возможности вклада</small>
        </span>
        <span className="deposit-finder-disclosure-action" aria-hidden="true">
          <SystemIcon className="deposit-finder-disclosure-chevron" name="chevronDown" size="sm" />
        </span>
      </button>

      <AdvancedFilterPanel isOpen={isAdvancedOpen} onClose={() => setIsAdvancedOpen(false)}>
        <div className="deposit-finder-advanced-shell__inner">
          <div className="deposit-finder-advanced">
            <fieldset className="deposit-finder-priorities">
              <legend className="deposit-finder-advanced-legend">Дополнительные параметры</legend>
              <div className="deposit-finder-filter-group">
                <div className="deposit-finder-filter-group__heading">
                  <h3>Начисление процентов</h3>
                  <p>На какой остаток рассчитываются проценты.</p>
                </div>
                <div className="deposit-finder-opening-mode">
                  <div role="group" aria-label="Начисление процентов">
                    {(
                      [
                        { value: "", label: "Любой способ" },
                        { value: "daily", label: "Ежедневный остаток" },
                        { value: "minimum_monthly", label: "Минимальный остаток" },
                        { value: "principal", label: "На сумму вклада" }
                      ] as const
                    ).map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        data-selected={accrualBalance === option.value}
                        aria-pressed={accrualBalance === option.value}
                        onClick={() => setAccrualBalance(option.value)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="deposit-finder-filter-group">
                <div className="deposit-finder-filter-group__heading">
                  <h3>Управление вкладом</h3>
                  <p>Как можно распоряжаться деньгами и процентами.</p>
                </div>
                <div className="deposit-finder-option-grid">
                  {FEATURE_FILTERS.map((feature) => {
                    const selected = features[feature.id];
                    return (
                      <button
                        aria-pressed={selected}
                        className="deposit-finder-option"
                        data-selected={selected}
                        key={feature.id}
                        onClick={() =>
                          setFeatures((current) => ({
                            ...current,
                            [feature.id]: !current[feature.id]
                          }))
                        }
                        type="button"
                      >
                        <span aria-hidden="true" className="deposit-finder-check">
                          {selected ? <SystemIcon name="check" size="xs" /> : null}
                        </span>
                        <span className="deposit-finder-option-icon">
                          <SystemIcon name={feature.icon} size="sm" />
                        </span>
                        <span>
                          <strong>{feature.label}</strong>
                          <small>{feature.description}</small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="deposit-finder-filter-group">
                <div className="deposit-finder-filter-group__heading">
                  <h3>Для кого</h3>
                  <p>Специальные предложения для разных категорий клиентов.</p>
                </div>
                <div className="deposit-finder-option-grid">
                  {AUDIENCE_FILTERS.map((audience) => {
                    const selected = audiences[audience.id];
                    return (
                      <button
                        aria-pressed={selected}
                        className="deposit-finder-option"
                        data-premium={audience.id === "premium" ? "true" : undefined}
                        data-selected={selected}
                        key={audience.id}
                        onClick={() =>
                          setAudiences((current) => ({
                            ...current,
                            [audience.id]: !current[audience.id]
                          }))
                        }
                        type="button"
                      >
                        <span aria-hidden="true" className="deposit-finder-check">
                          {selected ? <SystemIcon name="check" size="xs" /> : null}
                        </span>
                        <span className="deposit-finder-option-icon">
                          <SystemIcon name={audience.icon} size="sm" />
                        </span>
                        <span>
                          <strong>{audience.label}</strong>
                          <small>{audience.description}</small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="deposit-finder-opening-mode">
                <span>Способ открытия</span>
                <div aria-label="Способ открытия вклада" role="radiogroup">
                  {OPENING_OPTIONS.map((option) => (
                    <button
                      aria-checked={openingMode === option.value}
                      data-selected={openingMode === option.value}
                      key={option.value}
                      onClick={() => setOpeningMode(option.value)}
                      role="radio"
                      type="button"
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            </fieldset>

            <fieldset className="deposit-finder-banks">
              <legend className="deposit-finder-advanced-legend">Ставка и банки</legend>
              <div className="deposit-finder-rate-block">
                <h3>Ставка, % годовых</h3>
                <div>
                  <label>
                    <span>от</span>
                    <span>
                      <input
                        aria-invalid={!rateIsValid}
                        aria-label="Минимальная ставка"
                        max="30"
                        min="0"
                        onChange={(event) => setMinRate(Number(event.target.value))}
                        step="0.1"
                        type="number"
                        value={minRate}
                      />
                      <b>%</b>
                    </span>
                  </label>
                  <i aria-hidden="true" />
                  <label>
                    <span>до</span>
                    <span>
                      <input
                        aria-invalid={!rateIsValid}
                        aria-label="Максимальная ставка"
                        max="30"
                        min="0"
                        onChange={(event) => setMaxRate(Number(event.target.value))}
                        step="0.1"
                        type="number"
                        value={maxRate}
                      />
                      <b>%</b>
                    </span>
                  </label>
                </div>
              </div>

              <div className="deposit-finder-bank-heading">
                <div>
                  <h3>Банки</h3>
                  <p aria-live="polite">
                    {selectedBanks.size > 0 ? `Выбрано: ${selectedBanks.size}` : "Любой банк"}
                  </p>
                </div>
                {selectedBanks.size > 0 ? (
                  <button type="button" onClick={() => setSelectedBanks(new Set())}>
                    Снять выбор
                  </button>
                ) : null}
              </div>
              <label className="deposit-finder-bank-search" htmlFor="finder-bank-search">
                <SystemIcon name="search" size="xs" />
                <input
                  aria-label="Найти банк"
                  id="finder-bank-search"
                  onChange={(event) => setBankQuery(event.target.value)}
                  placeholder="Найти банк"
                  value={bankQuery}
                />
              </label>

              <div className="deposit-finder-bank-list-shell">
                <div aria-label="Банки" className="deposit-finder-bank-list" ref={bankListRef}>
                  {visibleBanks.length ? (
                    visibleBanks.map((bank) => {
                      const selected = selectedBanks.has(bank.slug);
                      return (
                        <label
                          className="deposit-finder-bank-row"
                          data-selected={selected}
                          key={bank.publicId}
                        >
                          <input
                            checked={selected}
                            onChange={() =>
                              setSelectedBanks((current) => {
                                const next = new Set(current);
                                if (next.has(bank.slug)) next.delete(bank.slug);
                                else next.add(bank.slug);
                                return next;
                              })
                            }
                            type="checkbox"
                          />
                          <span aria-hidden="true" className="deposit-finder-checkbox">
                            {selected ? <SystemIcon name="check" size="xs" /> : null}
                          </span>
                          <BankMark
                            className="deposit-bank-mark"
                            logoUrl={bank.logoUrl}
                            name={bank.shortName ?? bank.name}
                          />
                          <span>
                            <strong>{bank.shortName ?? bank.name}</strong>
                          </span>
                        </label>
                      );
                    })
                  ) : (
                    <p className="deposit-finder-no-banks">Банки не найдены</p>
                  )}
                </div>
                <span aria-hidden="true" className="deposit-finder-bank-scrollbar">
                  <span className="deposit-finder-bank-scrollbar__thumb" ref={bankScrollThumbRef} />
                </span>
              </div>
            </fieldset>
          </div>

          <div className="deposit-finder-advanced-action">
            {rateIsValid ? null : (
              <span aria-live="polite">Минимальная ставка не должна превышать максимальную</span>
            )}
            <button className="deposit-finder-reset" onClick={resetAdvancedFilters} type="button">
              <SystemIcon name="refresh" size="xs" />
              Сбросить всё
            </button>
            <button className="ui-button button-primary" disabled={!rateIsValid} type="submit">
              Показать предложения
            </button>
          </div>
        </div>
      </AdvancedFilterPanel>
    </form>
  );
}
