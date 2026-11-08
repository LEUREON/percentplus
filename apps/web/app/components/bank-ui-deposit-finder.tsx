"use client";

import { MoneyInput } from "@bank-scanner/ui/money-input";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type Dispatch,
  type FormEvent,
  type SetStateAction
} from "react";
import { useRouter } from "next/navigation";

import { SiteSelect } from "./site-select";
import { SystemIcon } from "./system-icon";
import { DepositFacetFilters } from "./deposit-facet-filters";
import { type DepositFacetCatalog, type FacetSelection } from "../../lib/deposit-facets";
import {
  DEPOSIT_FILTER_CHOICES,
  QUICK_FILTER_IDS,
  availableFilterChoices,
  filterChoiceMode,
  selectedFilterChoices,
  toggleFilterChoice
} from "../../lib/deposit-filter-choices";
import { DepositFilterDialog } from "./deposit-filter-dialog";
import { DepositFilterBanks, type FinderBank } from "./deposit-filter-banks";
import { useDepositFilterEngine } from "./use-deposit-filter-engine";
import { DepositFilterInsightContext, DepositFilterRecovery } from "./deposit-filter-insights";
import { PREMIUM_DEPOSIT_THRESHOLD } from "../../lib/premium-deposit";
import { clearDepositModalParameters } from "../../lib/deposit-filter-navigation";
import { readDepositAmount } from "../../lib/deposit-filter-input";
import {
  readDepositNavigation,
  stageDepositNavigation,
  commitDepositNavigation,
  DEPOSIT_NAVIGATION_COMMIT
} from "../../lib/deposit-navigation-state";
import { depositResultCountLabel, type DepositResultView } from "../../lib/deposit-result-view";

