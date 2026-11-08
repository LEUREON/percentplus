"use client";

import { MoneyInput } from "@bank-scanner/ui/money-input";
import {
  SummaryItem,
  DetailSection,
  type DetailItem,
  DepositSecondaryActions
} from "./deposit-detail-presentation";
import { PublishedDepositModals } from "./published-deposit";

import { visibleProductActionLinks } from "@bank-scanner/contracts/product-editor";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type {
  DepositOfferCondition,
  PublicDepositOfferDetails,
  PublicDepositOfferListItem,
  PublicRateBand
} from "@bank-scanner/contracts/catalog";

import { formatCurrency } from "../../lib/currency";
import { calculateNominalIncome, nominalIncomeIsApproximate } from "../../lib/deposit-income";
import {
  calculateEffectiveDepositRate,
  depositTermsSummary
} from "@bank-scanner/contracts/deposit-rate";
import { BankMark } from "./bank-mark";
import type { CatalogFavoriteItem } from "./catalog-favorites";
import { Button } from "./ui/button";
import { SystemIcon } from "./system-icon";

const RATE_FORMATTER = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
const FOCUSABLE_SELECTOR =
  "a[href], button:not([disabled]), input:not([disabled]), summary, [tabindex]:not([tabindex='-1'])";
const SOVCOMBANK_PDS_URL =
  "https://sovcombank.ru/solutions/private/programma-dolgosrochnih-sberezhenii";
const MODAL_QUERY_PARAM = "modal";
const MODAL_AMOUNT_QUERY_PARAM = "calcAmount";
const MODAL_TERM_QUERY_PARAM = "calcTermDays";
const MODAL_RATE_QUERY_PARAM = "calcRateBand";
const MODAL_STATE_EVENT = "bank-scanner:deposit-modal-state";

interface RateTermRow {
  bands: PublicRateBand[];
  key: string;
  termFromDays: number;
  termToDays: number;
}

interface DepositModalConfiguration {
  amount?: number | undefined;
  rateBandKey?: string | undefined;
  termDays?: number | undefined;
}

interface ResolvedDepositModalConfiguration {
  amount: number;
  rateBandKey: string;
  termDays: number;
}

function favoritePublicId(publicId: string): string {
  return publicId.length > 36 ? publicId.slice(0, 36) : publicId;
}

function modalMatchesPublicId(modalPublicId: string | null, publicId: string): boolean {
  return modalPublicId !== null && favoritePublicId(modalPublicId) === favoritePublicId(publicId);
}

