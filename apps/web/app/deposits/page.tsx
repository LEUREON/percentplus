import Link from "next/link";
import type { Metadata } from "next";
import type {
  DepositEarlyTerminationRule,
  DepositInterestPaymentFrequency,
  DepositProductType,
  DepositSort
} from "@bank-scanner/contracts/catalog";

import { BankUiDepositFinder } from "../components/bank-ui-deposit-finder";
import { CatalogSearch } from "../components/catalog-search";
import { ConfiguredAdSlot } from "../components/configured-ad-slot";
import { DepositOfferCard } from "../components/deposit-offer-card";
import { PaginationControls } from "../components/pagination-controls";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { SiteSelect } from "../components/site-select";
import { SystemIcon } from "../components/system-icon";
import { getBanks, getDepositCurrencies, getDeposits } from "../../lib/catalog";
import { matchesBankSearch } from "../../lib/bank-aliases";
import { isPremiumDepositOffer } from "../../lib/premium-deposit";
import { pageMetadata } from "../../lib/site-settings";
import { formatCurrency } from "../../lib/currency";
import { calculateNominalIncome } from "../../lib/deposit-income";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("deposits");
}

const depositSortOptions = [
  { label: "Выше ставка", value: "rate_desc" },
  { label: "Выше доход", value: "income_desc" },
  { label: "Ниже ставка", value: "rate_asc" },
  { label: "Ниже сумма", value: "amount_asc" },
  { label: "Короче срок", value: "term_asc" }
] as const;

interface HomePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function first(value: string | string[] | undefined, fallback: string): string {
  return typeof value === "string" && value.length > 0 ? value : fallback;
}

function enabled(value: string | string[] | undefined): boolean {
  return value === "true" || value === "1";
}

function values(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value;
  return typeof value === "string" && value.length > 0 ? [value] : [];
}

function depositSort(value: string | string[] | undefined): DepositSort {
  return typeof value === "string" &&
    ["income_desc", "rate_desc", "rate_asc", "amount_asc", "term_asc"].includes(value)
    ? (value as DepositSort)
    : "rate_desc";
}

function paymentFrequency(
  value: string | string[] | undefined
): DepositInterestPaymentFrequency | "" {
  return typeof value === "string" &&
    ["monthly", "quarterly", "annually", "at_maturity"].includes(value)
    ? (value as DepositInterestPaymentFrequency)
    : "";
}

function earlyTerminationRule(
  value: string | string[] | undefined
): DepositEarlyTerminationRule | "" {
  return typeof value === "string" && ["demand_rate", "preferential", "custom"].includes(value)
    ? (value as DepositEarlyTerminationRule)
    : "";
}

function depositProductType(value: string | string[] | undefined): DepositProductType | "" {
  return typeof value === "string" && ["deposit", "savings_account"].includes(value)
    ? (value as DepositProductType)
    : "";
}

function openingChannel(value: string | string[] | undefined): "" | "branch" | "mobile" | "online" {
  if (value === "branch") return "branch";
  if (value === "mobile") return "mobile";
  if (value === "online") return "online";
  return "";
}

function formatTerm(days: number): string {
  if (days >= 28 && days <= 1_100) return `${Math.max(1, Math.round(days / 30.4))} мес.`;
  return `${days} дн.`;
}

function formatExactTermFilter(value: string): string {
  const terms = value
    .split(",")
    .map(Number)
    .filter((term) => Number.isFinite(term) && term > 0);
  if (terms.length === 1) return `Срок ${formatTerm(terms[0]!)}`;
  if (terms.length <= 3) return `Сроки ${terms.map(formatTerm).join(", ")}`;
  return `Сроки: выбрано ${terms.length}`;
}

function hasQueryParameter(
  params: Record<string, string | string[] | undefined>,
  key: string
): boolean {
  const value = params[key];
  return Array.isArray(value) ? value.length > 0 : typeof value === "string" && value.length > 0;
}

function removeFilterHref(
  params: Record<string, string | string[] | undefined>,
  keys: string[],
  bankSlug?: string
): string {
  const query = new URLSearchParams();
  const removedKeys = new Set(["cursor", ...keys]);

  for (const [key, rawValue] of Object.entries(params)) {
    if (removedKeys.has(key)) continue;
    for (const value of Array.isArray(rawValue) ? rawValue : [rawValue]) {
      if (value !== undefined && (key !== "bank" || value !== bankSlug)) query.append(key, value);
    }
  }

  const serialized = query.toString();
  return `/deposits${serialized.length > 0 ? `?${serialized}` : ""}#catalog`;
}