const OPENING_OPTIONS = [
  { value: "", label: "Неважно" },
  { value: "online", label: "Онлайн" },
  { value: "branch", label: "В отделении" },
  { value: "atm", label: "В банкомате" }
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
  "filter",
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

type OpeningMode = (typeof OPENING_OPTIONS)[number]["value"];
type ProductType = "" | "deposit" | "savings_account";
type TermMode = "any" | "exact" | "range";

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
  facetCatalog: DepositFacetCatalog;
  initialFacetIds: string[];
  initialOpeningMode: string;
  initialProduct: ProductType;
  initialRateFrom: string;
  initialRateTo: string;
  initialSelectedBanks: string[];
  initialTermDays: string;
  initialTermFromDays: string;
  initialTermToDays: string;
  resultCount: number | null;
  resultView: DepositResultView;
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
  onExact: (months: number[]) => void;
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
  const [draftExact, setDraftExact] = useState(mode === "exact" ? exactMonths : []);
  const rangeIsValid =
    Number.isInteger(draftFrom) &&
    Number.isInteger(draftTo) &&
    draftFrom >= 1 &&
    draftTo <= 120 &&
    draftFrom <= draftTo;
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
          onClick={() => {
            if (!isOpen) {
              setDraftExact(mode === "exact" ? exactMonths : []);
              setDraftFrom(rangeFromMonths);
              setDraftTo(rangeToMonths);
              setPanelMode(mode === "range" ? "range" : "exact");
            }
            setIsOpen((open) => !open);
          }}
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
                  data-selected={draftExact.length === 0}
                  onClick={() => {
                    onAny();
                    setIsOpen(false);
                  }}
                  type="button"
                >
                  Любой срок
                  {draftExact.length === 0 ? <SystemIcon name="check" size="xs" /> : null}
                </button>
                <span className="deposit-finder-term-group-label">Месяцы</span>
                <div className="deposit-finder-term-options">
                  {TERM_MONTH_OPTIONS.map((months) => (
                    <button
                      aria-pressed={draftExact.includes(months)}
                      data-selected={draftExact.includes(months)}
                      key={months}
                      onClick={() =>
                        setDraftExact((selected) =>
                          selected.includes(months)
                            ? selected.filter((value) => value !== months)
                            : [...selected, months].sort((a, b) => a - b)
                        )
                      }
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
                      aria-pressed={draftExact.includes(months)}
                      data-selected={draftExact.includes(months)}
                      key={months}
                      onClick={() =>
                        setDraftExact((selected) =>
                          selected.includes(months)
                            ? selected.filter((value) => value !== months)
                            : [...selected, months].sort((a, b) => a - b)
                        )
                      }
                      type="button"
                    >
                      {formatTermMonths(months)}
                    </button>
                  ))}
                </div>
                <div className="deposit-finder-term-exact-action">
                  <small>
                    {draftExact.length > 0
                      ? `Выбрано: ${draftExact.length}`
                      : "Можно выбрать несколько сроков"}
                  </small>
                  <button
                    className="ui-button button-primary"
                    onClick={() => {
                      onExact(draftExact);
                      setIsOpen(false);
                    }}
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

export function BankUiDepositFinder({
  amount,
  banks,
  currencies,
  currency,
  facetCatalog,
  initialFacetIds,
  initialOpeningMode,
  initialProduct,
  initialRateFrom,
  initialRateTo,
  initialSelectedBanks,
  initialTermDays,
  initialTermFromDays,
  initialTermToDays,
  resultCount,
  resultView
}: BankUiDepositFinderProps) {
  const router = useRouter();
  const autoApplyTimerRef = useRef<number | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isAmountChanging, setIsAmountChanging] = useState(false);
  const isUpdating = isPending || isAmountChanging;
  const [amountInput, setAmountInput] = useState(() =>
    readDepositAmount(amount) === null ? "" : amount
  );
  const parsedAmount = readDepositAmount(amountInput);
  const amountIsValid = parsedAmount !== null;
  const amountValue = parsedAmount ?? 0;
  const [selectedFacets, setSelectedFacets] = useState(initialFacetIds);
  const [currencyValue, setCurrencyValue] = useState(
    currencies.some((item) => item.value === currency) ? currency : (currencies[0]?.value ?? "RUB")
  );
  const [maxRate, setMaxRate] = useState(() => (initialRateTo ? Number(initialRateTo) : 100));
  const [minRate, setMinRate] = useState(() => Number(initialRateFrom) || 0);
  const [openingMode, setOpeningMode] = useState<OpeningMode>(
    initialOpeningMode === "mobile"
      ? "online"
      : initialOpeningMode === "online" || initialOpeningMode === "branch" || initialOpeningMode === "atm"
        ? initialOpeningMode
        : ""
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
  const [parameterQuery, setParameterQuery] = useState("");
  const selectedChoices = selectedFilterChoices(selectedFacets, facetCatalog);
  const selectedFilterCount =
    selectedChoices.length +
    selectedBanks.size +
    Number(openingMode !== "") +
    Number(minRate > 0 || maxRate < 100);
  const quickChoices = availableFilterChoices(facetCatalog, selectedFacets).filter((choice) =>
    QUICK_FILTER_IDS.includes(choice.id.replace(/^not:/, ""))
  );
  const knownFacetIds = new Set(DEPOSIT_FILTER_CHOICES.flatMap((choice) => choice.ids));
  const legacyChoices = selectedChoices.filter((choice) =>
    choice.ids.some((id) => !knownFacetIds.has(id.replace(/^not:/, "")))
  );
  const advancedSnapshot = useRef<{
    facets: string[];
    banks: Set<string>;
    opening: OpeningMode;
    min: number;
    max: number;
  } | null>(null);

  useEffect(() => {
    const cancelTimer = () => {
      if (autoApplyTimerRef.current !== null) {
        window.clearTimeout(autoApplyTimerRef.current);
        autoApplyTimerRef.current = null;
      }
    };
    const committed = (event: Event) => {
      cancelTimer();
      if (
        (event as CustomEvent<string>).detail ===
        new URLSearchParams(window.location.search).toString()
      )
        setIsAmountChanging(false);
    };
    window.addEventListener(DEPOSIT_NAVIGATION_COMMIT, committed);
    return () => {
      cancelTimer();
      window.removeEventListener(DEPOSIT_NAVIGATION_COMMIT, committed);
    };
  }, []);

  const facetSelection = useMemo(
    () => ({
      ids: selectedFacets,
      banks: [...selectedBanks],
      opening: openingMode,
      minRate,
      maxRate
    }),
    [selectedFacets, selectedBanks, openingMode, minRate, maxRate]
  );
  const { result: insight, computing } = useDepositFilterEngine(
    facetCatalog,
    facetSelection,
    resultView
  );
  const previewCount = insight?.count ?? 0;
  const bankCounts = useMemo(() => new Map(Object.entries(insight?.bankCounts ?? {})), [insight]);
  function changeSelection(selection: FacetSelection) {
    setSelectedFacets(selection.ids);
    setSelectedBanks(new Set(selection.banks));
    setOpeningMode(selection.opening as OpeningMode);
    setMinRate(selection.minRate);
    setMaxRate(selection.maxRate);
  }

  function openAdvancedFilters() {
    advancedSnapshot.current = {
      facets: selectedFacets,
      banks: selectedBanks,
      opening: openingMode,
      min: minRate,
      max: maxRate
    };
    setParameterQuery("");
    setIsAdvancedOpen(true);
  }

  function closeAdvancedFilters() {
    const snapshot = advancedSnapshot.current;
    if (snapshot) {
      setSelectedFacets(snapshot.facets);
      setSelectedBanks(snapshot.banks);
      setOpeningMode(snapshot.opening);
      setMinRate(snapshot.min);
      setMaxRate(snapshot.max);
    }
    setIsAdvancedOpen(false);
  }

  const isPremiumEligible =
    currencyValue === "RUB" &&
    amountValue >= PREMIUM_DEPOSIT_THRESHOLD &&
    facetCatalog.options.some((option) => option.id === "client:premium");
  const rateIsValid = minRate >= 0 && maxRate <= 100 && minRate <= maxRate;

  function applyFilters(
    nextFacets: string[] = selectedFacets,
    nextSort?: string,
    overrides: PrimaryFilterOverrides = {},
    revealResults = false
  ) {
    setIsAmountChanging(false);
    if (!rateIsValid) return;
    if (autoApplyTimerRef.current !== null) {
      window.clearTimeout(autoApplyTimerRef.current);
      autoApplyTimerRef.current = null;
    }
    const params = clearDepositModalParameters(readDepositNavigation());
    const preservedTerms = new URLSearchParams();
    for (const key of ["termDays", "termFromDays", "termToDays"])
      params.getAll(key).forEach((value) => preservedTerms.append(key, value));
    params.delete("cursor");
    params.delete("p");
    MANAGED_FILTER_KEYS.forEach((key) => params.delete(key));

    const nextAmountValue = overrides.amountValue ?? amountValue;
    if (readDepositAmount(String(nextAmountValue)) === null) return;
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
    if (overrides.termMode === undefined) {
      preservedTerms.forEach((value, key) => params.append(key, value));
    } else if (nextTermMode === "exact" && nextExactTermMonths.length > 0) {
      params.set("termDays", nextExactTermMonths.map(daysFromMonths).join(","));
    }
    if (overrides.termMode !== undefined && nextTermMode === "range") {
      params.set("termFromDays", daysFromMonths(nextRangeFromMonths));
      params.set("termToDays", daysFromMonths(nextRangeToMonths));
    }
    if (openingMode !== "") params.set("openingChannel", openingMode);
    if (minRate > 0) params.set("rateFrom", String(minRate));
    if (maxRate < 100) params.set("rateTo", String(maxRate));
    nextFacets.forEach((id) => params.append("filter", id));
    selectedBanks.forEach((slug) => params.append("bank", slug));

    commitDepositNavigation(params);
    startTransition(() => {
      router.replace(`/deposits?${params.toString()}#${revealResults ? "banks" : "catalog"}`, {
        scroll: revealResults
      });
    });
  }

  function applyPrimaryFilters(overrides: PrimaryFilterOverrides, delay = 0) {
    if (autoApplyTimerRef.current !== null) {
      window.clearTimeout(autoApplyTimerRef.current);
      autoApplyTimerRef.current = null;
    }

    if (delay === 0) {
      applyFilters(selectedFacets, undefined, overrides);
      return;
    }

    autoApplyTimerRef.current = window.setTimeout(() => {
      autoApplyTimerRef.current = null;
      applyFilters(selectedFacets, undefined, overrides);
    }, delay);
  }

  function changeAmount(value: string) {
    const nextAmountValue = readDepositAmount(value);
    setAmountInput(value);
    if (nextAmountValue === null) {
      const params = readDepositNavigation();
      const applied = new URLSearchParams(window.location.search).get("amount");
      if (applied === null) params.delete("amount");
      else params.set("amount", applied);
      stageDepositNavigation(params);
      if (autoApplyTimerRef.current !== null) window.clearTimeout(autoApplyTimerRef.current);
      autoApplyTimerRef.current = null;
      setIsAmountChanging(false);
      return;
    }
    const params = readDepositNavigation();
    params.set("amount", String(nextAmountValue));
    params.delete("p");
    params.delete("cursor");
    stageDepositNavigation(params);
    setIsAmountChanging(true);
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

  function selectExactTerms(nextExactTermMonths: number[]) {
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
    if (!rateIsValid || !amountIsValid) return;
    setIsAdvancedOpen(false);
    applyFilters(selectedFacets, typeof sort === "string" ? sort : undefined, {}, true);
  }

  function resetAdvancedFilters() {
    setSelectedFacets([]);
    setSelectedBanks(new Set());
    setOpeningMode("");
    setMinRate(0);
    setMaxRate(100);
  }

  function showPremiumProducts() {
    const nextFacets = [...new Set([...selectedFacets, "client:premium"])];
    setSelectedFacets(nextFacets);
    applyFilters(nextFacets);
  }

  return (
    <DepositFilterInsightContext.Provider value={{ insight, computing, resultView }}>
      <form
        aria-label="Фильтры каталога"
        className="deposit-finder"
        id="deposit-catalog-form"
        onSubmit={submitFilters}
        aria-busy={isUpdating}
      >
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
                value={amountInput}
                allowDecimals
                aria-invalid={!amountIsValid}
                aria-describedby={!amountIsValid ? "finder-amount-error" : undefined}
              />
              <CurrencyPicker
                currencies={currencies}
                onChange={changeCurrency}
                value={currencyValue}
              />
            </span>
            {!amountIsValid && (
              <small id="finder-amount-error" className="deposit-filter-error" role="status">
                Укажите сумму от 0,01 до 100 000 000.
              </small>
            )}
          </div>

          <TermPicker
            exactMonths={exactTermMonths}
            mode={termMode}
            onAny={selectAnyTerm}
            onExact={selectExactTerms}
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
              <strong>{isUpdating ? "…" : !amountIsValid ? "—" : (resultCount ?? "—")}</strong>
              {!amountIsValid
                ? "укажите сумму"
                : isUpdating
                  ? "обновляем"
                  : resultCount === null
                    ? "данные недоступны"
                    : depositResultCountLabel(resultCount, resultView)}
            </span>
            <button
              className="ui-button button-primary"
              disabled={!rateIsValid || !amountIsValid || isUpdating}
              type="submit"
            >
              {isUpdating ? "Обновляем подбор…" : "Показать предложения"}
            </button>
          </div>
        </div>

        {isPremiumEligible ? (
          <div aria-live="polite" className="deposit-finder-premium-eligibility" role="status">
            <span aria-hidden="true" className="deposit-finder-premium-eligibility__icon">
              <SystemIcon
                name={selectedFacets.includes("client:premium") ? "check" : "star"}
                size="sm"
              />
            </span>
            <span className="deposit-finder-premium-eligibility__copy">
              <strong>
                {selectedFacets.includes("client:premium")
                  ? "Премиум-продукты добавлены в подбор"
                  : "Вам доступны Премиум-продукты"}
              </strong>
              <small>
                При размещении от 3 млн ₽ банки предлагают специальные ставки и условия
                обслуживания.
              </small>
            </span>
            {selectedFacets.includes("client:premium") ? (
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

        <div className="deposit-finder-quick-options">
          <div
            className="deposit-finder-quick-options__choices"
            role="group"
            aria-label="Быстрые фильтры"
          >
            {quickChoices.map((choice) => {
              const selected = filterChoiceMode(choice, selectedFacets) !== "any";
              return (
                <button
                  key={choice.id}
                  type="button"
                  aria-pressed={selected}
                  disabled={isUpdating || !amountIsValid}
                  onClick={() => {
                    const next = toggleFilterChoice(choice, selectedFacets);
                    setSelectedFacets(next);
                    applyFilters(next);
                  }}
                >
                  {selected && <SystemIcon name="check" size="xs" />}
                  {filterChoiceMode(choice, selectedFacets) === "no"
                    ? `Исключено: ${choice.label}`
                    : choice.label}
                </button>
              );
            })}
          </div>
          <button
            aria-controls="deposit-finder-advanced"
            aria-haspopup="dialog"
            aria-expanded={isAdvancedOpen}
            className="deposit-finder-all-filters"
            disabled={isUpdating || !amountIsValid}
            onClick={openAdvancedFilters}
            type="button"
          >
            <SystemIcon name="sliders" size="sm" />
            Все фильтры
            {selectedFilterCount > 0 && (
              <span aria-label={`Выбрано фильтров: ${selectedFilterCount}`}>
                {selectedFilterCount}
              </span>
            )}
          </button>
        </div>

        <DepositFilterDialog
          isOpen={isAdvancedOpen}
          onClose={closeAdvancedFilters}
          onPanelChange={() => setParameterQuery("")}
          search={
            <label className="deposit-filter-search">
              <SystemIcon name="search" size="xs" />
              <input
                aria-label="Найти параметр"
                placeholder="Найти параметр"
                value={parameterQuery}
                onChange={(event) => setParameterQuery(event.target.value)}
              />
            </label>
          }
          searchResults={
            parameterQuery.trim() ? (
              <DepositFacetFilters
                catalog={facetCatalog}
                selected={selectedFacets}
                onChange={setSelectedFacets}
                choices={DEPOSIT_FILTER_CHOICES.map((choice) => choice.id)}
                title="Найденные параметры"
                query={parameterQuery}
              />
            ) : undefined
          }
          extras={<DepositFilterRecovery onChange={changeSelection} />}
          panels={[
            {
              id: "features",
              label: "Возможности",
              count: selectedChoices.filter((choice) =>
                QUICK_FILTER_IDS.includes(choice.id.replace(/^not:/, ""))
              ).length,
              content: (
                <>
                  <DepositFacetFilters
                    catalog={facetCatalog}
                    selected={selectedFacets}
                    onChange={setSelectedFacets}
                    choices={["replenishment", "withdrawal"]}
                    title="Как пользоваться деньгами"
                    description="Можно выбрать несколько условий"
                  />
                  <DepositFacetFilters
                    catalog={facetCatalog}
                    selected={selectedFacets}
                    onChange={setSelectedFacets}
                    choices={["monthly", "fixed"]}
                    title="Что важно в доходе"
                  />
                  {quickChoices.length === 0 && (
                    <p className="deposit-filter-empty">
                      Для выбранной суммы и срока этих возможностей пока нет. Попробуйте изменить
                      основные параметры.
                    </p>
                  )}
                </>
              )
            },
            {
              id: "banks",
              label: "Банки",
              count: selectedBanks.size,
              content: (
                <DepositFilterBanks
                  banks={banks}
                  selected={[...selectedBanks]}
                  counts={bankCounts}
                  onChange={(slugs) => setSelectedBanks(new Set(slugs))}
                />
              )
            },
            {
              id: "personal",
              label: "Для меня",
              count: selectedChoices.filter((choice) =>
                choice.ids.some(
                  (id) =>
                    id.replace(/^not:/, "").startsWith("client:") ||
                    id.replace(/^not:/, "").startsWith("access:")
                )
              ).length,
              content: (
                <>
                  <DepositFacetFilters
                    catalog={facetCatalog}
                    selected={selectedFacets}
                    onChange={setSelectedFacets}
                    choices={["base", "new", "salary", "pension", "premium"]}
                    title="Мой статус в банке"
                    description="Статус добавляет специальные предложения к обычным. Можно выбрать несколько. Дополнительные требования смотрите в карточке."
                  />
                  <DepositFacetFilters
                    catalog={facetCatalog}
                    selected={selectedFacets}
                    onChange={setSelectedFacets}
                    choices={["nonResident"]}
                    title="Резидентство"
                  />
                  {!availableFilterChoices(facetCatalog, selectedFacets).some((choice) =>
                    choice.ids.some(
                      (id) =>
                        id.replace(/^not:/, "").startsWith("client:") ||
                        id.replace(/^not:/, "").startsWith("access:")
                    )
                  ) && (
                    <p className="deposit-filter-empty">
                      Для выбранной суммы и срока специальных условий пока нет.
                    </p>
                  )}
                </>
              )
            },
            {
              id: "details",
              label: "Другие параметры",
              count:
                selectedChoices.filter(
                  (choice) =>
                    !QUICK_FILTER_IDS.includes(choice.id.replace(/^not:/, "")) &&
                    !choice.ids.some(
                      (id) =>
                        id.replace(/^not:/, "").startsWith("client:") ||
                        id.replace(/^not:/, "").startsWith("access:")
                    )
                ).length +
                Number(openingMode !== "") +
                Number(minRate > 0 || maxRate < 100),
              content: (
                <>
                  <fieldset className="deposit-filter-group">
                    <legend>Как открыть</legend>
                    <div
                      className="deposit-filter-segmented"
                      role="group"
                      aria-label="Способ открытия вклада"
                    >
                      {OPENING_OPTIONS.map((option) => (
                        <button
                          type="button"
                          key={option.value}
                          aria-pressed={openingMode === option.value}
                          onClick={() => setOpeningMode(option.value)}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <fieldset className="deposit-filter-group">
                    <legend>Ставка, % годовых</legend>
                    <div className="deposit-filter-rate-range">
                      <label>
                        <span>От</span>
                        <span>
                          <input
                            aria-invalid={!rateIsValid}
                            aria-label="Минимальная ставка"
                            min="0"
                            max="100"
                            step="0.1"
                            type="number"
                            inputMode="decimal"
                            placeholder="Любая"
                            value={minRate === 0 ? "" : minRate}
                            onChange={(event) => setMinRate(Number(event.target.value))}
                          />
                          <b>%</b>
                        </span>
                      </label>
                      <span aria-hidden="true">—</span>
                      <label>
                        <span>До</span>
                        <span>
                          <input
                            aria-invalid={!rateIsValid}
                            aria-label="Максимальная ставка"
                            min="0"
                            max="100"
                            step="0.1"
                            type="number"
                            inputMode="decimal"
                            placeholder="Любая"
                            value={maxRate === 100 ? "" : maxRate}
                            onChange={(event) =>
                              setMaxRate(
                                event.target.value === "" ? 100 : Number(event.target.value)
                              )
                            }
                          />
                          <b>%</b>
                        </span>
                      </label>
                    </div>
                    {!rateIsValid && (
                      <p className="deposit-filter-error" role="alert">
                        Укажите ставки от 0 до 100%. Значение «от» не должно превышать «до».
                      </p>
                    )}
                  </fieldset>
                  <DepositFacetFilters
                    catalog={facetCatalog}
                    selected={selectedFacets}
                    onChange={setSelectedFacets}
                    choices={["capitalization", "renewal", "preferential"]}
                    title="Дополнительные возможности"
                  />
                  <DepositFacetFilters
                    catalog={facetCatalog}
                    selected={selectedFacets}
                    onChange={setSelectedFacets}
                    choices={[
                      "maturity",
                      "dailyPayment",
                      "quarterly",
                      "annually",
                      "upfront",
                      "customPayment"
                    ]}
                    title="Другие сроки выплаты процентов"
                    description="Подойдёт любой из выбранных сроков, включая ежемесячную выплату."
                  />
                  <DepositFacetFilters
                    catalog={facetCatalog}
                    selected={selectedFacets}
                    onChange={setSelectedFacets}
                    choices={["dailyBalance", "minimumBalance", "principal"]}
                    title="Как начисляют проценты"
                    description="Подойдёт любой из выбранных вариантов"
                  />
                  {legacyChoices.length > 0 && (
                    <section className="deposit-filter-legacy">
                      <h3>Уточнения из вашей ссылки</h3>
                      <p>Эти условия сохранены. Нажмите на условие, чтобы убрать его.</p>
                      <div className="deposit-filter-selection">
                        {legacyChoices.map((choice) => (
                          <button
                            type="button"
                            key={choice.id}
                            aria-label={`Снять условие «${choice.label}»`}
                            onClick={() =>
                              setSelectedFacets(
                                selectedFacets.filter((id) => !choice.ids.includes(id))
                              )
                            }
                          >
                            {choice.label}
                            <SystemIcon name="close" size="xs" />
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                  <p className="deposit-filter-footnote">
                    Точные требования и ограничения каждого банка указаны в карточке продукта.
                  </p>
                </>
              )
            }
          ]}
          footer={
            <footer className="deposit-filter-dialog__footer">
              <div className="deposit-filter-preview" role="status" aria-live="polite">
                <strong>
                  {computing
                    ? "Считаем предложения…"
                    : !rateIsValid
                      ? "Проверьте диапазон ставок"
                      : previewCount > 0
                        ? `Подходит ${previewCount} ${depositResultCountLabel(previewCount, resultView)}`
                        : "Ничего не найдено"}
                </strong>
                <span>
                  {previewCount > 0
                    ? "Условия проверяются вместе"
                    : "Снимите часть условий или измените сумму и срок"}
                </span>
              </div>
              <button
                className="deposit-filter-text-button"
                type="button"
                onClick={resetAdvancedFilters}
                disabled={selectedFilterCount === 0}
              >
                Сбросить
              </button>
              <button
                className="ui-button button-primary"
                type="submit"
                disabled={!rateIsValid || isPending || computing}
              >
                Показать предложения
              </button>
            </footer>
          }
        />
      </form>
    </DepositFilterInsightContext.Provider>
  );
}