function parsePositiveInteger(value: string | null): number | undefined {
  if (value === null || !/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function readDepositModalConfiguration(href: string, publicId: string): DepositModalConfiguration {
  try {
    const url = new URL(href, window.location.origin);
    const modalPublicId = url.searchParams.get(MODAL_QUERY_PARAM);
    if (!modalMatchesPublicId(modalPublicId, publicId)) return {};

    return {
      amount: parsePositiveInteger(url.searchParams.get(MODAL_AMOUNT_QUERY_PARAM)),
      rateBandKey: url.searchParams.get(MODAL_RATE_QUERY_PARAM) ?? undefined,
      termDays: parsePositiveInteger(url.searchParams.get(MODAL_TERM_QUERY_PARAM))
    };
  } catch {
    return {};
  }
}

function setModalConfiguration(
  url: URL,
  publicId: string,
  configuration: ResolvedDepositModalConfiguration
): void {
  url.searchParams.set(MODAL_QUERY_PARAM, publicId);
  url.searchParams.set(MODAL_AMOUNT_QUERY_PARAM, String(configuration.amount));
  url.searchParams.set(MODAL_TERM_QUERY_PARAM, String(configuration.termDays));
  url.searchParams.set(MODAL_RATE_QUERY_PARAM, configuration.rateBandKey);
}

function canonicalDepositModalHref(
  baseHref: string,
  publicId: string,
  configuration: ResolvedDepositModalConfiguration
): string {
  const baseUrl = new URL(baseHref, window.location.origin);
  const url = new URL("/deposits", window.location.origin);
  if (baseUrl.pathname === "/deposits") url.search = baseUrl.search;
  setModalConfiguration(url, publicId, configuration);
  url.hash = "catalog";
  return `${url.pathname}${url.search}${url.hash}`;
}

function clearDepositModalUrl(): void {
  const url = new URL(window.location.href);
  url.searchParams.delete(MODAL_QUERY_PARAM);
  url.searchParams.delete(MODAL_AMOUNT_QUERY_PARAM);
  url.searchParams.delete(MODAL_TERM_QUERY_PARAM);
  url.searchParams.delete(MODAL_RATE_QUERY_PARAM);
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  window.dispatchEvent(new Event(MODAL_STATE_EVENT));
}

function formatDays(days: number): string {
  if (days >= 28 && days <= 1_100) return `${Math.max(1, Math.round(days / 30.4))} мес.`;
  return `${days} дн.`;
}

function formatTermRange(fromDays: number, toDays: number): string {
  const fromLabel = formatDays(fromDays);
  const toLabel = formatDays(toDays);
  return fromDays === toDays || fromLabel === toLabel ? fromLabel : `${fromLabel}–${toLabel}`;
}

function rateBandKey(band: PublicRateBand): string {
  return [
    band.termFromDays,
    band.termToDays,
    band.amountFrom,
    band.amountTo ?? "",
    band.nominalRate,
    band.rateKind,
    band.conditionGroup ?? ""
  ].join(":");
}

function initialRateBandKey(
  rateBands: PublicRateBand[],
  matchedRate: string,
  matchedTermDays: number
): string {
  const matchedBand = rateBands.find(
    (band) =>
      matchedTermDays >= band.termFromDays &&
      matchedTermDays <= band.termToDays &&
      Number(band.nominalRate) === Number(matchedRate)
  );
  return matchedBand ? rateBandKey(matchedBand) : "";
}

function rateKindPriority(rateKind: string): number {
  return (
    { base: 0, conditional: 1, salary: 2, pensioner: 3, premium: 4, promotional: 5 }[rateKind] ?? 5
  );
}

function rateChoiceTitle(
  band: PublicRateBand,
  editorRow?: import("@bank-scanner/contracts/product-editor").ProductRateRow
): string {
  if (editorRow?.variantName) return editorRow.variantName;
  if (band.rateKind === "custom" && band.conditionGroup) {
    return band.conditionGroup.split("|#|")[0] || "Своя ставка";
  }
  return (
    {
      base: "Без дополнительных условий",
      conditional: "Повышенная ставка",
      promotional: "Специальная ставка",
      salary: "Для зарплатных клиентов",
      pensioner: "Для пенсионеров",
      premium: "Для премиум-клиентов"
    }[band.rateKind] ?? band.rateKind
  );
}

function rateConditionLabel(band: PublicRateBand): string {
  if (band.conditionGroup?.trim()) return band.conditionGroup.split("|#|")[0] || "";
  return (
    {
      base: "Базовая ставка",
      conditional: "При выполнении условий",
      promotional: "Промоусловия",
      salary: "Зарплатный клиент",
      pensioner: "Пенсионер",
      premium: "Премиум-клиент"
    }[band.rateKind] ?? band.rateKind
  );
}

function rateBandErrorMessage(
  amount: number,
  band: PublicRateBand,
  currencyCode: string
): string | null {
  const amountFrom = Number(band.amountFrom);
  const amountTo = band.amountTo === null ? null : Number(band.amountTo);
  if (amount < amountFrom) {
    return `Минимальная сумма для выбранной ставки — ${formatCurrency(amountFrom, currencyCode)}`;
  }
  if (amountTo !== null && amount > amountTo) {
    return `Максимальная сумма для выбранной ставки — ${formatCurrency(amountTo, currencyCode)}`;
  }
  return null;
}

function amountFitsRateBand(amount: number, band: PublicRateBand): boolean {
  const amountFrom = Number(band.amountFrom);
  const amountTo = band.amountTo === null ? null : Number(band.amountTo);
  return amount >= amountFrom && (amountTo === null || amount <= amountTo);
}

function rateChoiceDescription(
  band: PublicRateBand,
  editorRow?: import("@bank-scanner/contracts/product-editor").ProductRateRow
): string {
  if (editorRow?.customRateDescription) return editorRow.customRateDescription;
  if (band.rateKind === "custom" && band.conditionGroup) {
    const parts = band.conditionGroup.split("|#|");
    if (parts.length > 1) return parts[1] || "";
    return "";
  }
  if (band.conditionGroup?.trim()) return band.conditionGroup;

  if (band.rateKind === "base") {
    return "Подходит, если не хотите выполнять дополнительные требования.";
  }
  if (band.rateKind === "conditional") {
    return "Нужно выполнить условия банка. Они перечислены ниже.";
  }
  if (band.rateKind === "salary") {
    return "Специальная ставка для зарплатных клиентов.";
  }
  if (band.rateKind === "pensioner") {
    return "Специальная ставка для пенсионеров.";
  }
  if (band.rateKind === "premium") {
    return "Специальная ставка для премиум-клиентов.";
  }
  return rateConditionLabel(band);
}

function conditionReferenceUrl(
  bankName: string,
  title: string,
  description: string
): string | null {
  const conditionText = `${title} ${description}`.toLocaleLowerCase("ru-RU");
  const isPdsCondition = conditionText.includes("пдс") || conditionText.includes("долгосрочн");
  return isPdsCondition && bankName.toLocaleLowerCase("ru-RU").includes("совком")
    ? SOVCOMBANK_PDS_URL
    : null;
}

function paymentFrequency(value: string): string {
  return (
    {
      annually: "Ежегодно",
      at_maturity: "В конце срока",
      monthly: "Ежемесячно",
      calendar_monthly: "За календарный месяц",
      quarterly: "Ежеквартально",
      upfront: "В начале срока"
    }[value] ?? value
  );
}

function formatMaxAmount(offer: PublicDepositOfferListItem["offer"]): React.ReactNode {
  const kinds: Record<string, string> = {
    base: "Базовая",
    conditional: "При выполнении условий",
    premium: "Премиум клиентам",
    salary: "Зарплатным клиентам",
    pensioner: "Пенсионерам",
    promotional: "Промо",
    new_client: "Новым клиентам"
  };

  const maxByKind = new Map<string, { hasNull: boolean; max: number; originalKind: string }>();
  for (const rate of offer.rates || []) {
    const kindName =
      rate.rateKind === "custom"
        ? rate.conditionGroup
          ? (rate.conditionGroup.split("|#|")[0] ?? "Свой вариант")
          : "Свой вариант"
        : kinds[rate.rateKind] || "Базовая";
    const current = maxByKind.get(kindName) || {
      hasNull: false,
      max: 0,
      originalKind: rate.rateKind
    };
    if (rate.amountTo === null) {
      current.hasNull = true;
    } else {
      const val = Number(rate.amountTo);
      if (val > current.max) {
        current.max = val;
      }
    }
    maxByKind.set(kindName, current);
  }

  const orderPriority: Record<string, number> = {
    base: 1,
    conditional: 2,
    premium: 3,
    salary: 4,
    pensioner: 5,
    custom: 6
  };

  const sortedEntries = Array.from(maxByKind.entries()).sort((a, b) => {
    const pA = orderPriority[a[1].originalKind] || 99;
    const pB = orderPriority[b[1].originalKind] || 99;
    return pA - pB;
  });

  return (
    <span
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "6px",
        fontWeight: "normal",
        marginTop: "4px"
      }}
    >
      {sortedEntries.map(([kind, data], i) => (
        <span key={i} style={{ fontSize: "14px" }}>
          {kind}:{" "}
          <strong style={{ fontWeight: 600 }}>
            {data.hasNull
              ? "Без ограничений"
              : `до ${formatCurrency(data.max, offer.currencyCode)}`}
          </strong>
        </span>
      ))}
    </span>
  );
}