function searchParametersKey(params: Record<string, string | string[] | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, rawValue] of Object.entries(params)) {
    for (const value of Array.isArray(rawValue) ? rawValue : [rawValue]) {
      if (value !== undefined) query.append(key, value);
    }
  }
  return query.toString() || "default-filters";
}

interface ActiveFilter {
  href: string;
  id: string;
  label: string;
}

export default async function DepositsPage({ searchParams }: HomePageProps) {
  const params = await searchParams;
  const filterStateKey = searchParametersKey(params);
  const requestedCurrency = first(params.currency, "RUB").toUpperCase();
  const [availableCurrencyCodes, allBanks] = await Promise.all([
    getDepositCurrencies(),
    getBanks()
  ]);
  const currencyCodes =
    availableCurrencyCodes.length > 0
      ? availableCurrencyCodes
      : [/^[A-Z]{3}$/.test(requestedCurrency) ? requestedCurrency : "RUB"];
  const fallbackCurrency = currencyCodes.includes("RUB") ? "RUB" : currencyCodes[0]!;
  const selectedCurrency = currencyCodes.includes(requestedCurrency)
    ? requestedCurrency
    : fallbackCurrency;
  const filters = {
    amount: first(params.amount, "500000"),
    autoRenewal: enabled(params.autoRenewal),
    bankSlugs: values(params.bank),
    capitalization: enabled(params.capitalization),
    currency: selectedCurrency,
    earlyTerminationRule: earlyTerminationRule(params.earlyTerminationRule),
    interestPaymentFrequency: paymentFrequency(params.interestPaymentFrequency),
    nonResident: enabled(params.nonResident),
    openingChannel: openingChannel(params.openingChannel),
    partialWithdrawal: enabled(params.partialWithdrawal),
    pension: enabled(params.pension),
    premium: enabled(params.premium),
    productType: depositProductType(params.productType),
    rateFrom: first(params.rateFrom, ""),
    rateTo: first(params.rateTo, ""),
    replenishment: enabled(params.replenishment),
    salary: enabled(params.salary),
    sort: depositSort(params.sort),
    termDays: first(params.termDays, ""),
    termFromDays: first(params.termFromDays, ""),
    termToDays: first(params.termToDays, "")
  };
  const cursor = first(params.cursor, "");
  const catalogFilters = filters.premium ? { ...filters, amount: "" } : filters;
  const deposits = await getDeposits(catalogFilters, cursor.length > 0 ? cursor : undefined);
  const banks = allBanks.filter((bank) => bank.hasActiveDeposits);
  const bankOptions = banks.map(({ logoUrl, name, publicId, shortName, slug }) => ({
    logoUrl,
    name,
    publicId,
    shortName,
    slug
  }));
  const amount = Number(filters.amount) || 0;
  const paymentFilterLabels: Record<DepositInterestPaymentFrequency, string> = {
    annually: "Выплата ежегодно",
    at_maturity: "Выплата в конце срока",
    monthly: "Выплата ежемесячно",
    quarterly: "Выплата ежеквартально",
    upfront: "Выплата в начале срока"
  };
  const terminationFilterLabels: Record<DepositEarlyTerminationRule, string> = {
    custom: "Особое досрочное расторжение",
    demand_rate: "Расторжение по ставке до востребования",
    preferential: "Льготное досрочное расторжение"
  };
  const currencyDisplayNames = new Intl.DisplayNames(["ru-RU"], { type: "currency" });
  const currencyOptions = currencyCodes.map((value) => {
    const localizedName = currencyDisplayNames.of(value) ?? value;
    const label = `${localizedName.charAt(0).toLocaleUpperCase("ru-RU")}${localizedName.slice(1)}`;
    let symbol = value;

    try {
      symbol =
        new Intl.NumberFormat("ru-RU", {
          currency: value,
          currencyDisplay: "narrowSymbol",
          style: "currency"
        })
          .formatToParts(0)
          .find((part) => part.type === "currency")?.value ?? value;
    } catch {
      symbol = value;
    }

    return { label, symbol, value };
  });
  const currencyFilterLabels = Object.fromEntries(
    currencyOptions.map(({ label, value }) => [value, label])
  );
  const activeFilters = [
    filters.replenishment
      ? {
          href: removeFilterHref(params, ["replenishment"]),
          id: "replenishment",
          label: "С пополнением"
        }
      : null,
    filters.partialWithdrawal
      ? {
          href: removeFilterHref(params, ["partialWithdrawal"]),
          id: "partialWithdrawal",
          label: "С частичным снятием"
        }
      : null,
    filters.capitalization
      ? {
          href: removeFilterHref(params, ["capitalization"]),
          id: "capitalization",
          label: "С капитализацией"
        }
      : null,
    filters.autoRenewal
      ? {
          href: removeFilterHref(params, ["autoRenewal"]),
          id: "autoRenewal",
          label: "С пролонгацией"
        }
      : null,
    filters.nonResident
      ? {
          href: removeFilterHref(params, ["nonResident"]),
          id: "nonResident",
          label: "Доступно нерезидентам"
        }
      : null,
    filters.premium
      ? {
          href: removeFilterHref(params, ["premium"]),
          id: "premium",
          label: "Для премиум-клиентов"
        }
      : null,
    filters.salary
      ? {
          href: removeFilterHref(params, ["salary"]),
          id: "salary",
          label: "Для зарплатных клиентов"
        }
      : null,
    filters.pension
      ? {
          href: removeFilterHref(params, ["pension"]),
          id: "pension",
          label: "Для пенсионеров"
        }
      : null,
    filters.openingChannel === "online"
      ? {
          href: removeFilterHref(params, ["openingChannel"]),
          id: "openingChannel",
          label: "Открытие онлайн"
        }
      : filters.openingChannel === "mobile"
        ? {
            href: removeFilterHref(params, ["openingChannel"]),
            id: "openingChannel",
            label: "Открытие в приложении"
          }
        : filters.openingChannel === "branch"
          ? {
              href: removeFilterHref(params, ["openingChannel"]),
              id: "openingChannel",
              label: "Открытие в отделении"
            }
          : null,
    filters.interestPaymentFrequency === ""
      ? null
      : {
          href: removeFilterHref(params, ["interestPaymentFrequency"]),
          id: "interestPaymentFrequency",
          label: paymentFilterLabels[filters.interestPaymentFrequency]
        },
    filters.earlyTerminationRule === ""
      ? null
      : {
          href: removeFilterHref(params, ["earlyTerminationRule"]),
          id: "earlyTerminationRule",
          label: terminationFilterLabels[filters.earlyTerminationRule]
        },
    hasQueryParameter(params, "productType")
      ? {
          href: removeFilterHref(params, ["productType"]),
          id: "productType",
          label:
            filters.productType === "savings_account"
              ? "Только накопительные счета"
              : "Только вклады"
        }
      : null,
    filters.rateFrom.length > 0 || filters.rateTo.length > 0
      ? {
          href: removeFilterHref(params, ["rateFrom", "rateTo"]),
          id: "rate",
          label: `Ставка ${filters.rateFrom.length > 0 ? `от ${filters.rateFrom.replace(".", ",")}%` : ""}${filters.rateFrom.length > 0 && filters.rateTo.length > 0 ? " " : ""}${filters.rateTo.length > 0 ? `до ${filters.rateTo.replace(".", ",")}%` : ""}`
        }
      : null,
    hasQueryParameter(params, "currency")
      ? {
          href: removeFilterHref(params, ["currency"]),
          id: "currency",
          label: currencyFilterLabels[filters.currency] ?? filters.currency
        }
      : null,
    hasQueryParameter(params, "termDays") ||
    hasQueryParameter(params, "termFromDays") ||
    hasQueryParameter(params, "termToDays")
      ? {
          href: removeFilterHref(params, ["termDays", "termFromDays", "termToDays"]),
          id: "term",
          label: hasQueryParameter(params, "termDays")
            ? formatExactTermFilter(filters.termDays)
            : `Срок ${filters.termFromDays.length > 0 ? `от ${formatTerm(Number(filters.termFromDays))}` : ""}${filters.termFromDays.length > 0 && filters.termToDays.length > 0 ? " " : ""}${filters.termToDays.length > 0 ? `до ${formatTerm(Number(filters.termToDays))}` : ""}`
        }
      : null,
    ...banks
      .filter((bank) => filters.bankSlugs.includes(bank.slug))
      .map((bank) => ({
        href: removeFilterHref(params, [], bank.slug),
        id: `bank-${bank.slug}`,
        label: bank.shortName ?? bank.name
      }))
  ].filter((item): item is ActiveFilter => item !== null);
  const termFilterSet =
    hasQueryParameter(params, "termDays") ||
    hasQueryParameter(params, "termFromDays") ||
    hasQueryParameter(params, "termToDays");

  let displayItems = deposits?.items ?? [];

  // Разделение на базовые и премиум карточки
  const splitItems: typeof displayItems = [];
  for (const item of displayItems) {
    if (item.offer.premium && !item.offer.premiumOnly) {
      // Карточка с надбавкой для премиума (две плашки)
      
      // Премиум плашка (бордовая)
      splitItems.push({
        ...item,
        publicId: `${item.publicId}-premium`,
        offer: {
          ...item.offer,
          premium: true // Оставляем true, будет бордовой
        }
      });

      // Базовая плашка (обычная) - показываем только если не включен фильтр премиум
      if (!filters.premium) {
        const baseRates = item.offer.rates.filter(r => r.rateKind !== "premium");
        let baseMatchedRate = item.offer.matchedRate;
        const matchedBaseRate = baseRates.find(r => 
          r.termFromDays <= item.offer.matchedTermDays && r.termToDays >= item.offer.matchedTermDays
        ) || baseRates[0];

        if (matchedBaseRate) {
          baseMatchedRate = matchedBaseRate.nominalRate;
        }

        splitItems.push({
          ...item,
          offer: {
            ...item.offer,
            premium: false, // Обычная плашка (НЕ бордовая)
            rates: baseRates,
            matchedRate: baseMatchedRate
          }
        });
      }
    } else {
      splitItems.push(item);
    }
  }
  displayItems = splitItems;

  if (deposits && !termFilterSet) {
    const exploded: typeof displayItems = [];
    for (const item of displayItems) {
      const termMap = new Map<number, typeof item>();
      for (const rate of item.offer.rates) {
        const term = rate.termFromDays;
        const existing = termMap.get(term);
        if (!existing || Number(rate.nominalRate) > Number(existing.offer.matchedRate)) {
          termMap.set(term, {
            ...item,
            publicId: `${item.publicId}-${term}`,
            offer: {
              ...item.offer,
              matchedRate: rate.nominalRate,
              matchedTermDays: term
            }
          });
        }
      }
      if (termMap.size === 0) {
        exploded.push(item);
      } else {
        exploded.push(...Array.from(termMap.values()));
      }
    }

    exploded.sort((a, b) => {
      if (filters.sort === "income_desc") {
        const income = (item: typeof a) => calculateNominalIncome({
          amount: Number(filters.amount) || Number(item.offer.minAmount),
          nominalRate: Number(item.offer.matchedRate), termDays: item.offer.matchedTermDays,
          includeCapitalization: item.offer.capitalizationAvailable && item.offer.includeCapitalizationInRate,
          interestPaymentFrequency: item.offer.interestPaymentFrequency,
          capitalizationInterval: item.offer.capitalizationInterval,
          terms: item.offer.terms
        });
        return income(b) - income(a);
      } else if (filters.sort === "rate_desc") {
        return Number(b.offer.matchedRate) - Number(a.offer.matchedRate);
      } else if (filters.sort === "rate_asc") {
        return Number(a.offer.matchedRate) - Number(b.offer.matchedRate);
      } else if (filters.sort === "amount_asc") {
        return Number(a.offer.minAmount) - Number(b.offer.minAmount);
      } else if (filters.sort === "term_asc") {
        return a.offer.matchedTermDays - b.offer.matchedTermDays;
      }
      return 0;
    });

    displayItems = exploded;
  }

  if (filters.premium || filters.salary || filters.pension) {
    displayItems = displayItems.filter((item) => {
      const segmentText = [
        item.product.name,
        item.product.seoDescription,
        item.offer.conditionTitle,
        item.offer.specialConditions,
        ...item.offer.conditions.flatMap((condition) => [condition.title, condition.description])
      ]
        .filter((value): value is string => typeof value === "string")
        .join(" ")
        .toLocaleLowerCase("ru-RU");

      return (
        (!filters.premium || item.offer.audiences?.premium || isPremiumDepositOffer(item)) &&
        (!filters.salary || item.offer.audiences?.salary || /зарплат/.test(segmentText)) &&
        (!filters.pension || item.offer.audiences?.pension || /пенси/.test(segmentText))
      );
    });
  }

  const q = first(params.q, "");
  if (q) {
    const lowerQ = q.toLowerCase();
    displayItems = displayItems.filter(
      (item) =>
        item.product.name.toLowerCase().includes(lowerQ) || matchesBankSearch(item.bank, lowerQ)
    );
  }

  const totalPages = Math.max(1, Math.ceil(displayItems.length / 20));
  const requestedPage = Number(first(params.p, "1"));
  const currentPage =
    Number.isInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, totalPages) : 1;
  const startIndex = (currentPage - 1) * 20;
  const pageItems = displayItems.slice(startIndex, startIndex + 20);

  return (
    <>
      <SiteHeader />
      <main className="catalog-page deposits-page">
        <section
          aria-labelledby="deposit-finder-title"
          className="deposit-category-hero"
          id="catalog"
        >
          <div className="catalog-container">
            <BankUiDepositFinder
              amount={filters.amount}
              banks={bankOptions}
              currencies={currencyOptions}
              currency={filters.currency}
              initialAudiences={{
                nonResident: filters.nonResident,
                pension: filters.pension,
                premium: filters.premium,
                salary: filters.salary
              }}
              initialFeatures={{
                autoRenewal: filters.autoRenewal,
                capitalization: filters.capitalization,
                partialWithdrawal: filters.partialWithdrawal,
                replenishment: filters.replenishment
              }}
              initialOpeningMode={filters.openingChannel}
              initialProduct={filters.productType}
              initialRateFrom={filters.rateFrom}
              initialRateTo={filters.rateTo}
              initialSelectedBanks={filters.bankSlugs}
              initialTermDays={filters.termDays}
              initialTermFromDays={filters.termFromDays}
              initialTermToDays={filters.termToDays}
              key={filterStateKey}
              resultCount={deposits === null ? null : displayItems.length}
            />
            <ConfiguredAdSlot placementId="catalog_top" />
          </div>
        </section>
        <section className="catalog-content">
          <div className="catalog-container">
            <div className="catalog-results" id="banks">
              <div className="catalog-results-toolbar">
                <div className="catalog-results-toolbar__summary">
                  <h2>Подходящие предложения</h2>
                  <p className="catalog-calculation-context">
                    Расчёт на {formatCurrency(amount || 500_000, filters.currency)} · доход до
                    налога
                  </p>
                  {activeFilters.length === 0 ? null : (
                    <div aria-label="Активные фильтры" className="catalog-filter-chips">
                      {activeFilters.map((filter) => (
                        <Link
                          aria-label={`Убрать фильтр «${filter.label}»`}
                          className="catalog-filter-chip"
                          data-premium={filter.id === "premium" ? "true" : undefined}
                          href={filter.href}
                          key={filter.id}
                        >
                          {filter.label}
                          <SystemIcon name="close" size="xs" />
                        </Link>
                      ))}
                      <Link className="catalog-filter-chips__clear" href="/deposits#catalog">
                        Сбросить все
                      </Link>
                    </div>
                  )}
                </div>
                <div className="catalog-results-toolbar__controls">
                  <CatalogSearch defaultValue={q} />
                  <div className="catalog-results-toolbar__sort">
                    <SiteSelect
                      align="end"
                      ariaLabel="Сортировка вкладов"
                      className="catalog-results-toolbar__select"
                      defaultValue={filters.sort}
                      form="deposit-catalog-form"
                      name="sort"
                      autoSubmit
                      options={depositSortOptions}
                    />
                  </div>
                </div>
              </div>

              {deposits === null ? (
                <div className="catalog-empty" role="status">
                  API каталога временно недоступен. Обновите страницу позже.
                </div>
              ) : displayItems.length === 0 ? (
                <div className="catalog-empty" role="status">
                  <strong>По этим параметрам ничего не найдено</strong>
                  <p>Измените сумму, срок или снимите один из фильтров.</p>
                  <Link href="/deposits#catalog">Сбросить фильтры</Link>
                </div>
              ) : (
                <div className="catalog-offers">
                  {pageItems.flatMap((item, index) => {
                    const card = (
                      <DepositOfferCard
                        amount={amount}
                        featured={index === 0 && currentPage === 1}
                        item={item}
                        key={item.publicId}
                      />
                    );
                    const showAd = (index + 1) % 5 === 0 && index < pageItems.length - 1;
                    return showAd
                      ? [
                          card,
                          <ConfiguredAdSlot
                            key={`ad-banner-${index}`}
                            placementId="catalog_inline"
                          />
                        ]
                      : card;
                  })}
                </div>
              )}

              <PaginationControls
                currentPage={currentPage}
                params={params}
                totalPages={totalPages}
              />

              <div className="catalog-disclaimer">
                Доход рассчитан ориентировочно по номинальной ставке без учёта налогов и изменения
                условий банка. Перед открытием проверьте официальный источник.
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
