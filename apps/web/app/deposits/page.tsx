import { DepositCatalogLink as Link } from "../components/deposit-catalog-link";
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
import { DepositOfferModals } from "../components/deposit-offer-modals";
import { DepositOfferCard } from "../components/deposit-offer-card";
import { PaginationControls } from "../components/pagination-controls";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { SiteSelect } from "../components/site-select";
import { SystemIcon } from "../components/system-icon";
import { getBanks, getDeposit, getDepositCurrencies, getDeposits } from "../../lib/catalog";
import {
  buildDepositFacets,
  compactDepositFacets,
  selectedDepositFacets,
  filterDepositFacets
} from "../../lib/deposit-facets";
import { DepositFilterIndex } from "../../lib/deposit-filter-index";
import { groupDepositProducts } from "../../lib/deposit-product-groups";
import {
  selectionUrl,
  clearDepositModalParameters,
  DEPOSIT_MODAL_PARAMETERS
} from "../../lib/deposit-filter-navigation";
import { selectedFilterChoices } from "../../lib/deposit-filter-choices";
import { matchesBankSearch, normalizeBankSearch } from "../../lib/bank-aliases";
import {
  depositCardKey,
  productModalTarget,
  sortDepositVariants
} from "../../lib/deposit-variants";
import { readDepositAmount, depositBankSlugs } from "../../lib/deposit-filter-input";
import { getPublicSiteSettings, pageMetadata } from "../../lib/site-settings";
import { depositResultView, depositResultCountLabel } from "../../lib/deposit-result-view";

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
    ["daily", "monthly", "calendar_monthly", "quarterly", "annually", "at_maturity"].includes(value)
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
  bankSlug?: string,
  facetIds: string[] = []
): string {
  const query = new URLSearchParams();
  const removedKeys = new Set(["cursor", "p", ...DEPOSIT_MODAL_PARAMETERS, ...keys]);

  for (const [key, rawValue] of Object.entries(params)) {
    if (removedKeys.has(key)) continue;
    const source = (Array.isArray(rawValue) ? rawValue : [rawValue]).filter(
      (value): value is string => value !== undefined
    );
    for (const value of key === "bank" ? depositBankSlugs(source) : source) {
      if (
        value !== undefined &&
        (key !== "bank" || value !== bankSlug) &&
        (key !== "filter" || !facetIds.includes(value))
      )
        query.append(key, value);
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
  const rawAmount = first(params.amount, "500000");
  const parsedAmount = readDepositAmount(rawAmount);
  const resultView = depositResultView(first(params.view, ""));
  const showAllRates = resultView === "rates";
  const filterStateKey = searchParametersKey(params);
  const requestedCurrency = first(params.currency, "RUB").toUpperCase();
  const [availableCurrencyCodes, allBanks, siteSettings] = await Promise.all([
    getDepositCurrencies(),
    getBanks(),
    getPublicSiteSettings()
  ]);
  const currencyCodes =
    availableCurrencyCodes.length > 0
      ? [
          ...new Set([
            ...availableCurrencyCodes,
            ...(/^[A-Z]{3}$/.test(requestedCurrency) ? [requestedCurrency] : [])
          ])
        ]
      : [/^[A-Z]{3}$/.test(requestedCurrency) ? requestedCurrency : "RUB"];
  const fallbackCurrency = currencyCodes.includes("RUB") ? "RUB" : currencyCodes[0]!;
  const selectedCurrency = currencyCodes.includes(requestedCurrency)
    ? requestedCurrency
    : fallbackCurrency;
  const filters = {
    accrualBalance: (params.accrualBalance === "daily" ||
    params.accrualBalance === "minimum_monthly" ||
    params.accrualBalance === "principal"
      ? params.accrualBalance
      : "") as "" | "daily" | "minimum_monthly" | "principal",
    amount: parsedAmount === null ? rawAmount : String(parsedAmount),
    autoRenewal: enabled(params.autoRenewal),
    bankSlugs: depositBankSlugs(values(params.bank)),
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
  const modalId = first(params.modal, first(params.deposit, ""));
  const modalVariant = first(params.variant, "");
  const [baseDeposits, modalOffer] = await Promise.all([
    parsedAmount === null
      ? Promise.resolve({ items: [], pageInfo: { hasNextPage: false, nextCursor: null } })
      : getDeposits({
          ...filters,
          bankSlugs: [],
          openingChannel: "",
          rateFrom: "",
          rateTo: "",
          accrualBalance: "",
          interestPaymentFrequency: "",
          earlyTerminationRule: "",
          autoRenewal: false,
          capitalization: false,
          replenishment: false,
          partialWithdrawal: false,
          nonResident: false,
          premium: false,
          salary: false,
          pension: false
        }),
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(modalId)
      ? getDeposit(modalId)
      : Promise.resolve(null)
  ]);
  const q = first(params.q, "").trim();
  const normalizedQuery = normalizeBankSearch(q);
  const bankDirectory = new Map(allBanks.map((bank) => [bank.slug, bank]));
  const matchingBanks = new Set(
    q ? allBanks.filter((bank) => matchesBankSearch(bank, q)).map((bank) => bank.slug) : []
  );
  const baselineItems = (baseDeposits?.items ?? []).filter(
    (item) =>
      !q ||
      normalizeBankSearch(item.product.name).includes(normalizedQuery) ||
      matchingBanks.has(item.bank.slug) ||
      (!bankDirectory.has(item.bank.slug) && matchesBankSearch(item.bank, q))
  );
  const facetCatalog = buildDepositFacets(baselineItems, parsedAmount ?? 0);
  const selectedFacetIds = selectedDepositFacets(filters, values(params.filter));
  const selection = {
    ids: selectedFacetIds,
    banks: filters.bankSlugs,
    opening: filters.openingChannel,
    minRate: filters.rateFrom ? Number(filters.rateFrom) : 0,
    maxRate: filters.rateTo ? Number(filters.rateTo) : 100
  };
  const filterIndex = new DepositFilterIndex(facetCatalog, resultView);
  const matchingKeys = filterIndex.keys(selection);
  const recoveries = matchingKeys.size ? [] : filterIndex.recoveries(selection);
  const deposits =
    baseDeposits === null
      ? null
      : {
          ...baseDeposits,
          items: sortDepositVariants(
            filterDepositFacets(baselineItems, facetCatalog, selection, matchingKeys),
            filters
          )
        };
  const availableBanks = new Set(facetCatalog.entries.map((entry) => entry.bank));
  const banks = allBanks.filter(
    (bank) => availableBanks.has(bank.slug) || filters.bankSlugs.includes(bank.slug)
  );
  const bankOptions = banks.map(({ logoUrl, name, publicId, shortName, slug }) => ({
    logoUrl,
    name,
    publicId,
    shortName,
    slug
  }));
  const amount = Number(filters.amount) || 0;
  const paymentFilterLabels: Record<DepositInterestPaymentFrequency, string> = {
    daily: "Выплата ежедневно",
    annually: "Выплата ежегодно",
    at_maturity: "Выплата в конце срока",
    monthly: "Выплата ежемесячно",
    calendar_monthly: "Выплата за календарный месяц",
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
    ...selectedFilterChoices(values(params.filter), facetCatalog).map((choice) => ({
      href: removeFilterHref(params, [], undefined, choice.ids),
      id: `facet-${choice.id}`,
      label: choice.label
    })),
    filters.accrualBalance
      ? {
          href: removeFilterHref(params, ["accrualBalance"]),
          id: "accrualBalance",
          label:
            filters.accrualBalance === "principal"
              ? "На сумму вклада"
              : filters.accrualBalance === "daily"
                ? "Ежедневный остаток"
                : "Минимальный остаток"
        }
      : null,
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
          label: "Получающим пенсию в банке"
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
  const displayItems = deposits?.items ?? [];

  const groupedProducts = groupDepositProducts(displayItems);
  const resultItems = showAllRates ? displayItems : groupedProducts.map((group) => group.best);
  const currentQuery = clearDepositModalParameters(
    new URLSearchParams(searchParametersKey(params).replace(/^default-filters$/, ""))
  ).toString();
  const viewHref = (rates: boolean) => {
    const query = new URLSearchParams(currentQuery);
    query.delete("p");
    if (rates) query.delete("view");
    else query.set("view", "products");
    return `/deposits?${query}#banks`;
  };
  const totalPages = Math.max(1, Math.ceil(resultItems.length / 20));
  const requestedPage = Number(first(params.p, "1"));
  const currentPage =
    Number.isInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, totalPages) : 1;
  const startIndex = (currentPage - 1) * 20;
  const pageItems = resultItems.slice(startIndex, startIndex + 20);
  const linkedModal = modalOffer
    ? productModalTarget(modalOffer, {
        ...(modalVariant ? { variantId: modalVariant } : {}),
        ...(Number(filters.termDays) > 0 ? { termDays: Number(filters.termDays) } : {})
      })
    : null;
  const needsLinkedModal =
    linkedModal &&
    !pageItems.some(
      (item) =>
        item.publicId === modalId &&
        (modalVariant
          ? item.offer.variantKey === modalVariant
          : item.offer.primaryVariant !== false)
    );

  const siteUrl = siteSettings.seo.siteUrl.replace(/\/$/, "");
  const collectionSchema = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    description: "Сравнение процентных ставок по банковским вкладам и накопительным счетам",
    mainEntity: {
      "@type": "ItemList",
      name: "Список банковских вкладов",
      numberOfItems: displayItems.length,
      itemListElement: pageItems.map((item, index) => ({
        "@type": "ListItem",
        position: startIndex + index + 1,
        name: `${item.bank.name} — ${item.product.name}`,
        url: `${siteUrl}/deposits/${encodeURIComponent(item.publicId)}`
      }))
    },
    name: "Вклады банков России",
    url: `${siteUrl}/deposits`
  };

  return (
    <>
      <script
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(collectionSchema).replace(/</g, "\\u003c")
        }}
        type="application/ld+json"
      />
      <SiteHeader />
      <main className="catalog-page deposits-page">
        <h1 className="visually-hidden">Вклады и накопительные счета</h1>
        <section aria-label="Подбор вклада" className="deposit-category-hero" id="catalog">
          <div className="catalog-container">
            <BankUiDepositFinder
              amount={filters.amount}
              banks={bankOptions}
              currencies={currencyOptions}
              currency={filters.currency}
              facetCatalog={compactDepositFacets(facetCatalog, selectedFacetIds)}
              initialFacetIds={selectedFacetIds}
              initialOpeningMode={filters.openingChannel}
              initialProduct={filters.productType}
              initialRateFrom={filters.rateFrom}
              initialRateTo={filters.rateTo}
              initialSelectedBanks={filters.bankSlugs}
              initialTermDays={filters.termDays}
              initialTermFromDays={filters.termFromDays}
              initialTermToDays={filters.termToDays}
              key={filterStateKey}
              resultCount={deposits === null ? null : resultItems.length}
              resultView={resultView}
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
                  {activeFilters.length === 0 ? null : (
                    <div aria-label="Активные фильтры" className="catalog-filter-chips">
                      {activeFilters.map((filter) => (
                        <Link
                          aria-label={`Убрать фильтр «${filter.label}»`}
                          className="catalog-filter-chip"
                          data-premium={filter.id === "premium" ? "true" : undefined}
                          href={filter.href}
                          baseQuery={currentQuery}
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
                  <div className="catalog-result-view" role="group" aria-label="Вид результатов">
                    <Link
                      href={viewHref(true)}
                      baseQuery={currentQuery}
                      replaceKeys={["view", "p", "cursor"]}
                      aria-current={showAllRates ? "true" : undefined}
                    >
                      Все ставки
                    </Link>
                    <Link
                      href={viewHref(false)}
                      baseQuery={currentQuery}
                      replaceKeys={["view", "p", "cursor"]}
                      aria-current={!showAllRates ? "true" : undefined}
                    >
                      По продуктам
                    </Link>
                  </div>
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

              {parsedAmount === null ? (
                <div className="catalog-empty" role="status">
                  Укажите корректную сумму размещения от 0,01 до 100 000 000.
                </div>
              ) : deposits === null ? (
                <div className="catalog-empty" role="status">
                  API каталога временно недоступен. Обновите страницу позже.
                </div>
              ) : displayItems.length === 0 ? (
                <div className="catalog-empty" role="status">
                  <strong>По этим параметрам ничего не найдено</strong>
                  <p>Измените сумму, срок или снимите один из фильтров.</p>
                  {recoveries.length > 0 && (
                    <div className="deposit-filter-recovery">
                      <strong>Можно изменить один параметр</strong>
                      <div>
                        {recoveries.map((recovery) => (
                          <Link
                            key={recovery.label}
                            href={selectionUrl(currentQuery, recovery.selection)}
                            baseQuery={currentQuery}
                          >
                            {recovery.label} · {recovery.count}{" "}
                            {depositResultCountLabel(recovery.count, resultView)}
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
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
                        key={depositCardKey(item)}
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
      {needsLinkedModal && (
        <div hidden>
          <DepositOfferModals item={linkedModal} amount={amount || 500000} />
        </div>
      )}
      <SiteFooter />
    </>
  );
}