function formatOpeningAmount(offer: PublicDepositOfferListItem["offer"]): React.ReactNode {
  const normalized = new Set(offer.openingChannels.map((c: string) => c.toLowerCase()));
  const primary = offer.openingChannel.toLowerCase();

  const hasOnline =
    primary === "any" ||
    primary === "online" ||
    primary === "mobile" ||
    normalized.has("online") ||
    normalized.has("mobile");
  const hasBranch = primary === "any" || primary === "branch" || normalized.has("branch");

  return (
    <span
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "6px",
        fontWeight: "normal",
        marginTop: "4px"
      }}
    >
      <span style={{ fontSize: "14px" }}>
        Онлайн{" "}
        <strong style={{ fontWeight: 600 }}>
          {hasOnline
            ? `от ${formatCurrency(Number(offer.editorValues?.minAmountOnline ?? offer.minAmount), offer.currencyCode)}`
            : "Недоступно"}
        </strong>
      </span>
      <span style={{ fontSize: "14px" }}>
        Отделение{" "}
        <strong style={{ fontWeight: 600 }}>
          {hasBranch
            ? `от ${formatCurrency(Number(offer.branchMinAmount ?? offer.minAmount), offer.currencyCode)}`
            : "Недоступно"}
        </strong>
      </span>
      {(offer.atmMinAmount || primary === "atm") && (
        <span style={{ fontSize: "14px" }}>
          Банкомат{" "}
          <strong style={{ fontWeight: 600 }}>
            от {formatCurrency(Number(offer.atmMinAmount ?? offer.minAmount), offer.currencyCode)}
          </strong>
        </span>
      )}
    </span>
  );
}

function openingMethod(primary: string, channels: string[]): string {
  const normalized = new Set(channels.map((channel) => channel.toLowerCase()));
  const hasOnline = normalized.has("online") || normalized.has("mobile");
  const hasBranch = normalized.has("branch");
  if (primary === "atm") return "В банкомате";
  if (normalized.has("atm")) return "Онлайн, в отделении и в банкомате";
  if (primary === "any" || (hasOnline && hasBranch)) return "Онлайн и в отделении";
  if (primary === "branch" || hasBranch) return "В отделении";
  return "Онлайн";
}

function earlyTermination(value: string, rate?: string | null): string {
  const baseText =
    {
      custom: "Особые условия",
      demand_rate: "По ставке до востребования",
      preferential: "Льготное расторжение",
      special_conditions: "На специальных условиях",
      not_allowed: "Не предусмотрено"
    }[value] ?? value;
  if (rate && value !== "not_allowed") {
    return `${baseText} (${Number(rate)}%)`;
  }
  return baseText;
}

function PrimaryActions({
  links,
  fallbackUrl,
  title,
  bank
}: {
  links?: { label: string; url: string; isPrimary?: boolean }[] | null;
  fallbackUrl: string;
  title: string;
  bank: string;
}) {
  if (links && links.length > 0) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "8px", width: "100%", flex: 1 }}>
        {links.map((link, i) => (
          <a
            key={i}
            aria-label={`Перейти по ссылке «${link.label}» для вклада «${title}» в банк ${bank}`}
            className="ui-button button-primary deposit-details-primary-action"
            href={link.url}
            rel="nofollow noreferrer"
            target="_blank"
          >
            {link.label || "На сайт банка"}
            <SystemIcon name="chevronRight" size="xs" />
          </a>
        ))}
      </div>
    );
  }
  return (
    <a
      aria-label={`Перейти на сайт ${bank} для вклада «${title}»`}
      className="ui-button button-primary deposit-details-primary-action"
      href={fallbackUrl}
      rel="nofollow noreferrer"
      target="_blank"
    >
      На сайт банка
      <SystemIcon name="chevronRight" size="xs" />
    </a>
  );
}

function DepositDetailsDialog({
  amount: initialAmount,
  configurationHref,
  item,
  onClose
}: {
  amount: number;
  configurationHref?: string | undefined;
  item: PublicDepositOfferListItem;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [initialConfiguration] = useState(() =>
    readDepositModalConfiguration(configurationHref ?? window.location.href, item.publicId)
  );
  const [amount, setAmount] = useState(initialConfiguration.amount ?? initialAmount);
  const [deposit, setDeposit] = useState<PublicDepositOfferDetails | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [selectedRateBandKey, setSelectedRateBandKey] = useState(() => {
    const configuredKey = initialConfiguration.rateBandKey;
    return configuredKey && item.offer.rates.some((band) => rateBandKey(band) === configuredKey)
      ? configuredKey
      : initialRateBandKey(item.offer.rates, item.offer.matchedRate, item.offer.matchedTermDays);
  });
  const [selectedTermDays, setSelectedTermDays] = useState(
    initialConfiguration.termDays ?? item.offer.matchedTermDays
  );

  useEffect(() => {
    const selectedVariant = new URLSearchParams({
      effectiveRate: item.offer.effectiveRate ?? "",
      matchedRate: item.offer.matchedRate,
      matchedTermDays: String(item.offer.matchedTermDays)
    });
    let active = true;
    void fetch(`/api/deposits/${item.publicId}?${selectedVariant}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Deposit details are unavailable.");
        return (await response.json()) as PublicDepositOfferDetails;
      })
      .then((response) => {
        if (active) setDeposit(response);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [item]);

  useEffect(() => {
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || dialogRef.current === null) return;
      const focusable = [
        ...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ].filter((element) => !element.hidden && element.getClientRects().length > 0);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    window.requestAnimationFrame(() => dialogRef.current?.focus({ preventScroll: true }));
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      trigger?.focus();
    };
  }, [onClose]);

  const offer = deposit?.offer ?? item.offer;
  const publishedRateBands =
    deposit?.offer.rateBands && deposit.offer.rateBands.length > 0
      ? deposit.offer.rateBands
      : item.offer.rates;

  const sortedRateBands = [...publishedRateBands].sort(
    (left, right) =>
      left.termFromDays - right.termFromDays ||
      left.termToDays - right.termToDays ||
      rateKindPriority(left.rateKind) - rateKindPriority(right.rateKind) ||
      Number(left.amountFrom) - Number(right.amountFrom) ||
      Number(right.nominalRate) - Number(left.nominalRate)
  );
  const selectedRateBand =
    sortedRateBands.find((band) => rateBandKey(band) === selectedRateBandKey) ??
    sortedRateBands.find(
      (band) =>
        item.offer.matchedTermDays >= band.termFromDays &&
        item.offer.matchedTermDays <= band.termToDays &&
        Number(band.nominalRate) === Number(item.offer.matchedRate)
    ) ??
    null;
  const calculationTermDays = selectedRateBand
    ? Math.min(
        selectedRateBand.termToDays,
        Math.max(selectedRateBand.termFromDays, selectedTermDays)
      )
    : item.offer.matchedTermDays;
  const rate = Number(selectedRateBand?.nominalRate ?? item.offer.matchedRate);
  const effectiveRate = calculateEffectiveDepositRate({
    capitalizationAvailable: offer.capitalizationAvailable && offer.includeCapitalizationInRate,
    capitalizationInterval: offer.capitalizationInterval,
    interestPaymentFrequency: offer.interestPaymentFrequency,
    nominalRate: rate,
    termDays: calculationTermDays,
    terms: offer.terms
  });
  const selectedRateAvailable =
    selectedRateBand === null || amountFitsRateBand(amount, selectedRateBand);
  const rateRowsByTerm = new Map<string, RateTermRow>();
  for (const band of sortedRateBands) {
    const key = `${band.termFromDays}:${band.termToDays}`;
    const row = rateRowsByTerm.get(key) ?? {
      bands: [],
      key,
      termFromDays: band.termFromDays,
      termToDays: band.termToDays
    };
    row.bands.push(band);
    rateRowsByTerm.set(key, row);
  }
  const rateRows = [...rateRowsByTerm.values()];
  const selectedTermRow =
    rateRows.find(
      (row) => calculationTermDays >= row.termFromDays && calculationTermDays <= row.termToDays
    ) ?? rateRows[0];
  const selectedTermBands = selectedTermRow?.bands ?? [];
  const income = calculateNominalIncome({
    amount,
    nominalRate: rate,
    termDays: calculationTermDays,
    interestPaymentFrequency: offer.interestPaymentFrequency,
    capitalizationInterval: offer.capitalizationInterval,
    terms: offer.terms,
    includeCapitalization:
      item.offer.capitalizationAvailable && item.offer.includeCapitalizationInRate,
    effectiveRate: effectiveRate
  });
  const approximateIncome = nominalIncomeIsApproximate({
    productType: item.product.productType,
    includeCapitalization: offer.capitalizationAvailable && offer.includeCapitalizationInRate,
    capitalizationInterval: offer.capitalizationInterval,
    interestPaymentFrequency: offer.interestPaymentFrequency,
    terms: offer.terms
  });
  const incomeLabel =
    effectiveRate === null
      ? "Невозможно рассчитать"
      : `${approximateIncome ? "≈ " : ""}${formatCurrency(income, item.offer.currencyCode)}`;
  const termNotes = offer.terms ? depositTermsSummary(offer.terms) : [];
  const modalConfiguration: ResolvedDepositModalConfiguration = {
    amount,
    rateBandKey: selectedRateBandKey,
    termDays: calculationTermDays
  };
  const modalHref = canonicalDepositModalHref(
    configurationHref ?? window.location.href,
    item.publicId,
    modalConfiguration
  );
  const favoriteItem: CatalogFavoriteItem = {
    bankName: item.bank.name,
    href: modalHref,
    kind: "deposit",
    name: item.product.name,
    publicId: favoritePublicId(item.publicId)
  };
  const sourceUrl = offer.sourceUrl;
  const editorial = deposit?.offer.details;
  let hasConditions = item.offer.conditions.length > 0 || item.offer.specialConditions !== null;
  let maximumRateConditions = item.offer.conditions.filter((condition) => condition.affectsRate);
  let otherConditions = item.offer.conditions.filter((condition) => !condition.affectsRate);

  if (offer.editorValues) {
    const globalConditions = offer.editorValues.conditions.enabled
      ? offer.editorValues.conditions.items
      : [];
    maximumRateConditions = globalConditions.map((c) => ({
      title: c.title,
      description: c.description,
      affectsRate: true,
      required: false,
      buttonUrl: c.buttonUrl,
      buttonLabel: c.buttonLabel
    }));
    otherConditions = [];
    hasConditions = maximumRateConditions.length > 0 || item.offer.specialConditions !== null;
  }
  const openingItems: DetailItem[] = [
    {
      description: editorial?.opening.note,
      icon: "bank",
      label: "Где открыть",
      tone: "info",
      value: openingMethod(item.offer.openingChannel, item.offer.openingChannels)
    },
    {
      description: editorial?.eligibilityNote,
      icon: "user",
      label: "Кому доступно",
      tone: "info",
      value: deposit?.offer.residentOnly ? "Резидентам РФ" : "Без ограничения резидентства"
    },
    {
      description: null,
      icon: "wallet",
      label: "Минимальная сумма открытия",
      tone: "info",
      value: formatOpeningAmount(item.offer)
    },
    {
      description: null,
      icon: "wallet",
      label: "Максимальная сумма открытия",
      tone: "info",
      value: formatMaxAmount(item.offer)
    }
  ];
  const moneyItems: DetailItem[] = [
    {
      description: editorial?.replenishmentNote,
      icon: "refresh",
      label: "Пополнение",
      tone: item.offer.replenishmentHasAddl ? "warning" : "info",
      value: item.offer.replenishmentAvailable
        ? item.offer.replenishmentConditionText || "Доступно"
        : "Не предусмотрено"
    },
    {
      description: editorial?.partialWithdrawalNote,
      icon: "wallet",
      label: "Частичное снятие",
      tone: item.offer.partialWithdrawalHasAddl ? "warning" : "info",
      value: item.offer.partialWithdrawalAvailable
        ? item.offer.partialWithdrawalConditionText || "Доступно"
        : "Не предусмотрено"
    }
  ];
  const interestItems: DetailItem[] = [
    {
      description: editorial?.interestNote,
      icon: "calendar",
      label: "Выплата процентов",
      tone: "info",
      value: paymentFrequency(item.offer.interestPaymentFrequency)
    },
    {
      description: item.offer.capitalizationAvailable
        ? item.offer.capitalizationConditionText ||
          "Начисленные проценты добавляются к сумме вклада."
        : undefined,
      icon: "chart",
      label: "Капитализация",
      tone: item.offer.capitalizationHasAddl ? "warning" : "info",
      value: item.offer.capitalizationAvailable ? "Предусмотрена" : "Не предусмотрена"
    }
  ];
  const lifecycleItems: DetailItem[] = [
    {
      description: editorial?.autoRenewalNote,
      icon: "refresh",
      label: "Автопродление",
      tone: item.offer.autoRenewalHasAddl ? "warning" : "info",
      value: item.offer.autoRenewalAvailable
        ? item.offer.autoRenewalConditionText || "Доступно"
        : "Не предусмотрено"
    },
    {
      description: offer.earlyTerminationText ?? editorial?.earlyTerminationNote,
      icon: "warning",
      label: "Досрочное закрытие",
      tone: "info",
      value: earlyTermination(item.offer.earlyTerminationRule, deposit?.offer.earlyTerminationRate)
    },
    {
      description:
        "Стандартный лимит возмещения на одного вкладчика в одном банке. Проверьте участие банка в системе страхования вкладов.",
      icon: "bank",
      label: "Страхование",
      tone: "info",
      value: "До 1,4 млн ₽"
    }
  ];
  const checkedAt = new Date(offer.checkedAt);
  const checkedDate = Number.isNaN(checkedAt.getTime())
    ? null
    : checkedAt.toLocaleDateString("ru-RU", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Europe/Moscow"
      });

  useEffect(() => {
    const url = new URL(window.location.href);
    setModalConfiguration(url, item.publicId, {
      amount,
      rateBandKey: selectedRateBandKey,
      termDays: calculationTermDays
    });
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`
    );
  }, [amount, calculationTermDays, item.publicId, selectedRateBandKey]);

  function handleRateBandSelect(band: PublicRateBand) {
    setSelectedRateBandKey(rateBandKey(band));
    setSelectedTermDays(band.termFromDays);
  }

  function handleTermSelect(row: RateTermRow) {
    const nextBand =
      row.bands.find(
        (band) => band.rateKind === selectedRateBand?.rateKind && amountFitsRateBand(amount, band)
      ) ??
      row.bands.find((band) => amountFitsRateBand(amount, band)) ??
      row.bands[0];
    if (nextBand) handleRateBandSelect(nextBand);
  }

  return createPortal(
    <div className="deposit-details-overlay">
      <div aria-hidden="true" className="deposit-details-backdrop" onMouseDown={onClose} />
      <div
        aria-labelledby={titleId}
        aria-modal="true"
        className="deposit-details-dialog"
        data-brand={selectedRateBand?.rateKind === "premium" ? "premium" : undefined}
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
      >
        <header className="deposit-details-header">
          <div className="deposit-details-bank">
            <BankMark
              className="deposit-bank-mark"
              logoUrl={item.bank.logoUrl}
              name={item.bank.name}
            />
            <span>{item.bank.name}</span>
          </div>
          <div className="deposit-details-product">
            <h2 id={titleId}>{item.product.name}</h2>
          </div>
          <button
            aria-label="Закрыть информацию о вкладе"
            className="deposit-details-close"
            onClick={onClose}
            type="button"
          >
            <SystemIcon name="close" size="md" />
          </button>
        </header>

        <div className="deposit-details-layout">
          <aside aria-label="Расчёт вклада" className="deposit-details-summary">
            <div className="deposit-details-summary-grid">
              <SummaryItem accent icon="spark" label="Ставка">
                {RATE_FORMATTER.format(rate)}% <small>годовых</small>
              </SummaryItem>
              {effectiveRate !== null && item.offer.showEffectiveRate !== false && (
                <SummaryItem
                  icon="spark"
                  label={
                    <span className="deposit-effective-rate-tooltip-wrap">
                      Расчётный доход <SystemIcon name="info" size="xs" />
                      <div className="deposit-effective-rate-tooltip" role="tooltip">
                        Ориентировочный доход за выбранное число дней по базе 365 дней в году.
                        Точные даты, остатки и округления определяет банк.
                      </div>
                    </span>
                  }
                >
                  {approximateIncome ? "≈ " : ""}
                  {RATE_FORMATTER.format(effectiveRate)}%
                </SummaryItem>
              )}
              <SummaryItem icon="calendar" label="Срок">
                {formatDays(calculationTermDays)}
              </SummaryItem>
              <SummaryItem icon="wallet" label="Сумма вклада">
                {formatCurrency(amount, item.offer.currencyCode)}
              </SummaryItem>
              <SummaryItem accent icon="chart" label="Доход за срок">
                {incomeLabel} {effectiveRate !== null && <small>до налога</small>}
              </SummaryItem>
            </div>
            <p className="deposit-details-calculation-note">
              <SystemIcon name="info" size="xs" />
              {effectiveRate === null
                ? "Для этих условий нужны дополнительные данные или банковский расчёт. Доход не обещается."
                : "Расчёт ориентировочный: неизменная сумма, без пополнений и снятий; 365 дней в году."}
            </p>
            {termNotes.length > 0 && (
              <details className="deposit-details-calculation-note">
                <summary>Правила начисления и ограничения</summary>
                <ul>
                  {termNotes.map((note, index) => (
                    <li key={index}>{note}</li>
                  ))}
                </ul>
              </details>
            )}
            <div className="deposit-details-desktop-action">
              <PrimaryActions
                bank={item.bank.name}
                fallbackUrl={sourceUrl}
                links={item.offer.productLinks ?? null}
                title={item.product.name}
              />
              <DepositSecondaryActions
                bank={item.bank.name}
                favoriteItem={favoriteItem}
                shareHref={modalHref}
                title={item.product.name}
              />
            </div>
          </aside>

          <div className="deposit-details-content">
            <section
              aria-labelledby={`${titleId}-calculation`}
              className="deposit-details-section deposit-calculation-section"
            >
              <div className="deposit-calculation-heading">
                <h3 id={`${titleId}-calculation`}>Рассчитайте доход</h3>
                <p>Выберите сумму, срок и подходящий вариант ставки.</p>
              </div>
              <div className="deposit-calculator-surface">
                <div className="deposit-simple-controls">
                  <div className="deposit-simple-step is-amount">
                    <div className="deposit-simple-step-title">
                      <span>1</span>
                      <strong>Сумма вклада</strong>
                    </div>
                    <label className="deposit-calculation-input">
                      <span className="visually-hidden">Сумма вклада</span>
                      <span className="catalog-filter-input deposit-calculation-field">
                        <MoneyInput
                          maxDigits={12}
                          aria-label="Сумма вклада"
                          inputMode="numeric"
                          onValueChange={(raw) => setAmount(Number(raw))}
                          value={amount || ""}
                        />
                        <i>{item.offer.currencyCode === "RUB" ? "₽" : item.offer.currencyCode}</i>
                      </span>
                    </label>
                  </div>

                  {rateRows.length > 0 ? (
                    <div className="deposit-simple-step is-term">
                      <div className="deposit-simple-step-title">
                        <span>2</span>
                        <strong>Срок вклада</strong>
                      </div>
                      <div aria-label="Срок вклада" className="deposit-term-options" role="group">
                        {rateRows.map((row) => {
                          const selected = selectedTermRow?.key === row.key;
                          return (
                            <button
                              aria-pressed={selected}
                              className={selected ? "is-selected" : ""}
                              key={row.key}
                              onClick={() => handleTermSelect(row)}
                              type="button"
                            >
                              {formatTermRange(row.termFromDays, row.termToDays)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
                {selectedTermBands.length > 0 ? (
                  <div className="deposit-simple-step is-rate">
                    <div className="deposit-simple-step-title">
                      <span>3</span>
                      <strong>Вариант ставки</strong>
                    </div>
                    <div aria-label="Вариант ставки" className="deposit-rate-choices" role="group">
                      {selectedTermBands.map((band) => {
                        const bandKey = rateBandKey(band);
                        const selected = bandKey === selectedRateBandKey;
                        const available = amountFitsRateBand(amount, band);
                        const editorRow = offer.editorValues?.rates?.find(
                          (r) => r.id === band.conditionGroup
                        );
                        return (
                          <button
                            aria-pressed={selected}
                            className={`ui-theme deposit-rate-choice${selected ? " is-selected" : ""}`}
                            data-brand={band.rateKind === "premium" ? "premium" : undefined}
                            disabled={!available}
                            key={bandKey}
                            onClick={() => handleRateBandSelect(band)}
                            type="button"
                          >
                            <span aria-hidden="true" className="deposit-rate-choice-radio" />
                            <span className="deposit-rate-choice-copy">
                              <strong>{rateChoiceTitle(band, editorRow)}</strong>
                              <small>{rateChoiceDescription(band, editorRow)}</small>
                              {offer.editorValues && (
                                <ul
                                  className="deposit-rate-choice-conditions"
                                  style={{
                                    marginTop: "8px",
                                    paddingLeft: "16px",
                                    fontSize: "13px",
                                    opacity: 0.85,
                                    listStyleType: "disc"
                                  }}
                                >
                                  {editorRow?.conditions?.length ? (
                                    editorRow.conditions.map((c) => (
                                      <li key={c.id}>
                                        <strong>{c.title}:</strong> {c.description}
                                      </li>
                                    ))
                                  ) : (
                                    <li>Без дополнительных условий</li>
                                  )}
                                </ul>
                              )}
                            </span>
                            <span className="deposit-rate-choice-value">
                              <strong>{RATE_FORMATTER.format(Number(band.nominalRate))}%</strong>
                              <small>годовых</small>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {!selectedRateAvailable && selectedRateBand ? (
                      <div
                        className="inline-alert"
                        style={{ marginTop: "16px", gridTemplateColumns: "24px minmax(0, 1fr)" }}
                      >
                        <SystemIcon name="warning" size="md" tone="current" />
                        <div>
                          <strong>Ставка недоступна для этой суммы</strong>
                          <span>
                            {rateBandErrorMessage(
                              amount,
                              selectedRateBand,
                              item.offer.currencyCode
                            ) || "Выберите другой вариант."}
                          </span>
                        </div>
                      </div>
                    ) : !selectedRateAvailable ? (
                      <div
                        className="inline-alert"
                        style={{ marginTop: "16px", gridTemplateColumns: "24px minmax(0, 1fr)" }}
                      >
                        <SystemIcon name="warning" size="md" tone="current" />
                        <div>
                          <strong>Ставка недоступна</strong>
                          <span>
                            Для этой суммы выбранная ставка недоступна. Выберите другой вариант.
                          </span>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                <div aria-live="polite" className="deposit-simple-result">
                  <div className="deposit-simple-result-main">
                    <span>Ваш доход</span>
                    <strong>{incomeLabel}</strong>
                    <small>
                      За {formatDays(calculationTermDays)} по ставке {RATE_FORMATTER.format(rate)}%
                    </small>
                  </div>
                  <div className="deposit-simple-result-total">
                    <span>Сумма и доход за весь период</span>
                    <strong>
                      {effectiveRate === null
                        ? "Уточняется у банка"
                        : `${approximateIncome ? "≈ " : ""}${formatCurrency(amount + income, item.offer.currencyCode)}`}
                    </strong>
                    <small>Сумма вклада и начисленный доход</small>
                  </div>
                  <p>
                    Доход указан до налога. Персональный налог здесь не рассчитывается: он зависит
                    от года получения процентов и доходов по другим вкладам.{" "}
                    <a
                      href="https://www.nalog.gov.ru/rn77/taxation/taxes/ndfl/ndfl_fl/onb_ndfl/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Разъяснения ФНС
                    </a>
                  </p>
                </div>
              </div>
            </section>

            <section
              aria-labelledby={`${titleId}-conditions`}
              className="deposit-details-section deposit-details-overview"
            >
              <h3 id={`${titleId}-conditions`}>Условия вклада</h3>
              {hasConditions ? (
                <div className="deposit-condition-group is-rate">
                  <div className="deposit-detail-card-grid is-conditions">
                    {(maximumRateConditions.length > 0
                      ? maximumRateConditions
                      : item.offer.specialConditions
                        ? [
                            {
                              description: item.offer.specialConditions,
                              title: "Условие максимальной ставки",
                              affectsRate: true,
                              required: true
                            } satisfies DepositOfferCondition
                          ]
                        : []
                    ).map((condition: DepositOfferCondition, index) => {
                      const referenceUrl = conditionReferenceUrl(
                        item.bank.name,
                        condition.title,
                        condition.description
                      );
                      const actionUrl = condition.buttonUrl || condition.actionUrl || referenceUrl;
                      const actionLabel =
                        condition.buttonLabel ||
                        condition.actionLabel ||
                        (referenceUrl ? "Условия ПДС" : "");
                      return (
                        <article
                          className="deposit-detail-card is-conditional deposit-condition-card"
                          key={`${condition.title}-${index}`}
                        >
                          <span
                            aria-hidden="true"
                            className="deposit-detail-card-icon deposit-condition-card-number"
                          >
                            {index + 1}
                          </span>
                          <div className="deposit-detail-card-copy">
                            <span>Условие {index + 1}</span>
                            <strong>{condition.title}</strong>
                            <p>{condition.description}</p>
                          </div>
                          {actionUrl && actionLabel ? (
                            <div className="deposit-condition-card-action">
                              <a
                                className="deposit-condition-card-link ui-button button-primary"
                                href={actionUrl}
                                rel="noreferrer"
                                target="_blank"
                              >
                                <span>{actionLabel}</span>
                                <SystemIcon name="externalLink" size="xs" />
                              </a>
                            </div>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="deposit-condition-group is-positive">
                  <div className="deposit-detail-card-grid is-conditions">
                    <article className="deposit-detail-card is-positive deposit-condition-card">
                      <span className="deposit-detail-card-icon">
                        <SystemIcon name="checkCircle" size="md" />
                      </span>
                      <div className="deposit-detail-card-copy">
                        <span>Максимальная ставка</span>
                        <strong>Без дополнительных требований</strong>
                        <p>Ставка доступна без выполнения специальных условий.</p>
                      </div>
                    </article>
                  </div>
                </div>
              )}
              {otherConditions.length > 0 ? (
                <div className="deposit-condition-group is-additional">
                  <h4>Дополнительные условия оформления</h4>
                  <div className="deposit-detail-card-grid is-conditions">
                    {otherConditions.map((condition) => {
                      const actionUrl = condition.buttonUrl || condition.actionUrl;
                      const actionLabel = condition.buttonLabel || condition.actionLabel;
                      return (
                        <article
                          className="deposit-detail-card is-neutral deposit-condition-card"
                          key={condition.title}
                        >
                          <span className="deposit-detail-card-icon">
                            <SystemIcon name="check" size="md" />
                          </span>
                          <div className="deposit-detail-card-copy">
                            <span>Условие оформления</span>
                            <strong>{condition.title}</strong>
                            <p>{condition.description}</p>
                          </div>
                          {actionUrl && actionLabel ? (
                            <div className="deposit-condition-card-action">
                              <a
                                className="deposit-condition-card-link ui-button button-primary"
                                href={actionUrl}
                                rel="noreferrer"
                                target="_blank"
                              >
                                <span>{actionLabel}</span>
                                <SystemIcon name="externalLink" size="xs" />
                              </a>
                            </div>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                </div>
              ) : null}
              {loadError ? (
                <p className="deposit-details-load-note">
                  Дополнительные примечания банка сейчас недоступны.
                </p>
              ) : null}
            </section>

            <DetailSection items={openingItems} title="Оформление вклада" variant="opening" />
            <DetailSection items={moneyItems} title="Как распоряжаться деньгами" variant="money" />
            <DetailSection items={interestItems} title="Начисление процентов" variant="interest" />
            <DetailSection items={lifecycleItems} title="В конце срока" variant="lifecycle" />
            <p className="deposit-details-source-note">
              {offer.sourceNeedsReview
                ? "Условия требуют повторной проверки. "
                : checkedDate !== null
                  ? `Условия проверены ${checkedDate}. `
                  : ""}
              Перед открытием уточните условия на сайте банка.
            </p>
          </div>
        </div>
        <footer className="deposit-details-mobile-action">
          <PrimaryActions
            bank={item.bank.name}
            fallbackUrl={sourceUrl}
            links={item.offer.productLinks ?? null}
            title={item.product.name}
          />
          <DepositSecondaryActions
            bank={item.bank.name}
            favoriteItem={favoriteItem}
            shareHref={modalHref}
            title={item.product.name}
          />
        </footer>
      </div>
    </div>,
    document.body
  );
}

function LegacyDepositOfferModals({
  amount,
  item,
  savedHref
}: {
  amount: number;
  item: PublicDepositOfferListItem;
  savedHref?: string | undefined;
}) {
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    const modalPublicId = new URLSearchParams(window.location.search).get(MODAL_QUERY_PARAM);
    if (!modalMatchesPublicId(modalPublicId, item.publicId)) return;
    const configuredBand = new URLSearchParams(window.location.search).get(MODAL_RATE_QUERY_PARAM);
    if (
      configuredBand
        ? !item.offer.rates.some((band) => rateBandKey(band) === configuredBand)
        : item.offer.primaryVariant === false
    )
      return;
    const frame = window.requestAnimationFrame(() => setModalOpen(true));
    return () => window.cancelAnimationFrame(frame);
  }, [item.publicId, item.offer.primaryVariant, item.offer.rates]);

  function handleOpen() {
    setModalOpen(true);
    const url = new URL(window.location.href);
    url.searchParams.set(MODAL_QUERY_PARAM, item.publicId);
    if (item.offer.primaryVariant === false && item.offer.rates[0]) {
      url.searchParams.set(MODAL_RATE_QUERY_PARAM, rateBandKey(item.offer.rates[0]));
    }
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`
    );
  }
  function handleClose() {
    setModalOpen(false);
    clearDepositModalUrl();
  }

  return (
    <>
      <Button
        aria-haspopup="dialog"
        className="deposit-details-button"
        onClick={handleOpen}
        type="button"
      >
        Подробнее
      </Button>
      {(() => {
        const configuredLinks = item.offer.productLinks ?? [];
        const links = visibleProductActionLinks(configuredLinks, "card");
        if (configuredLinks.length) {
          return links.map((link, index) => (
            <Button
              key={`${link.url}-${index}`}
              className="deposit-bank-link"
              href={link.url}
              rel="nofollow noreferrer"
              target="_blank"
              variant="secondary"
            >
              {link.label}
            </Button>
          ));
        }
        return (
          <Button
            className="deposit-bank-link"
            href={item.offer.sourceUrl}
            rel="nofollow noreferrer"
            target="_blank"
            variant="secondary"
          >
            На сайт банка
          </Button>
        );
      })()}
      {modalOpen ? (
        <DepositDetailsDialog
          amount={amount}
          configurationHref={savedHref}
          item={item}
          onClose={handleClose}
        />
      ) : null}
    </>
  );
}
export function DepositOfferModals(props: {
  amount: number;
  item: PublicDepositOfferListItem;
  savedHref?: string | undefined;
}) {
  return props.item.offer.editorValues ? (
    <PublishedDepositModals {...props} />
  ) : (
    <LegacyDepositOfferModals {...props} />
  );
}
