"use client";
import { DepositOfferCard } from "../../../web/app/components/deposit-offer-card";
import { DepositOfferModals } from "../../../web/app/components/deposit-offer-modals";
import "../../../web/app/bank-ui-foundations.css";
import "../../../web/app/bank-ui-components.css";
import "../../../web/app/bank-ui-adapter.css";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { CrmAuthenticatedUser } from "@bank-scanner/contracts/auth";
import type {
  CrmBank,
  CrmDepositOffer,
  CrmDepositOfferVersion,
  CrmDepositProduct,
  CrmInterestRateBand,
  CrmListResponse
} from "@bank-scanner/contracts/crm-catalog";
import { effectiveDepositRateDecimal, readDepositTerms, depositTermsError, type DepositTerms } from "@bank-scanner/contracts/deposit-rate";
import { DepositTermsEditor } from "./deposit-terms-editor";
import type {
  DepositCardFeatureKey,
  DepositCardIcon,
  DepositCardPresentation
} from "@bank-scanner/contracts/catalog";

import { apiRequest } from "../lib/api";
import { ProductCurrencyPicker } from "./product-currency-picker";
import {
  decimal,
  mergeEditorialDetails,
  rateBandsError,
  rateBounds,
  revealInvalidField,
  validAmount,
  validHttpUrl,
  validRate
} from "../lib/catalog-editor";

interface EditorContext {
  offer: CrmDepositOffer | null;
  publishedVersion: CrmDepositOfferVersion | null;
  product: CrmDepositProduct | null;
  templateProduct: CrmDepositProduct | null;
  version: CrmDepositOfferVersion | null;
}

interface ProductFormValues {
  terms: DepositTerms;
  currencyCode: string;
  allRegions: boolean;
  autoRenewalAvailable: boolean;
  bankPublicId: string;
  minAmountOffline: string;
  capitalizationAvailable: boolean;
  categoryLabel: string;
  conditionBorderColor: string;
  conditionIcon: DepositCardIcon;
  conditionLabel: string;
  conditions: ConditionFormValues[];
  description: string;
  earlyTerminationText: string;
  earlyTerminationRate: string;
  earlyTerminationRule: "custom" | "demand_rate" | "not_allowed" | "preferential" | "special_conditions";
  eligibilityNote: string;
  externalCode: string;
  interestNote: string;
  interestPaymentFrequency: "annually" | "at_maturity" | "monthly" | "quarterly" | "upfront";
  pensionersAllowed: boolean;
  premium: boolean;
  salaryClientsAllowed: boolean;
  showEffectiveRate: boolean;
  featurePresentation: FeaturePresentationFormValues[];
  maxAmount: string;
  maxTermDays: string;
  minAmount: string;
  minTermDays: string;
  metricPresentation: DepositCardPresentation["metrics"];
  name: string;
  nuances: string;
  openingChannel: "any" | "branch" | "mobile" | "online";
  openingNote: string;
  partialWithdrawalAvailable: boolean;
  partialWithdrawalConditionText: string;
  productType: "deposit" | "savings_account";
  rateBands: RateBandFormValues[];
  replenishmentAvailable: boolean;
  replenishmentConditionText: string;
  residentOnly: boolean;
  seoDescription: string;
  seoTitle: string;
  slug: string;
  sourceCheckedAt: string;
  sourceUrl: string;
  specialConditions: string;
  autoRenewalConditionText: string;
  premiumOnly: boolean;
  productLinks: { label: string; url: string; key: string; isPrimary?: boolean }[];
  capitalizationConditionText: string;
  capitalizationInterval: string;
  includeCapitalizationInRate: boolean;
  replenishmentHasAddl: boolean;
  partialWithdrawalHasAddl: boolean;
  capitalizationHasAddl: boolean;
  autoRenewalHasAddl: boolean;
}

interface FeaturePresentationFormValues {
  borderColor: string;
  enabled: boolean;
  icon: DepositCardIcon;
  key: DepositCardFeatureKey;
  label: string;
}

interface ConditionFormValues {
  required?: boolean;
  affectsRate?: boolean;
  description: string;
  key: string;
  title: string;
  displayPriority: number;
}

interface RateBandFormValues {
  amountFrom: string;
  amountTo: string;
  conditionGroup: string;
  effectiveRate: string;
  key: string;
  nominalRate: string;
  publicId: string | null;
  rateKind: "base" | "conditional" | "promotional" | "salary" | "pensioner" | "premium" | "custom";
  termFromDays: string;
  termToDays: string;
  pensionAllClients: boolean;
}

const publicationLabels: Record<string, string> = {
  approved: "Одобрена",
  archived: "Архив",
  draft: "Черновик",
  in_review: "На проверке",
  published: "Опубликована",
  rejected: "Возвращена"
};

const statusLabels: Record<string, string> = {
  active: "Опубликован",
  archived: "Архив",
  draft: "Черновик"
};

const iconOptions: Array<{ label: string; value: DepositCardIcon }> = [
  { label: "Банк", value: "bank" },
  { label: "Календарь", value: "calendar" },
  { label: "Снятие", value: "cashOut" },
  { label: "Галочка", value: "check" },
  { label: "Информация", value: "info" },
  { label: "Обновление", value: "refresh" },
  { label: "Звезда", value: "star" },
  { label: "Кошелёк", value: "wallet" },
  { label: "Условие", value: "warning" }
];

const featureDefaults: Array<Omit<FeaturePresentationFormValues, "enabled">> = [
  { borderColor: "#dfe8df", icon: "calendar", key: "interest_payment", label: "Выплата процентов" },
  { borderColor: "#dfe8df", icon: "refresh", key: "replenishment", label: "Пополнение" },
  { borderColor: "#dfe8df", icon: "cashOut", key: "partial_withdrawal", label: "Частичное снятие" },
  { borderColor: "#dfe8df", icon: "star", key: "capitalization", label: "Капитализация" },
  { borderColor: "#dfe8df", icon: "refresh", key: "auto_renewal", label: "Продление" },
  { borderColor: "#dfe8df", icon: "bank", key: "minimum_amount", label: "Минимальная сумма" }
];

const defaultMetrics: DepositCardPresentation["metrics"] = [
  { borderColor: "#cce7d0", key: "rate", label: "Ставка" },
  { borderColor: "#dfe8df", key: "term", label: "Срок" },
  { borderColor: "#dfe8df", key: "income", label: "Доход" }
];

const transliteration: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "e",
  ж: "zh",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "h",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "sch",
  ы: "y",
  э: "e",
  ю: "yu",
  я: "ya"
};

function createSlug(value: string): string {
  return value
    .toLowerCase()
    .split("")
    .map((letter) => transliteration[letter] ?? letter)
    .join("")
    .replace(/[ъь]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 110);
}

function formatRate(value: string): string {
  return decimal(value)
    .replace(/\.0+$/, "")
    .replace(/(\.\d*?)0+$/, "$1")
    .replace(".", ",");
}

function objectValue(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function textValue(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function editorialValues(extraConditions: unknown) {
  const details = objectValue(extraConditions);
  const opening = objectValue(details.opening);
  const conditions = Array.isArray(details.conditions) ? details.conditions : [];
  const presentation = objectValue(details.presentation);
  const presentationFeatures = Array.isArray(presentation.features) ? presentation.features : [];
  const presentationMetrics = Array.isArray(presentation.metrics) ? presentation.metrics : [];
  const audiences = objectValue(details.audiences);

  return {
    audiences: {
      pension: audiences.pension === true,
      premium: audiences.premium === true,
      salary: audiences.salary === true
    },
    showEffectiveRate: details.showEffectiveRate !== false,
    autoRenewalConditionText: textValue(details.autoRenewalConditionText),
    minAmountOffline: textValue(opening.minAmountOffline),
    categoryLabel: textValue(presentation.categoryLabel),
    conditionBorderColor: textValue(presentation.conditionBorderColor) || "#f1dfbd",
    conditionIcon: (iconOptions.some(({ value }) => value === presentation.conditionIcon)
      ? presentation.conditionIcon
      : "warning") as DepositCardIcon,
    conditionLabel: textValue(presentation.conditionLabel) || "Дополнительные условия не требуются",
    conditions: conditions.flatMap((item, index) => {
      const condition = objectValue(item);
      const title = textValue(condition.title);
      const description = textValue(condition.description);

      return title.length === 0 && description.length === 0
        ? []
        : [
            {
              description,
              key: `condition-${index}`,
              title,
              displayPriority: index,
              required: condition.required !== false,
              affectsRate: condition.affectsRate !== false
            }
          ];
    }),
    earlyTerminationText: textValue(details.earlyTerminationText),
    eligibilityNote: textValue(details.eligibilityNote),
    interestNote: textValue(details.interestNote),
    featurePresentation: featureDefaults.map((fallback) => {
      const saved = presentationFeatures
        .map(objectValue)
        .find((feature) => feature.key === fallback.key);
      return {
        ...fallback,
        borderColor: textValue(saved?.borderColor) || fallback.borderColor,
        enabled:
          ["interest_payment", "replenishment", "partial_withdrawal", "minimum_amount"].includes(
            fallback.key
          ),
        icon: (iconOptions.some(({ value }) => value === saved?.icon)
          ? saved?.icon
          : fallback.icon) as DepositCardIcon,
        label: textValue(saved?.label) || fallback.label
      };
    }),
    metricPresentation: defaultMetrics.map((fallback) => {
      const saved = presentationMetrics
        .map(objectValue)
        .find((metric) => metric.key === fallback.key);
      return {
        ...fallback,
        borderColor: textValue(saved?.borderColor) || fallback.borderColor,
        label: textValue(saved?.label) || fallback.label
      };
    }),
    nuances: Array.isArray(details.nuances)
      ? details.nuances.filter((item): item is string => typeof item === "string").join("\n")
      : "",
    openingNote: textValue(opening.note),
    partialWithdrawalConditionText: textValue(details.partialWithdrawalConditionText),
    replenishmentConditionText: textValue(details.replenishmentConditionText)
  };
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(new Date(value));
}

function rateBandValues(
  band: CrmInterestRateBand | undefined,
  fallback: { amountFrom: string; amountTo: string; termFromDays: string; termToDays: string },
  index: number
): RateBandFormValues {
  return {
    amountFrom: band?.amountFrom ?? fallback.amountFrom,
    amountTo: band === undefined ? fallback.amountTo : (band.amountTo ?? ""),
    conditionGroup: band?.conditionGroup ?? "",
    effectiveRate: band?.effectiveRate ?? "",
    key: band?.publicId ?? `new-rate-${index}`,
    nominalRate: band?.nominalRate ?? "",
    publicId: band?.publicId ?? null,
    rateKind: (band?.rateKind as RateBandFormValues["rateKind"] | undefined) ?? "base",
    termFromDays: String(band?.termFromDays ?? fallback.termFromDays),
    termToDays: String(band?.termToDays ?? fallback.termToDays),
    pensionAllClients: (band as any)?.pensionAllClients ?? false
  };
}

function automaticEffectiveRate(
  band: RateBandFormValues,
  values: Pick<ProductFormValues, "capitalizationAvailable" | "interestPaymentFrequency" | "includeCapitalizationInRate" | "capitalizationInterval" | "terms">
): string {
  return (
    effectiveDepositRateDecimal({
      capitalizationAvailable: values.capitalizationAvailable && values.includeCapitalizationInRate,
      interestPaymentFrequency: values.interestPaymentFrequency,
      nominalRate: band.nominalRate.replace(",", "."),
      capitalizationInterval: values.capitalizationInterval ? Number(values.capitalizationInterval) : null,
      termDays: Number(band.termToDays),
      terms: values.terms
    }) ?? ""
  )
    .replace(/\.0+$/, "")
    .replace(/(\.\d*?)0+$/, "$1");
}

function dateInputValue(value: string | null | undefined): string {
  const date = value === undefined || value === null ? new Date() : new Date(value);
  const parts = new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "Europe/Moscow",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(date);
  
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "";

  let hour = part("hour");
  if (hour === "24") hour = "00";

  return `${part("year")}-${part("month")}-${part("day")}T${hour}:${part("minute")}`;
}

function initialValues(
  banks: CrmBank[],
  product: CrmDepositProduct | null,
  version: CrmDepositOfferVersion | null,
  templateProduct: CrmDepositProduct | null = null
): ProductFormValues {
  const stagedProduct = objectValue(version?.extraConditions).productDraft;
  const sourceProduct = product && stagedProduct && ["draft", "rejected", "in_review", "approved"].includes(version?.publicationStatus ?? "")
    ? { ...product, ...objectValue(stagedProduct) } as CrmDepositProduct : product ?? templateProduct;
  const band = version?.rateBands[0];
  const details = editorialValues(version?.extraConditions);
  const fallback = {
    amountFrom: band?.amountFrom ?? version?.minAmount ?? "",
    amountTo: band?.amountTo ?? version?.maxAmount ?? "",
    termFromDays: String(band?.termFromDays ?? version?.minTermDays ?? ""),
    termToDays: String(band?.termToDays ?? version?.maxTermDays ?? "")
  };
  return {
    currencyCode: version?.currencyCode ?? "RUB",
    terms: readDepositTerms(objectValue(version?.extraConditions).terms ?? (sourceProduct?.productType === "savings_account" ? { balanceBasis: "unknown" } : {})),
    allRegions: version?.allRegions ?? false,
    autoRenewalAvailable: version?.autoRenewalAvailable ?? false,
    autoRenewalConditionText: version?.autoRenewalConditionText ?? details.autoRenewalConditionText,
    bankPublicId: sourceProduct?.bank.publicId ?? "",
    minAmountOffline: version?.minAmountOffline ?? details.minAmountOffline,
    capitalizationAvailable: version?.capitalizationAvailable ?? false,
    categoryLabel:
      details.categoryLabel ||
      (sourceProduct?.productType === "savings_account" ? "Счёт" : "Вклад"),
    conditionBorderColor: details.conditionBorderColor,
    conditionIcon: details.conditionIcon,
    conditionLabel: details.conditionLabel,
    conditions: version?.conditions?.length ? version.conditions.map((c, i) => ({ ...c, key: String(i) })) : details.conditions,
    description: sourceProduct?.description ?? "",
    earlyTerminationText: version?.earlyTerminationText ?? details.earlyTerminationText,
    earlyTerminationRate: version?.earlyTerminationRate ?? "",
    earlyTerminationRule:
      (version?.earlyTerminationRule as ProductFormValues["earlyTerminationRule"] | undefined) ??
      "demand_rate",
    eligibilityNote: details.eligibilityNote,
    externalCode: product === null ? "" : (product.externalCode ?? ""),
    featurePresentation: details.featurePresentation,
    interestNote: details.interestNote,
    interestPaymentFrequency:
      (version?.interestPaymentFrequency as
        ProductFormValues["interestPaymentFrequency"] | undefined) ?? "at_maturity",
    maxAmount: version?.maxAmount ?? "",
    maxTermDays: String(version?.maxTermDays ?? ""),
    minAmount: version?.minAmount ?? "",
    minTermDays: String(version?.minTermDays ?? ""),
    metricPresentation: details.metricPresentation,
    name: templateProduct === null ? (sourceProduct?.name ?? "") : `${templateProduct.name} — копия`,
    nuances: details.nuances,
    openingChannel:
      (version?.openingChannel as ProductFormValues["openingChannel"] | undefined) ?? "online",
    openingNote: details.openingNote,
    partialWithdrawalAvailable: version?.partialWithdrawalAvailable ?? false,
    partialWithdrawalConditionText: version?.partialWithdrawalConditionText ?? details.partialWithdrawalConditionText,
    productType: sourceProduct?.productType ?? "deposit",
    rateBands:
      version && ["draft", "rejected"].includes(version.publicationStatus) && Array.isArray(objectValue(version.extraConditions).draftRateBands)
        ? objectValue(version.extraConditions).draftRateBands as RateBandFormValues[]
        : version !== null && version.rateBands.length > 0
        ? version.rateBands.map((item, index) => rateBandValues(item, fallback, index))
        : [rateBandValues(undefined, fallback, 0)],
    replenishmentAvailable: version?.replenishmentAvailable ?? false,
    replenishmentConditionText: version?.replenishmentConditionText ?? details.replenishmentConditionText,
    residentOnly: version?.residentOnly ?? false,
    pensionersAllowed: version?.pensionersAllowed ?? details.audiences.pension ?? false,
    premium: version?.premium ?? details.audiences.premium ?? false,
    salaryClientsAllowed: version?.salaryClientsAllowed ?? details.audiences.salary ?? false,
    showEffectiveRate: version?.showEffectiveRate ?? details.showEffectiveRate ?? false,
    seoDescription: sourceProduct?.seoDescription ?? "",
    seoTitle: sourceProduct?.seoTitle ?? "",
    slug:
      templateProduct === null
        ? (sourceProduct?.slug ?? "")
        : `${templateProduct.slug}-copy-${Date.now().toString().slice(-6)}`,
    sourceCheckedAt: version?.sourceCheckedAt ? dateInputValue(version.sourceCheckedAt) : "",
    sourceUrl: version?.sourceUrl ?? "",
    specialConditions: version?.specialConditions ?? "",
    premiumOnly: version?.premiumOnly ?? false,
    productLinks: version?.productLinks?.map((link: any, i: number) => ({ ...link, key: `link-${Date.now()}-${i}` })) ?? [],
    capitalizationConditionText: version?.capitalizationConditionText ?? "",
    capitalizationInterval: version?.capitalizationInterval ? String(version.capitalizationInterval) : "",
    includeCapitalizationInRate: version?.includeCapitalizationInRate ?? false,
    replenishmentHasAddl: version?.replenishmentHasAddl ?? false,
    partialWithdrawalHasAddl: version?.partialWithdrawalHasAddl ?? false,
    capitalizationHasAddl: version?.capitalizationHasAddl ?? false,
    autoRenewalHasAddl: version?.autoRenewalHasAddl ?? false
  };
}

function CatalogBankMark({ bank }: { bank: CrmBank | undefined }) {
  const label = bank?.shortName ?? bank?.name ?? "Банк";

  return (
    <span className="catalog-admin-bank-mark" aria-hidden="true">
      {bank?.logoUrl ? (
        // Bank logos are editorial content and can be served from the public catalogue.
        // eslint-disable-next-line @next/next/no-img-element
        <img alt="" src={bank.logoUrl} />
      ) : (
        label.slice(0, 2).toUpperCase()
      )}
    </span>
  );
}




import React from 'react';

function ProductStatus({ status }: { status: string }) {
  return (
    <span className={`catalog-admin-status catalog-admin-status--${status}`}>
      {statusLabels[status] ?? status}
    </span>
  );
}

async function requestAll<T>(path: string): Promise<CrmListResponse<T>> {
  const items: T[] = [];
  let cursor: string | null | undefined;
  const visited = new Set<string>();
  do {
    const page = await apiRequest<CrmListResponse<T>>(`${path}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`);
    items.push(...page.items);
    cursor = page.nextCursor;
    if (cursor && visited.has(cursor)) throw new Error("Не удалось загрузить следующую страницу каталога.");
    if (cursor) visited.add(cursor);
  } while (cursor);
  return { items };
}

function requestCatalogData() {
  return Promise.all([
    apiRequest<CrmListResponse<CrmBank>>("/crm/banks"),
    requestAll<CrmDepositProduct>("/crm/deposit-products"),
    requestAll<CrmDepositOffer>("/crm/deposit-offers")
  ]);
}

function ProductEditor({
  banks,
  context,
  currentUser,
  onCancel,
  onDelete,
  onSaved,
  onTemplateSelect,
  products,
  csrfToken
}: {
  banks: CrmBank[];
  context: EditorContext;
  currentUser: CrmAuthenticatedUser;
  onCancel: () => void;
  onDelete: (product: CrmDepositProduct) => Promise<void>;
  onSaved: (message: string, newContext?: EditorContext) => Promise<void>;
  onTemplateSelect: (productPublicId: string) => Promise<void>;
  products: CrmDepositProduct[];
  csrfToken: string;
}) {
  const [formValues, setValues] = useState(() =>
    initialValues(banks, context.product, context.version, context.templateProduct)
  );
  const values = { ...formValues, ...rateBounds(formValues.rateBands) };
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);

  const showToast = (message: string, type: "success" | "error" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 5000);
  };

  const progress = useRef({
    product: context.product,
    offer: context.offer,
    version: context.product === null ? null : context.version
  });
  const [slugTouched, setSlugTouched] = useState(context.product !== null);
  const [pending, setPending] = useState(false);
  const [publicationPending, setPublicationPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(context.product === null || context.version === null || context.version.publicationStatus === "draft");

  async function handleDelete() {
    setPending(true);
    try {
      await onDelete(context.product!);
    } finally {
      setPending(false);
    }
  }

  function handleCancelEdit() {
    if (context.product === null) {
      onCancel();
    } else {
      setValues(initialValues(banks, context.product, context.version, context.templateProduct));
      setIsEditing(false);
      setError(null);
    }
  }
  const canApprove = currentUser.permissions.includes("catalog.version.approve");
  const canPublish = currentUser.permissions.includes("catalog.version.publish");
  const selectedBank = banks.find((bank) => bank.publicId === values.bankPublicId);

  function setMinAmount(value: string) {
    setValues((current) => {
      const oldAmount = rateBounds(current.rateBands)?.minAmount ?? current.minAmount;
      const rateBands = current.rateBands.map((band) => {
        if (decimal(band.amountFrom) === decimal(oldAmount)) {
          return { ...band, amountFrom: value };
        }
        return band;
      });
      return { ...current, minAmount: value, rateBands };
    });
    setError(null);
  }

  function setField<Key extends keyof ProductFormValues>(key: Key, value: ProductFormValues[Key]) {
    setValues((current) => ({ ...current, [key]: value }));
    setError(null);
  }

  function setRateBand<Key extends keyof RateBandFormValues>(
    index: number,
    key: Key,
    value: RateBandFormValues[Key]
  ) {
    setValues((current) => ({
      ...current,
      rateBands: current.rateBands.map((band, bandIndex) =>
        bandIndex === index
          ? {
              ...band,
              [key]: value,
              ...(key === "termFromDays" && band.termFromDays === band.termToDays
                ? { termToDays: String(value) }
                : {})
            }
          : band
      )
    }));
    setError(null);
  }

  function addRateBand() {
    setValues((current) => {
      const previous = current.rateBands[current.rateBands.length - 1];
      const previousTermTo = Number(previous?.termToDays ?? current.minTermDays);
      const nextTerm = String(
        previous === undefined || !Number.isFinite(previousTermTo)
          ? current.minTermDays
          : Math.max(1, previousTermTo + 1)
      );
      return {
        ...current,
        rateBands: [
          ...current.rateBands,
          {
            amountFrom: rateBounds(current.rateBands)?.minAmount ?? current.minAmount,
            amountTo: rateBounds(current.rateBands)?.maxAmount ?? current.maxAmount,
            conditionGroup: "",
            effectiveRate: "",
            key: `new-rate-${Date.now()}-${current.rateBands.length}`,
            nominalRate: "",
            publicId: null,
            rateKind: "base",
            termFromDays: current.productType === "savings_account" ? "1" : nextTerm,
            termToDays: current.productType === "savings_account" ? "36500" : nextTerm,
            pensionAllClients: true
          }
        ]
      };
    });
  }

  function removeRateBand(index: number) {
    setValues((current) => ({
      ...current,
      rateBands: current.rateBands.filter((_, bandIndex) => bandIndex !== index)
    }));
    setError(null);
  }

  function addCondition() {
    setValues((current) => ({
      ...current,
      conditions: [
        ...current.conditions,
        {
          description: "",
          key: `new-condition-${Date.now()}-${current.conditions.length}`,
          title: "",
          displayPriority: current.conditions.length
        }
      ]
    }));
  }

  function setCondition<Key extends keyof ConditionFormValues>(
    index: number,
    key: Key,
    value: ConditionFormValues[Key]
  ) {
    setValues((current) => ({
      ...current,
      conditions: current.conditions.map((condition, conditionIndex) =>
        conditionIndex === index ? { ...condition, [key]: value } : condition
      )
    }));
    setError(null);
  }

  function removeCondition(index: number) {
    setValues((current) => ({
      ...current,
      conditions: current.conditions.filter((_, conditionIndex) => conditionIndex !== index)
    }));
  }

  function addProductLink() {
    setValues((current) => ({
      ...current,
      productLinks: [
        ...current.productLinks,
        {
          key: `new-link-${Date.now()}`,
          label: "На страницу банка",
          url: ""
        }
      ]
    }));
  }

  function removeProductLink(index: number) {
    setValues((current) => ({
      ...current,
      productLinks: current.productLinks.filter((_, linkIndex) => linkIndex !== index)
    }));
  }

  function setPrimaryLink(index: number) {
    setValues((current) => {
      const next = { ...current };
      next.productLinks = next.productLinks.map((link, i) => ({
        ...link,
        isPrimary: i === index
      }));
      return next;
    });
  }

  function setProductLink(index: number, key: keyof ProductFormValues["productLinks"][number], value: string) {
    setValues((current) => {
      const next = { ...current };
      next.productLinks = [...next.productLinks];
      const link = { ...next.productLinks[index] };
      (link as any)[key] = value;
      next.productLinks[index] = link as any;
      return next;
    });
  }


  function changeName(name: string) {
    setValues((current) => ({
      ...current,
      name,
      slug: slugTouched ? current.slug : createSlug(name)
    }));
  }

  async function finishPublication(offer: CrmDepositOffer, saved: CrmDepositOfferVersion) {
    let version = saved;
    if (version.publicationStatus === "draft") {
      version = await apiRequest<CrmDepositOfferVersion>(
        `/crm/deposit-offers/${offer.publicId}/versions/${version.versionNumber}/submit`,
        { body: JSON.stringify({ revision: version.revision }), method: "POST" },
        csrfToken
      );
      progress.current.version = version;
    }
    if (!["in_review", "approved", "published"].includes(version.publicationStatus)) {
      throw new Error(
        "Статус версии изменился. Закройте форму и откройте вклад заново перед продолжением."
      );
    }
    if (canApprove && canPublish) {
      if (version.publicationStatus === "in_review") {
        version = await apiRequest<CrmDepositOfferVersion>(
          `/crm/deposit-offers/${offer.publicId}/versions/${version.versionNumber}/approve`,
          { body: JSON.stringify({ revision: version.revision }), method: "POST" },
          csrfToken
        );
        progress.current.version = version;
      }
      if (version.publicationStatus === "approved") {
        version = await apiRequest<CrmDepositOfferVersion>(
          `/crm/deposit-offers/${offer.publicId}/versions/${version.versionNumber}/publish`,
          {
            body: JSON.stringify({ revision: version.revision }),
            headers: { "idempotency-key": `crm-editor-${offer.publicId}-${version.versionNumber}` },
            method: "POST"
          },
          csrfToken
        );
        progress.current.version = version;
      }
      if (progress.current.product) progress.current.product = await apiRequest<CrmDepositProduct>(`/crm/deposit-products/${progress.current.product.publicId}`);
      const newCtx = { offer: progress.current.offer, product: progress.current.product, publishedVersion: progress.current.version, templateProduct: null, version: progress.current.version };
      showToast("Вклад сохранён и опубликован в каталоге.");
      await onSaved("Вклад сохранён и опубликован в каталоге.", newCtx);
    } else {
      const newCtx = { offer: progress.current.offer, product: progress.current.product, publishedVersion: context.publishedVersion, templateProduct: null, version: progress.current.version };
      showToast("Изменения сохранены и отправлены на проверку.");
      await onSaved("Изменения сохранены и отправлены на проверку.", newCtx);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const draftOnly =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute("data-intent") === "draft";
    const validationError = draftOnly
      ? (!values.bankPublicId || !values.name.trim() ? "Укажите банк и название продукта." : null)
      : ((!values.bankPublicId || !values.name.trim() ? "Укажите банк и название продукта." : null) ??
        (rateBandsError(values.rateBands) ?? depositTermsError(values.terms, Number(values.maxTermDays))) ??
        (values.conditions.some(
          (condition) => !condition.title.trim() || !condition.description.trim()
        )
          ? "Заполните название и объяснение каждого условия или удалите пустое условие."
          : null) ??
        (values.minAmountOffline.trim() && !validAmount(values.minAmountOffline)
          ? "Проверьте минимальную сумму в офисе."
          : null) ??
        (values.earlyTerminationRate.trim() && !validRate(values.earlyTerminationRate)
          ? "Ставка при досрочном закрытии должна быть от 0 до 100%."
          : null) ??
        (values.productLinks.some(link => link.url.trim() && !validHttpUrl(link.url))
          ? "Ссылки должны начинаться с https:// или http://."
          : null) ??
        (!values.sourceCheckedAt || !values.productLinks.some(link => validHttpUrl(link.url))
          ? "Для публикации укажите хотя бы одну корректную ссылку и дату проверки. Пока можно сохранить черновик."
          : null));
    if (validationError) {
      setError(validationError);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setPending(true);
    setError(null);

    try {
      if (publicationPending && progress.current.offer && progress.current.version) {
        // Refresh after an uncertain network response before repeating a transition.
        const saved = await apiRequest<CrmDepositOfferVersion>(
          `/crm/deposit-offers/${progress.current.offer.publicId}/versions/${progress.current.version.versionNumber}`
        );
        progress.current.version = saved;
        await finishPublication(progress.current.offer, saved);
        return;
      }
      const completeRates = rateBandsError(values.rateBands) === null;
      const bounds = completeRates ? rateBounds(values.rateBands) : null;
      const minAmount = bounds?.minAmount ?? "0";
      const maxAmount = bounds?.maxAmount || null;
      const earlyTerminationRate =
        values.earlyTerminationRate.trim().length === 0
          ? null
          : decimal(values.earlyTerminationRate);
      const minTermDays = Number(bounds?.minTermDays ?? 1);
      const maxTermDays = Number(bounds?.maxTermDays ?? 36500);
      const links = values.productLinks.filter(link => link.url.trim()).map(link => ({
        label: link.label.trim() || "На страницу банка", url: link.url.trim(), isPrimary: Boolean(link.isPrimary)
      }));
      const primaryLink = links.find(link => link.isPrimary) ?? links[0];
      const versionPayload = {
        allRegions: values.allRegions,
        autoRenewalAvailable: values.autoRenewalAvailable,
        capitalizationAvailable: values.capitalizationAvailable,
        currencyCode: values.currencyCode,
        earlyTerminationRate,
        earlyTerminationRule: values.earlyTerminationRule,
        
        // NEW FIELDS
        minAmountOffline: values.minAmountOffline.trim().length === 0 ? null : decimal(values.minAmountOffline),
        premium: values.premium,
        premiumOnly: values.premiumOnly,
        productLinks: links.map(link => ({ ...link, isPrimary: link === primaryLink })),
        showEffectiveRate: values.showEffectiveRate,
        earlyTerminationText: values.earlyTerminationText.trim() || null,
        replenishmentConditionText: values.replenishmentConditionText.trim() || null,
        partialWithdrawalConditionText: values.partialWithdrawalConditionText.trim() || null,
        capitalizationConditionText: values.capitalizationConditionText.trim() || null,
        autoRenewalConditionText: values.autoRenewalConditionText.trim() || null,
        replenishmentHasAddl: values.replenishmentHasAddl,
        partialWithdrawalHasAddl: values.partialWithdrawalHasAddl,
        capitalizationHasAddl: values.capitalizationHasAddl,
        autoRenewalHasAddl: values.autoRenewalHasAddl,
        capitalizationInterval: values.capitalizationInterval.trim().length === 0 ? undefined : Number(values.capitalizationInterval),
        includeCapitalizationInRate: values.includeCapitalizationInRate,
        salaryClientsAllowed: values.salaryClientsAllowed,
        pensionersAllowed: values.pensionersAllowed,
        conditions: values.conditions
          .map((condition, idx) => ({
            title: condition.title.trim(),
            description: condition.description.trim(),
            required: condition.required ?? false,
            affectsRate: condition.affectsRate ?? false,
            displayPriority: condition.displayPriority ?? idx
          }))
          .filter((condition) => condition.title.length > 0 && condition.description.length > 0),

        extraConditions: mergeEditorialDetails(context.version?.extraConditions, {
          presentation: {
            categoryLabel: values.categoryLabel.trim() || "Вклад",
            conditionBorderColor: values.conditionBorderColor,
            conditionIcon: values.conditionIcon,
            conditionLabel: values.conditionLabel.trim() || "Дополнительные условия не требуются",
            features: values.featurePresentation
              .filter((feature) => feature.enabled)
              .map(({ borderColor, icon, key, label }) => ({ borderColor, icon, key, label })),
            metrics: values.metricPresentation
          },
          nuances: values.nuances
            .split("\n")
            .map((item) => item.trim())
            .filter(Boolean),
          opening: {
            ...(values.openingChannel !== context.version?.openingChannel
              ? { channels: [values.openingChannel] }
              : {}),
            note: values.openingNote.trim() || null
          },
          eligibilityNote: values.eligibilityNote.trim() || null,
          interestNote: values.interestNote.trim() || null,
          schemaVersion: 2,
          terms: values.terms,
          draftRateBands: completeRates ? null : values.rateBands
        }),
        interestPaymentFrequency: values.interestPaymentFrequency,
        maxAmount,
        maxTermDays,
        minAmount,
        minTermDays,
        openingChannel: values.openingChannel,
        partialWithdrawalAvailable: values.partialWithdrawalAvailable,
        replenishmentAvailable: values.replenishmentAvailable,
        residentOnly: values.residentOnly,
        sourceCheckedAt: values.sourceCheckedAt
          ? new Date(`${values.sourceCheckedAt}:00+03:00`).toISOString()
          : null,
        sourceUrl: primaryLink?.url ?? null,
        specialConditions: values.specialConditions.trim() || null
      };
      if (JSON.stringify(versionPayload.extraConditions).length > 20_000)
        throw new Error("Слишком много текста в условиях. Сократите пояснения перед сохранением.");
      let product = progress.current.product;

      if (product === null) {
        product = await apiRequest<CrmDepositProduct>(
          "/crm/deposit-products",
          {
            body: JSON.stringify({
              bankPublicId: values.bankPublicId,
              description: values.description.trim() || null,
              externalCode: values.externalCode.trim() || null,
              name: values.name.trim(),
              productType: values.productType,
              seoDescription: values.seoDescription.trim() || null,
              seoTitle: values.seoTitle.trim() || null,
              slug: values.slug,
              status: "draft"
            }),
            method: "POST"
          },
          csrfToken
        );
      }

      progress.current.product = product;
      Object.assign(versionPayload.extraConditions, {
        productDraft: {
          revision: product.revision,
          description: values.description.trim() || null, externalCode: values.externalCode.trim() || null,
          name: values.name.trim(), productType: values.productType, slug: values.slug,
          seoDescription: values.seoDescription.trim() || null, seoTitle: values.seoTitle.trim() || null
        }
      });
      const rateBands = completeRates ? values.rateBands.map((band, index) => ({
        amountFrom: decimal(band.amountFrom), amountTo: band.amountTo.trim() ? decimal(band.amountTo) : null,
        conditionGroup: band.conditionGroup.trim() || null, displayPriority: (index + 1) * 10,
        effectiveRate: null, nominalRate: decimal(band.nominalRate), rateKind: band.rateKind,
        termFromDays: Number(band.termFromDays), termToDays: Number(band.termToDays),
        pensionAllClients: band.pensionAllClients
      })) : [];
      Object.assign(versionPayload, { rateBands });

      let offer = progress.current.offer;
      if (offer === null) {
        offer = await apiRequest<CrmDepositOffer>(
          "/crm/deposit-offers",
          {
            body: JSON.stringify({
              depositProductPublicId: product.publicId,
              slug: context.product === null ? "main" : `${values.currencyCode.toLowerCase()}-${values.openingChannel}-${Date.now().toString(36)}`
            }),
            method: "POST"
          },
          csrfToken
        );
      }
      progress.current.offer = offer;

      const editableVersion =
        progress.current.version !== null &&
        ["draft", "rejected"].includes(progress.current.version.publicationStatus)
          ? progress.current.version
          : null;
      let version =
        editableVersion === null
          ? await apiRequest<CrmDepositOfferVersion>(
              `/crm/deposit-offers/${offer.publicId}/versions`,
              { body: JSON.stringify(versionPayload), method: "POST" },
              csrfToken
            )
          : await apiRequest<CrmDepositOfferVersion>(
              `/crm/deposit-offers/${offer.publicId}/versions/${editableVersion.versionNumber}`,
              {
                body: JSON.stringify({ ...versionPayload, revision: editableVersion.revision }),
                method: "PATCH"
              },
              csrfToken
            );
      progress.current.version = version;
      if (completeRates) {
        setValues(current => ({ ...current, rateBands: version.rateBands.map((band, index) =>
        rateBandValues(band, { amountFrom: "", amountTo: "", termFromDays: "", termToDays: "" }, index)) }));
      }

      if (draftOnly) {
        const newCtx = { offer: progress.current.offer, product: progress.current.product, publishedVersion: context.publishedVersion, templateProduct: null, version: progress.current.version };
        showToast("Черновик условий сохранён.");
        await onSaved("Черновик условий сохранён.", newCtx);
        return;
      }
      setPublicationPending(true);
      await finishPublication(offer, version);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось сохранить вклад."); showToast(reason instanceof Error ? reason.message : "Не удалось сохранить вклад.", "error");
    } finally {
      setPending(false);
    }
  }

  async function unpublish() {
    const offer = context.offer;
    const publishedVersion = context.publishedVersion;
    if (offer === null || publishedVersion === null) return;
    if (
      !window.confirm(
        `Снять «${values.name}» с публикации? Вклад исчезнет из каталога, но версия останется в журнале.`
      )
    ) {
      return;
    }

    setPending(true);
    setError(null);
    try {
      await apiRequest<CrmDepositOfferVersion>(
        `/crm/deposit-offers/${offer.publicId}/versions/${publishedVersion.versionNumber}/archive`,
        {
          body: JSON.stringify({ revision: publishedVersion.revision }),
          method: "POST"
        },
        csrfToken
      );
      await onSaved("Вклад снят с публикации. Данные и история версий сохранены.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось снять вклад с публикации.");
    } finally {
      setPending(false);
    }
  }

  const readiness = [
    {
      label: "Название и банк",
      ready: values.name.trim().length > 0 && values.bankPublicId.length > 0
    },
    {
      label: "Суммы, сроки и ставки корректны",
      ready: rateBandsError(values.rateBands) === null
    },
    {
      label: "Официальный источник",
      ready: values.productLinks.some(l => validHttpUrl(l.url)) && values.sourceCheckedAt.length >= 16
    }
  ];
  const canUnpublish =
    context.publishedVersion !== null &&
    currentUser.permissions.includes("catalog.version.archive");

  return (
    <form
      className="catalog-editor"
      onInvalidCapture={revealInvalidField}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          const target = e.target as HTMLElement;
          if (target.tagName !== 'TEXTAREA' && target.tagName !== 'BUTTON') {
            e.preventDefault();
          }
        }
      }}
      onSubmit={save}
    >
      <header className="catalog-editor__header">
        <div>
          <button className="catalog-editor__back" onClick={onCancel} type="button">
            ← К продуктам
          </button>
          <div className="catalog-editor__title">
            <h2>
              {context.product === null
                ? context.templateProduct === null
                  ? "Новый вклад"
                  : `Новый на основе «${context.templateProduct.name}»`
                : values.name}
            </h2>
            <span>
              {context.version === null
                ? "Новая версия"
                : (publicationLabels[context.version.publicationStatus] ??
                  context.version.publicationStatus)}
            </span>
          </div>
          <p>
            {banks.find((bank) => bank.publicId === values.bankPublicId)?.name ?? "Банк не выбран"}
            {context.version === null
              ? " · Черновик"
              : ` · Версия ${context.version.versionNumber}`}
          </p>
        </div>
        <div className="catalog-editor__actions">
          {context.product === null && isEditing ? (
            <label className="catalog-template-select">
              Взять за основу
              <select
                disabled={pending}
                onChange={(event) => void onTemplateSelect(event.target.value)}
                value={context.templateProduct?.publicId ?? ""}
              >
                <option value="">Пустая карточка</option>
                {products.map((product) => (
                  <option key={product.publicId} value={product.publicId}>
                    {product.bank.name} — {product.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {!isEditing && context.publishedVersion !== null && currentUser.permissions.includes("catalog.version.archive") ? (
            <button
              className="secondary-button danger-button"
              disabled={pending}
              onClick={() => void unpublish()}
              type="button"
            >
              Снять с публикации
            </button>
          ) : null}

          {!isEditing && context.product !== null ? (
            <button
              className="secondary-button danger-button"
              disabled={pending}
              onClick={() => void handleDelete()}
              type="button"
            >
              Удалить навсегда
            </button>
          ) : null}

          {!isEditing ? (
            <button 
              className="primary-button" 
              disabled={pending} 
              onClick={() => setIsEditing(true)} 
              type="button"
            >
              Редактировать
            </button>
          ) : null}

          {isEditing ? (
            <button className="secondary-button" disabled={pending} onClick={handleCancelEdit} type="button">
              Отмена
            </button>
          ) : null}

          {isEditing ? (
            <button
              className="secondary-button"
              data-intent="draft"
              formNoValidate
              disabled={pending || publicationPending}
              type="submit"
            >
              Сохранить черновик
            </button>
          ) : null}

          {isEditing ? (
            <button className="primary-button" disabled={pending} type="submit">
              {pending
                ? "Сохраняем…"
                : publicationPending
                  ? "Завершить публикацию"
                  : canApprove && canPublish
                    ? "Сохранить и опубликовать"
                    : "Отправить на проверку"}
            </button>
          ) : null}
        </div>
      </header>

      {error === null ? null : (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}

      {toast && (
        <div style={{
          position: 'fixed',
          top: '32px',
          right: '32px',
          zIndex: 9999,
          background: toast.type === "success" ? '#f0fdf4' : '#fef2f2',
          border: `1px solid ${toast.type === "success" ? '#bbf7d0' : '#fecaca'}`,
          padding: '16px 24px',
          borderRadius: '12px',
          boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
          display: 'flex',
          alignItems: 'center',
          gap: '12px'
        }}>
          <span style={{ fontSize: '20px' }}>{toast.type === "success" ? '✅' : '❌'}</span>
          <span style={{ fontSize: '15px', fontWeight: 500, color: toast.type === "success" ? '#166534' : '#991b1b' }}>
            {toast.message}
          </span>
        </div>
      )}

      <nav className="catalog-editor-nav" aria-label="Разделы формы">
        <a href="#dep-basics">1. Основные</a>
        <a href="#dep-rates">2. Ставки</a>
        <a href="#dep-ops">3. Операции</a>
        <a href="#dep-checks">4. Условия</a>
        <a href="#dep-conditions">5. Дополнительно</a>
        <a href="#dep-source">6. Проверка</a>
      </nav>

      

      <fieldset className="catalog-editor-fields" disabled={pending || publicationPending || !isEditing}>
        <div className="catalog-editor__grid">
          <div className="catalog-editor__main">

            {/* ─────────────────────────────────────
                РАЗДЕЛ 1: ОСНОВНЫЕ ПАРАМЕТРЫ
            ───────────────────────────────────── */}
            <section className="catalog-form-section" id="dep-basics" style={{ background: '#fff', padding: '32px', borderRadius: '16px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', marginBottom: '32px', border: '1px solid #eaeaea' }}>
              <div className="catalog-form-section__heading" style={{ marginBottom: '24px', borderBottom: '1px solid #eaeaea', paddingBottom: '16px', display: 'flex', alignItems: 'center', gap: '16px' }}>
                <span style={{ background: '#16a34a', color: '#fff', width: '32px', height: '32px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '15px' }}>1</span>
                <div>
                  <h3 style={{ margin: 0, fontSize: '20px', fontWeight: 600, color: '#111' }}>Основные параметры</h3>
                  <p style={{ margin: '4px 0 0 0', fontSize: '15px', color: '#666' }}>Выберите банк, укажите название и тип продукта.</p>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px' }}>
                {/* Банк и логотип */}
                <div style={{ gridColumn: '1 / -1', display: 'flex', gap: '24px', alignItems: 'flex-start', background: '#f9fafb', padding: '20px', borderRadius: '12px', border: '1px solid #eaeaea' }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ display: 'block', fontSize: '15px', fontWeight: 500, marginBottom: '8px', color: '#374151' }}>
                      Банк
                    </label>
                    <select
                      disabled={context.product !== null}
                      onChange={(event) => setField("bankPublicId", event.target.value)}
                      required
                      value={values.bankPublicId}
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none', background: '#fff' }}
                    >
                      <option value="">Выберите банк</option>
                      {banks
                        .filter(
                          (bank) => bank.status === "active" || bank.publicId === values.bankPublicId
                        )
                        .map((bank) => (
                          <option key={bank.publicId} value={bank.publicId}>
                            {bank.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  {selectedBank && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '12px 16px', background: '#fff', borderRadius: '8px', border: '1px solid #eaeaea', minWidth: '250px' }}>
                      <CatalogBankMark bank={selectedBank} />
                      <div style={{ display: 'flex', flexDirection: 'column' }}>
                        <strong style={{ fontSize: '15px', color: '#111' }}>{selectedBank.shortName ?? selectedBank.name}</strong>
                        <span style={{ fontSize: '12px', color: '#6b7280' }}>Выбранный банк</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Название */}
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={{ display: 'block', fontSize: '15px', fontWeight: 500, marginBottom: '8px', color: '#374151' }}>
                    Название продукта
                  </label>
                  <input
                    maxLength={500}
                    onChange={(event) => changeName(event.target.value)}
                    required
                    placeholder="Например, Вклад Надёжный"
                    value={values.name}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                  />
                </div>

                {/* Тип */}
                <div>
                  <label style={{ display: 'block', fontSize: '15px', fontWeight: 500, marginBottom: '8px', color: '#374151' }}>
                    Тип продукта
                  </label>
                  <select
                    onChange={(event) =>
                      setValues((current) => ({
                        ...current,
                        productType: event.target.value as ProductFormValues["productType"],
                        interestPaymentFrequency: event.target.value === "savings_account" ? "monthly" : current.interestPaymentFrequency,
                        terms: { ...current.terms, balanceBasis: event.target.value === "savings_account" ? "unknown" : "standard" },
                        rateBands: event.target.value === "savings_account" ? current.rateBands.map(band => ({ ...band, termFromDays: "1", termToDays: "36500" })) : current.rateBands,
                        categoryLabel: ["Вклад", "Счёт"].includes(current.categoryLabel)
                          ? event.target.value === "savings_account" ? "Счёт" : "Вклад"
                          : current.categoryLabel
                      }))
                    }
                    value={values.productType}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none', background: '#fff' }}
                  >
                    <option value="deposit">Вклад</option>
                    <option value="savings_account">Накопительный счёт</option>
                  </select>
                </div>

                {/* Выплата процентов */}
                <div style={{  }}>
                  <label style={{ display: 'block', fontSize: '15px', fontWeight: 500, marginBottom: '8px', color: '#374151' }}>
                    Выплата процентов
                  </label>
                  <select
                    onChange={(event) => {
                      const val = event.target.value as ProductFormValues["interestPaymentFrequency"];
                      setValues((prev) => ({
                        ...prev,
                        interestPaymentFrequency: val,
              rateBands: prev.rateBands.map(band => ({ ...band, effectiveRate: "" }))
                      }));
                    }}
                    value={values.interestPaymentFrequency}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none', background: '#fff' }}
                  >
                    <option value="at_maturity">В конце срока</option>
                    <option value="monthly">Ежемесячно</option>
                    <option value="quarterly">Ежеквартально</option>
                    <option value="annually">Ежегодно</option>
                    <option value="upfront">В начале срока (Авансом)</option>
                  </select>
                </div>

                {/* Валюта */}
                <ProductCurrencyPicker
                  value={values.currencyCode}
                  onChange={(code) => setField("currencyCode", code)}
                />
              </div>
            </section>

            {/* ─────────────────────────────────────
                РАЗДЕЛ 2: ТАБЛИЦА СТАВОК И СРОКОВ
            ───────────────────────────────────── */}
            <section className="catalog-form-section" id="dep-rates" style={{ background: '#fff', padding: '32px', borderRadius: '16px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', marginBottom: '32px', border: '1px solid #eaeaea' }}>
              <div className="catalog-form-section__heading" style={{ marginBottom: '24px', borderBottom: '1px solid #eaeaea', paddingBottom: '16px', display: 'flex', alignItems: 'center', gap: '16px' }}>
                <span style={{ background: '#16a34a', color: '#fff', width: '32px', height: '32px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '15px' }}>2</span>
                <div>
                  <h3 style={{ margin: 0, fontSize: '20px', fontWeight: 600, color: '#111' }}>Таблица ставок и сроков</h3>
                  <p style={{ margin: '4px 0 0 0', fontSize: '15px', color: '#666' }}>Добавьте диапазоны сроков, сумм и укажите ставки.</p>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <DepositTermsEditor value={values.terms} onChange={terms => setField("terms", terms)} savings={values.productType === "savings_account"} />
                {values.productType === "savings_account" && <p>Счёт бессрочный. Задайте ставки по суммам и механизм начисления в «Особых правилах».</p>}
                {values.rateBands.map((band, index) => (
                  <div key={band.key} style={{ background: '#f9fafb', padding: '20px', borderRadius: '12px', border: '1px solid #eaeaea', position: 'relative' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                      <strong style={{ fontSize: '16px', color: '#111' }}>Диапазон {index + 1}</strong>
                      {values.rateBands.length > 1 && (
                        <button
                          onClick={() => removeRateBand(index)}
                          type="button"
                          style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: '13px', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                        >
                          Удалить
                        </button>
                      )}
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '16px' }}>
                      <div hidden={values.productType === "savings_account"}>
                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                          Срок от (дней)
                        </label>
                        <input
                          min={1}
                          onChange={(event) => setRateBand(index, "termFromDays", event.target.value)}
                          required
                          type="number"
                          value={band.termFromDays}
                          style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                        />
                      </div>
                      <div hidden={values.productType === "savings_account"}>
                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                          Срок до (дней)
                        </label>
                        <input
                          min={1}
                          onChange={(event) => setRateBand(index, "termToDays", event.target.value)}
                          required
                          type="number"
                          value={band.termToDays}
                          style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                          Сумма от ({values.currencyCode})
                        </label>
                        <input
                          inputMode="decimal"
                          onChange={(event) => setRateBand(index, "amountFrom", event.target.value)}
                          required
                          value={band.amountFrom}
                          style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                          Сумма до ({values.currencyCode})
                        </label>
                        <input
                          inputMode="decimal"
                          onChange={(event) => setRateBand(index, "amountTo", event.target.value)}
                          placeholder="Без ограничений"
                          value={band.amountTo}
                          style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                          Ставка, %
                        </label>
                        <input
                          inputMode="decimal"
                          onChange={(event) => {
                            const v = event.target.value.replace(/[^0-9.,]/g, "").replace(",", ".");
                            setRateBand(index, "nominalRate", v);
                          }}
                          required
                          placeholder="0,00"
                          value={band.nominalRate.replace(".", ",")}
                          style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #16a34a', fontSize: '15px', outline: 'none', fontWeight: 600, color: '#16a34a' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                          <span>Доход за {values.productType === "savings_account" ? "30" : band.termToDays || "…"} дней, %</span>
                          <span style={{ fontSize: '11px', color: '#6b7280', fontWeight: 400 }} title="Ориентировочный расчёт, точные даты и округления определяет банк">Авторасчёт</span>
                        </label>
                        <input
                          inputMode="decimal"
                          readOnly
                          aria-label="Расчётная доходность за период"
                          placeholder="Уточняется у банка"
                          value={automaticEffectiveRate(values.productType === "savings_account" ? { ...band, termToDays: "30" } : band, values)}
                          style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                          <span>Тип ставки</span>
                        </label>
                        <select
                          onChange={(event) =>
                            setRateBand(index, "rateKind", event.target.value as RateBandFormValues["rateKind"])
                          }
                          value={band.rateKind}
                          style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none', background: '#fff' }}
                        >
                          <option value="base">Базовая</option>
                          <option value="conditional">При выполнении условий</option>
                          <option value="salary">Для зарплатных клиентов</option>
                          <option value="pensioner">Для пенсионеров</option>
                          <option value="premium">Для премиум-клиентов</option>
                          <option value="custom">Свой вариант</option>
                        </select>
                      </div>
                    </div>

                    {/* Дополнительные поля в зависимости от типа ставки */}
                    {band.rateKind !== "base" && (
                      <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px dashed #d1d5db' }}>
                        {(band.rateKind === "salary" || band.rateKind === "premium") && (
                          <div>
                            <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                              Подпись условия на сайте
                            </label>
                            <input
                              maxLength={200}
                              onChange={(event) => setRateBand(index, "conditionGroup", event.target.value)}
                              placeholder={band.rateKind === "premium" ? `Я премиум-клиент в ${selectedBank?.name ?? "банке"}` : `Я зарплатный клиент в ${selectedBank?.name ?? "банке"}`}
                              value={band.conditionGroup}
                              style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                            />
                            <p style={{ margin: '6px 0 0', fontSize: '12px', color: '#6b7280' }}>Эта подпись будет показана в карточке ставки на сайте.</p>
                          </div>
                        )}

                        {band.rateKind === "pensioner" && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            <div>
                              <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                                Подпись условия на сайте
                              </label>
                              <input
                                maxLength={200}
                                onChange={(event) => setRateBand(index, "conditionGroup", event.target.value)}
                                placeholder={`Я получаю пенсию в ${selectedBank?.name ?? "банке"}`}
                                value={band.conditionGroup}
                                style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                              />
                            </div>
                          </div>
                        )}

                        {band.rateKind === "conditional" && (
                          <div>
                            <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                              Краткое описание условия
                            </label>
                            <input
                              maxLength={200}
                              onChange={(event) => setRateBand(index, "conditionGroup", event.target.value)}
                              placeholder="Например: для новых денег"
                              value={band.conditionGroup}
                              style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                            />
                          </div>
                        )}

                        {band.rateKind === "custom" && (() => {
                          const parts = (band.conditionGroup || "").split("|#|");
                          const customTitle = parts[0] || "";
                          const customDesc = parts[1] || "";
                          return (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                              <div>
                                <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                                  Заголовок (Свой вариант)
                                </label>
                                <input
                                  maxLength={100}
                                  onChange={(event) => setRateBand(index, "conditionGroup", event.target.value + "|#|" + customDesc)}
                                  placeholder="Например: Повышенная ставка"
                                  value={customTitle}
                                  style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                                />
                              </div>
                              <div>
                                <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                                  Описание (Свой вариант)
                                </label>
                                <input
                                  maxLength={97}
                                  onChange={(event) => setRateBand(index, "conditionGroup", customTitle + "|#|" + event.target.value)}
                                  placeholder="Например: Доступна для всех участников осенней акции"
                                  value={customDesc}
                                  style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                                />
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                ))}

                <button
                  onClick={addRateBand}
                  type="button"
                  style={{ alignSelf: 'flex-start', padding: '10px 16px', background: '#f0fdf4', color: '#16a34a', border: '1px dashed #16a34a', borderRadius: '8px', fontSize: '15px', fontWeight: 600, cursor: 'pointer' }}
                >
                  ＋ Добавить диапазон
                </button>
              </div>
            </section>

            {/* ─────────────────────────────────────
                РАЗДЕЛ 3: ОПЕРАЦИИ
            ───────────────────────────────────── */}
            <section className="catalog-form-section" id="dep-ops" style={{ background: '#fff', padding: '32px', borderRadius: '16px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', marginBottom: '32px', border: '1px solid #eaeaea' }}>
              <div className="catalog-form-section__heading" style={{ marginBottom: '24px', borderBottom: '1px solid #eaeaea', paddingBottom: '16px', display: 'flex', alignItems: 'center', gap: '16px' }}>
                <span style={{ background: '#16a34a', color: '#fff', width: '32px', height: '32px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '15px' }}>3</span>
                <div>
                  <h3 style={{ margin: 0, fontSize: '20px', fontWeight: 600, color: '#111' }}>Операции</h3>
                  <p style={{ margin: '4px 0 0 0', fontSize: '15px', color: '#666' }}>Способ открытия, минимальные суммы, выплата процентов и досрочное закрытие.</p>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px' }}>
                {/* Способ открытия */}
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={{ display: 'block', fontSize: '15px', fontWeight: 500, marginBottom: '8px', color: '#374151' }}>
                    Способ открытия
                  </label>
                  <select
                    onChange={(event) =>
                      setField("openingChannel", event.target.value as ProductFormValues["openingChannel"])
                    }
                    value={values.openingChannel}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none', background: '#fff' }}
                  >
                    <option value="any">Любым способом</option>
                    <option value="online">Онлайн</option>
                    <option value="branch">В отделении</option>
                  </select>
                </div>

                {/* Минимальная сумма открытия */}
                {values.openingChannel === "any" && (
                  <>
                    <div>
                      <label style={{ display: 'block', fontSize: '15px', fontWeight: 500, marginBottom: '8px', color: '#374151' }}>
                        Мин. сумма онлайн ({values.currencyCode})
                      </label>
                      <input
                        inputMode="decimal"
                        onChange={(event) => setMinAmount(event.target.value)}
                        placeholder="0"
                        value={values.minAmount}
                        style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '15px', fontWeight: 500, marginBottom: '8px', color: '#374151' }}>
                        Мин. сумма в отделении ({values.currencyCode})
                      </label>
                      <input
                        inputMode="decimal"
                        onChange={(event) => setField("minAmountOffline", event.target.value)}
                        placeholder="0"
                        value={values.minAmountOffline}
                        style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                      />
                    </div>
                  </>
                )}

                {values.openingChannel === "online" && (
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={{ display: 'block', fontSize: '15px', fontWeight: 500, marginBottom: '8px', color: '#374151' }}>
                      Мин. сумма онлайн ({values.currencyCode})
                    </label>
                    <input
                      inputMode="decimal"
                      onChange={(event) => setMinAmount(event.target.value)}
                      placeholder="0"
                      value={values.minAmount}
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                    />
                  </div>
                )}

                {values.openingChannel === "branch" && (
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={{ display: 'block', fontSize: '15px', fontWeight: 500, marginBottom: '8px', color: '#374151' }}>
                      Мин. сумма в отделении ({values.currencyCode})
                    </label>
                    <input
                      inputMode="decimal"
                      onChange={(event) => setField("minAmountOffline", event.target.value)}
                      placeholder="0"
                      value={values.minAmountOffline}
                      style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                    />
                  </div>
                )}

                {/* Досрочное расторжение */}
                <div style={{ gridColumn: '1 / -1', padding: '20px', background: '#f9fafb', borderRadius: '12px', border: '1px solid #eaeaea', marginTop: '8px' }}>
                  <label style={{ display: 'block', fontSize: '15px', fontWeight: 500, marginBottom: '8px', color: '#374151' }}>
                    Досрочное расторжение
                  </label>
                  <select
                    onChange={(event) =>
                      setField(
                        "earlyTerminationRule",
                        event.target.value as ProductFormValues["earlyTerminationRule"]
                      )
                    }
                    value={values.earlyTerminationRule}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none', background: '#fff', marginBottom: '16px' }}
                  >
                    <option value="demand_rate">По ставке до востребования</option>
                    <option value="special_conditions">Особые условия</option>
                    <option value="not_allowed">Нельзя расторгнуть</option>
                  </select>

                  {/* Ставка при закрытии */}
                  {values.earlyTerminationRule === "demand_rate" && (
                    <div>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                        Ставка до востребования, %
                      </label>
                      <input
                        inputMode="decimal"
                        onChange={(event) => setField("earlyTerminationRate", event.target.value.replace(/[^0-9.,]/g, "").replace(",", "."))}
                        placeholder="0.01"
                        value={values.earlyTerminationRate.replace(".", ",")}
                        style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                      />
                    </div>
                  )}

                  {/* Текст особых условий */}
                  {values.earlyTerminationRule === "special_conditions" && (
                    <div>
                      <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                        Текст особых условий
                      </label>
                      <input
                        onChange={(event) => setField("earlyTerminationText", event.target.value)}
                        placeholder="Например: За досрочное закрытие будут удержаны выплаченные проценты"
                        value={values.earlyTerminationText}
                        style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                      />
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* ─────────────────────────────────────
                РАЗДЕЛ 4: ЧЕК-БОКСЫ УСЛОВИЙ
            ───────────────────────────────────── */}
            <section className="catalog-form-section" id="dep-checks" style={{ background: '#fff', padding: '32px', borderRadius: '16px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', marginBottom: '32px', border: '1px solid #eaeaea' }}>
              <div className="catalog-form-section__heading" style={{ marginBottom: '24px', borderBottom: '1px solid #eaeaea', paddingBottom: '16px', display: 'flex', alignItems: 'center', gap: '16px' }}>
                <span style={{ background: '#16a34a', color: '#fff', width: '32px', height: '32px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '15px' }}>4</span>
                <div>
                  <h3 style={{ margin: 0, fontSize: '20px', fontWeight: 600, color: '#111' }}>Условия и аудитория</h3>
                  <p style={{ margin: '4px 0 0 0', fontSize: '15px', color: '#666' }}>Настройте пополнение, снятие, капитализацию и целевую аудиторию.</p>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '16px' }}>
                {/* Пополнение */}
                <div style={{ background: values.replenishmentAvailable ? '#f0fdf4' : '#f9fafb', border: `1px solid ${values.replenishmentAvailable ? '#86efac' : '#eaeaea'}`, padding: '16px', borderRadius: '12px', transition: 'all 0.2s' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}>
                    <input
                      checked={values.replenishmentAvailable}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setField("replenishmentAvailable", checked);
                        if (!checked) {
                          setField("replenishmentHasAddl", false);
                          setField("replenishmentConditionText", "");
                        }
                      }}
                      type="checkbox"
                      style={{ width: '20px', height: '20px', accentColor: '#16a34a', cursor: 'pointer' }}
                    />
                    <strong style={{ fontSize: '16px', color: '#111' }}>Пополнение</strong>
                  </label>
                  {values.replenishmentAvailable ? (
                    <div style={{ marginTop: '16px', paddingLeft: '32px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>Текст (на сайте)</label>
                        <input
                          onChange={(event) => setField("replenishmentConditionText", event.target.value)}
                          placeholder="Доступно"
                          value={values.replenishmentConditionText}
                          style={{ width: '100%', maxWidth: '300px', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                        />
                      </div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                        <input
                          checked={values.replenishmentHasAddl}
                          onChange={(event) => setField("replenishmentHasAddl", event.target.checked)}
                          type="checkbox"
                          style={{ width: '20px', height: '20px', accentColor: '#f97316', cursor: 'pointer' }}
                        />
                        <span style={{ fontSize: '15px', color: '#374151' }}>Есть доп. условия (иконка станет <strong style={{ color: '#f97316' }}>оранжевой ⚠</strong>)</span>
                      </label>
                    </div>
                  ) : (
                    <p style={{ margin: '8px 0 0 32px', fontSize: '15px', color: '#6b7280' }}>На сайте будет написано: <strong>Недоступно</strong></p>
                  )}
                </div>

                {/* Частичное снятие */}
                <div style={{ background: values.partialWithdrawalAvailable ? '#f0fdf4' : '#f9fafb', border: `1px solid ${values.partialWithdrawalAvailable ? '#86efac' : '#eaeaea'}`, padding: '16px', borderRadius: '12px', transition: 'all 0.2s' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}>
                    <input
                      checked={values.partialWithdrawalAvailable}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setField("partialWithdrawalAvailable", checked);
                        if (!checked) {
                          setField("partialWithdrawalHasAddl", false);
                          setField("partialWithdrawalConditionText", "");
                        }
                      }}
                      type="checkbox"
                      style={{ width: '20px', height: '20px', accentColor: '#16a34a', cursor: 'pointer' }}
                    />
                    <strong style={{ fontSize: '16px', color: '#111' }}>Частичное снятие</strong>
                  </label>
                  {values.partialWithdrawalAvailable ? (
                    <div style={{ marginTop: '16px', paddingLeft: '32px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>Текст (на сайте)</label>
                        <input
                          onChange={(event) => setField("partialWithdrawalConditionText", event.target.value)}
                          placeholder="Доступно"
                          value={values.partialWithdrawalConditionText}
                          style={{ width: '100%', maxWidth: '300px', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                        />
                      </div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                        <input
                          checked={values.partialWithdrawalHasAddl}
                          onChange={(event) => setField("partialWithdrawalHasAddl", event.target.checked)}
                          type="checkbox"
                          style={{ width: '20px', height: '20px', accentColor: '#f97316', cursor: 'pointer' }}
                        />
                        <span style={{ fontSize: '15px', color: '#374151' }}>Есть доп. условия (иконка станет <strong style={{ color: '#f97316' }}>оранжевой ⚠</strong>)</span>
                      </label>
                    </div>
                  ) : (
                    <p style={{ margin: '8px 0 0 32px', fontSize: '15px', color: '#6b7280' }}>На сайте будет написано: <strong>Недоступно</strong></p>
                  )}
                </div>

                {/* Капитализация */}
                <div style={{ background: values.capitalizationAvailable ? '#f0fdf4' : '#f9fafb', border: `1px solid ${values.capitalizationAvailable ? '#86efac' : '#eaeaea'}`, padding: '16px', borderRadius: '12px', transition: 'all 0.2s' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}>
                    <input
                      checked={values.capitalizationAvailable}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setValues((prev) => ({
                          ...prev,
                          capitalizationAvailable: checked,
                          rateBands: prev.rateBands.map(band => ({ ...band, effectiveRate: "" }))
                        }));
                      }}
                      type="checkbox"
                      style={{ width: '20px', height: '20px', accentColor: '#16a34a', cursor: 'pointer' }}
                    />
                    <strong style={{ fontSize: '16px', color: '#111' }}>Капитализация</strong>
                  </label>
                  {values.capitalizationAvailable ? (
                    <div style={{ marginTop: '16px', paddingLeft: '32px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>Текст (на сайте)</label>
                          <input
                            onChange={(event) => setField("capitalizationConditionText", event.target.value)}
                            placeholder="Каждый месяц"
                            value={values.capitalizationConditionText}
                            style={{ width: '100%', maxWidth: '300px', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>Период (дней)</label>
                          <input
                            type="number"
                            min={1}
                            onChange={(event) => setField("capitalizationInterval", event.target.value)}
                            placeholder="30"
                            value={values.capitalizationInterval}
                            style={{ width: '100px', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                          />
                        </div>
                      </div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', marginTop: '4px' }}>
                        <input
                          checked={values.includeCapitalizationInRate}
                          onChange={(event) => {
                            const checked = event.target.checked;
                            setValues((prev) => ({
                              ...prev,
                              includeCapitalizationInRate: checked,
                              rateBands: prev.rateBands.map(band => ({ ...band, effectiveRate: "" }))
                            }));
                          }}
                          type="checkbox"
                          style={{ width: '20px', height: '20px', accentColor: '#16a34a', cursor: 'pointer' }}
                        />
                        <span style={{ fontSize: '15px', color: '#374151' }}>Учитывать в фактическом проценте</span>
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                        <input
                          checked={values.capitalizationHasAddl}
                          onChange={(event) => setField("capitalizationHasAddl", event.target.checked)}
                          type="checkbox"
                          style={{ width: '20px', height: '20px', accentColor: '#f97316', cursor: 'pointer' }}
                        />
                        <span style={{ fontSize: '15px', color: '#374151' }}>Есть доп. условия (иконка станет <strong style={{ color: '#f97316' }}>оранжевой ⚠</strong>)</span>
                      </label>
                    </div>
                  ) : (
                    <p style={{ margin: '8px 0 0 32px', fontSize: '15px', color: '#6b7280' }}>На сайте будет написано: <strong>Недоступно</strong></p>
                  )}
                </div>

                {/* Автопродление */}
                <div style={{ background: values.autoRenewalAvailable ? '#f0fdf4' : '#f9fafb', border: `1px solid ${values.autoRenewalAvailable ? '#86efac' : '#eaeaea'}`, padding: '16px', borderRadius: '12px', transition: 'all 0.2s' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}>
                    <input
                      checked={values.autoRenewalAvailable}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setField("autoRenewalAvailable", checked);
                        if (!checked) {
                          setField("autoRenewalHasAddl", false);
                          setField("autoRenewalConditionText", "");
                        }
                      }}
                      type="checkbox"
                      style={{ width: '20px', height: '20px', accentColor: '#16a34a', cursor: 'pointer' }}
                    />
                    <strong style={{ fontSize: '16px', color: '#111' }}>Автопродление</strong>
                  </label>
                  {values.autoRenewalAvailable ? (
                    <div style={{ marginTop: '16px', paddingLeft: '32px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>Текст (на сайте)</label>
                        <input
                          onChange={(event) => setField("autoRenewalConditionText", event.target.value)}
                          placeholder="Доступно"
                          value={values.autoRenewalConditionText}
                          style={{ width: '100%', maxWidth: '300px', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                        />
                      </div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                        <input
                          checked={values.autoRenewalHasAddl}
                          onChange={(event) => setField("autoRenewalHasAddl", event.target.checked)}
                          type="checkbox"
                          style={{ width: '20px', height: '20px', accentColor: '#f97316', cursor: 'pointer' }}
                        />
                        <span style={{ fontSize: '15px', color: '#374151' }}>Есть доп. условия (иконка станет <strong style={{ color: '#f97316' }}>оранжевой ⚠</strong>)</span>
                      </label>
                    </div>
                  ) : (
                    <p style={{ margin: '8px 0 0 32px', fontSize: '15px', color: '#6b7280' }}>На сайте будет написано: <strong>Недоступно</strong></p>
                  )}
                </div>

                <hr style={{ margin: '8px 0', border: 'none', borderTop: '1px solid #e5e7eb' }} />

                {/* Доп. параметры и аудитория */}
                <h4 style={{ margin: '0 0 8px 0', fontSize: '16px', fontWeight: 600 }}>Аудитория и оформление</h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '16px' }}>
                  
                  {/* Резиденты */}
                  <div style={{ background: '#f9fafb', padding: '16px', borderRadius: '12px', border: '1px solid #eaeaea' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}>
                      <input
                        checked={values.residentOnly}
                        onChange={(event) => setField("residentOnly", event.target.checked)}
                        type="checkbox"
                        style={{ width: '20px', height: '20px', accentColor: '#16a34a' }}
                      />
                      <span style={{ fontSize: '15px', fontWeight: 500, color: '#111' }}>Только резидентам РФ</span>
                    </label>
                    {!values.residentOnly && (
                      <p style={{ margin: '8px 0 0 30px', fontSize: '12px', color: '#6b7280' }}>На сайте: доступно резидентам и нерезидентам</p>
                    )}
                  </div>

                  {/* Пенсионеры */}
                  <div style={{ background: '#f9fafb', padding: '16px', borderRadius: '12px', border: '1px solid #eaeaea' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}>
                      <input
                        checked={values.pensionersAllowed}
                        onChange={(event) => setField("pensionersAllowed", event.target.checked)}
                        type="checkbox"
                        style={{ width: '20px', height: '20px', accentColor: '#16a34a' }}
                      />
                      <span style={{ fontSize: '15px', fontWeight: 500, color: '#111' }}>Пенсионерам</span>
                    </label>
                  </div>

                  {/* Зарплатные */}
                  <div style={{ background: '#f9fafb', padding: '16px', borderRadius: '12px', border: '1px solid #eaeaea' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}>
                      <input
                        checked={values.salaryClientsAllowed}
                        onChange={(event) => setField("salaryClientsAllowed", event.target.checked)}
                        type="checkbox"
                        style={{ width: '20px', height: '20px', accentColor: '#16a34a' }}
                      />
                      <span style={{ fontSize: '15px', fontWeight: 500, color: '#111' }}>Зарплатным клиентам</span>
                    </label>
                  </div>

                  {/* Премиум */}
                  <div style={{ background: values.premiumOnly ? '#fff1f2' : '#f9fafb', padding: '16px', borderRadius: '12px', border: `1px solid ${values.premiumOnly ? '#fecdd3' : '#eaeaea'}`, transition: 'all 0.2s' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}>
                      <input
                        checked={values.premium}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setField("premium", checked);
                          if (!checked) setField("premiumOnly", false);
                        }}
                        type="checkbox"
                        style={{ width: '20px', height: '20px', accentColor: values.premiumOnly ? '#be123c' : '#16a34a' }}
                      />
                      <span style={{ fontSize: '15px', fontWeight: 500, color: '#111' }}>Премиум</span>
                    </label>
                    <p style={{ margin: '8px 0 0 30px', fontSize: '12px', color: '#6b7280' }}>
                      {values.premiumOnly 
                        ? 'Карточка станет бордовой на сайте' 
                        : (values.premium ? 'В фильтрах будет надбавка для премиум' : 'Нет надбавки для премиума')}
                    </p>
                    
                    {values.premium && (
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', marginTop: '12px', marginLeft: '30px' }}>
                        <input
                          checked={values.premiumOnly}
                          onChange={(event) => setField("premiumOnly", event.target.checked)}
                          type="checkbox"
                          style={{ width: '20px', height: '20px', accentColor: '#be123c' }}
                        />
                        <span style={{ fontSize: '13px', color: '#374151', fontWeight: values.premiumOnly ? 600 : 400 }}>Только для премиум-клиентов</span>
                      </label>
                    )}
                  </div>

                  {/* Эффективная ставка */}
                  <div style={{ background: '#f9fafb', padding: '16px', borderRadius: '12px', border: '1px solid #eaeaea' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}>
                      <input
                        checked={values.showEffectiveRate}
                        onChange={(event) => setField("showEffectiveRate", event.target.checked)}
                        type="checkbox"
                        style={{ width: '20px', height: '20px', accentColor: '#16a34a' }}
                      />
                      <span style={{ fontSize: '15px', fontWeight: 500, color: '#111' }}>Показывать фактический процент на сайте (с учетом капитализации)</span>
                    </label>
                  </div>
                </div>
              </div>
            </section>

            {/* ─────────────────────────────────────
                РАЗДЕЛ 5: УСЛОВИЯ
            ───────────────────────────────────── */}
            <section className="catalog-form-section" id="dep-conditions" style={{ background: '#fff', padding: '32px', borderRadius: '16px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', marginBottom: '32px', border: '1px solid #eaeaea' }}>
              <div className="catalog-form-section__heading" style={{ marginBottom: '24px', borderBottom: '1px solid #eaeaea', paddingBottom: '16px', display: 'flex', alignItems: 'center', gap: '16px' }}>
                <span style={{ background: '#16a34a', color: '#fff', width: '32px', height: '32px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '15px' }}>5</span>
                <div>
                  <h3 style={{ margin: 0, fontSize: '20px', fontWeight: 600, color: '#111' }}>Условия</h3>
                  <p style={{ margin: '4px 0 0 0', fontSize: '15px', color: '#666' }}>Настройте дополнительные условия для карточки вклада на сайте.</p>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {values.conditions.length === 0 ? (
                  <div style={{ background: '#f9fafb', padding: '24px', borderRadius: '12px', border: '1px dashed #d1d5db', textAlign: 'center' }}>
                    <p style={{ margin: 0, fontSize: '15px', color: '#6b7280' }}>
                      Дополнительные условия не добавлены.
                      <br />
                      На сайте в карточке будет написано: <strong>«Дополнительные условия не требуются»</strong>.
                    </p>
                  </div>
                ) : (
                  values.conditions.map((condition, index) => (
                    <div key={condition.key} style={{ background: '#f9fafb', padding: '20px', borderRadius: '12px', border: '1px solid #eaeaea', position: 'relative' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                        <strong style={{ fontSize: '16px', color: '#111' }}>Условие {index + 1}</strong>
                        <button
                          onClick={() => removeCondition(index)}
                          type="button"
                          style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: '13px', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                        >
                          Удалить
                        </button>
                      </div>
                      
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                            Название условия
                          </label>
                          <input
                            maxLength={180}
                            onChange={(event) => setCondition(index, "title", event.target.value)}
                            placeholder="Например: Для новых денег"
                            value={condition.title}
                            style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                            Полное описание
                          </label>
                          <label><input type="checkbox" checked={condition.required ?? false} onChange={event => setCondition(index, "required", event.target.checked)} />Обязательно для открытия</label>
                          <label><input type="checkbox" checked={condition.affectsRate ?? false} onChange={event => setCondition(index, "affectsRate", event.target.checked)} />Влияет на ставку</label>
                          <textarea
                            maxLength={3000}
                            onChange={(event) => setCondition(index, "description", event.target.value)}
                            placeholder="Подробное описание условия..."
                            rows={3}
                            value={condition.description}
                            style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none', resize: 'vertical' }}
                          />
                        </div>
                      </div>
                    </div>
                  ))
                )}

                <button
                  onClick={addCondition}
                  type="button"
                  style={{ alignSelf: 'flex-start', padding: '10px 16px', background: '#f0fdf4', color: '#16a34a', border: '1px dashed #16a34a', borderRadius: '8px', fontSize: '15px', fontWeight: 600, cursor: 'pointer', marginTop: '8px' }}
                >
                  ＋ Добавить условие
                </button>
              </div>
            </section>

          </div>{/* catalog-editor__main */}

          {/* ASIDE: Источник и готовность */}
          <aside className="catalog-editor__aside" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            <section id="dep-source" style={{ background: '#fff', padding: '24px', borderRadius: '16px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', border: '1px solid #eaeaea' }}>
              <h3 style={{ margin: '0 0 16px 0', fontSize: '18px', fontWeight: 600, color: '#111' }}>Источник</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                    Дата фактической проверки
                  </label>
                  <div style={{ position: 'relative' }}>
                    <input
                      max={dateInputValue(null)}
                      onChange={(event) => setField("sourceCheckedAt", event.target.value)}
                      type="datetime-local"
                      value={values.sourceCheckedAt}
                      style={{ width: '100%', padding: '8px 100px 8px 12px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                    />
                    <button 
                      type="button" 
                      onClick={() => setField("sourceCheckedAt", dateInputValue(null))}
                      style={{ position: 'absolute', right: '4px', top: '50%', transform: 'translateY(-50%)', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '8px', cursor: 'pointer', fontSize: '12px', color: '#16a34a', fontWeight: 500, padding: '4px 8px', zIndex: 2 }}
                      title="Установить на сейчас"
                    >
                      ✏️ Сейчас
                    </button>
                  </div>
                  <p style={{ margin: '6px 0 0 0', fontSize: '12px', color: '#6b7280' }}>Обновляется автоматически по МСК.</p>
                </div>

                <div>
                  <h4 style={{ margin: '0 0 8px 0', fontSize: '15px', fontWeight: 500, color: '#374151' }}>Кнопки со ссылками на продукт</h4>
                  
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {values.productLinks.map((link, index) => (
                      <div key={link.key} style={{ background: '#f9fafb', padding: '12px', borderRadius: '8px', border: '1px solid #eaeaea', display: 'flex', flexDirection: 'column', gap: '8px', position: 'relative' }}>
                        <button 
                          type="button" 
                          onClick={() => removeProductLink(index)}
                          style={{ position: 'absolute', right: '8px', top: '8px', background: 'none', border: 'none', color: '#ef4444', fontSize: '16px', cursor: 'pointer', padding: 0, lineHeight: 1 }}
                        >
                          &times;
                        </button>
                        <div>
                          <label style={{ display: 'block', fontSize: '12px', color: '#6b7280', marginBottom: '4px' }}>Текст кнопки</label>
                          <input 
                            value={link.label}
                            onChange={(e) => setProductLink(index, 'label', e.target.value)}
                            placeholder="На страницу банка"
                            style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', fontSize: '12px', color: '#6b7280', marginBottom: '4px' }}>URL-ссылка</label>
                          <input 
                            value={link.url}
                            onChange={(e) => setProductLink(index, 'url', e.target.value)}
                            placeholder="https://bank.ru/..."
                            type="url"
                            style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                          />
                        </div>
                        {values.productLinks.length > 1 && (
                          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', marginTop: '4px' }}>
                            <input 
                              type="radio" 
                              name="primaryButton"
                              checked={link.isPrimary || (index === 0 && !values.productLinks.some(l => l.isPrimary))}
                              onChange={() => setPrimaryLink(index)}
                              style={{ width: '16px', height: '16px', accentColor: '#16a34a', cursor: 'pointer' }}
                            />
                            <span style={{ fontSize: '13px', color: '#374151', fontWeight: 500 }}>Отображать на маленькой карточке</span>
                          </label>
                        )}
                      </div>
                    ))}
                    
                    <button 
                      onClick={addProductLink}
                      type="button" 
                      style={{ padding: '8px', background: '#f0fdf4', color: '#16a34a', border: '1px dashed #16a34a', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}
                    >
                      ＋ Добавить ссылку
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <section style={{ background: '#fff', padding: '24px', borderRadius: '16px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', border: '1px solid #eaeaea' }}>
              <h3 style={{ margin: '0 0 16px 0', fontSize: '18px', fontWeight: 600, color: '#111' }}>Адрес в каталоге</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                    URL-slug (автоматически)
                  </label>
                  <input
                    onChange={(event) => {
                      setSlugTouched(true);
                      setField("slug", event.target.value.toLowerCase());
                    }}
                    pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                    required
                    value={values.slug}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none', background: '#f9fafb' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                    SEO-заголовок
                  </label>
                  <input
                    maxLength={250}
                    onChange={(event) => setField("seoTitle", event.target.value)}
                    placeholder="Название вклада и банк"
                    value={values.seoTitle}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                    SEO-описание
                  </label>
                  <textarea
                    maxLength={500}
                    onChange={(event) => setField("seoDescription", event.target.value)}
                    placeholder="Краткое описание для поисковой выдачи"
                    rows={3}
                    value={values.seoDescription}
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none', resize: 'vertical' }}
                  />
                </div>
              </div>
            </section>

            <section style={{ background: '#fff', padding: '24px', borderRadius: '16px', boxShadow: '0 4px 12px rgba(0,0,0,0.05)', border: '1px solid #eaeaea' }}>
              <h3 style={{ margin: '0 0 8px 0', fontSize: '18px', fontWeight: 600, color: '#111' }}>Готовность к публикации</h3>
              <p style={{ margin: '0 0 16px 0', fontSize: '13px', color: '#6b7280' }}>Для публикации черновика необходимо заполнить следующие пункты:</p>
              
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {readiness.map((item) => (
                  <li key={item.label} style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                    <div style={{ 
                      width: '20px', height: '20px', borderRadius: '50%', flexShrink: 0,
                      display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 'bold',
                      background: item.ready ? '#16a34a' : '#ef4444', color: '#fff' 
                    }}>
                      {item.ready ? "✓" : "!"}
                    </div>
                    <div style={{ flexGrow: 1 }}>
                      <span style={{ fontSize: '15px', fontWeight: 500, color: item.ready ? '#111' : '#ef4444' }}>
                        {item.label}
                      </span>
                      {!item.ready && (
                        <p style={{ margin: '4px 0 0 0', fontSize: '12px', color: '#6b7280' }}>
                          {item.label === 'Название и банк' && 'Укажите название продукта и выберите банк.'}
                          {item.label === 'Суммы, сроки и ставки корректны' && 'Проверьте заполнение таблицы ставок (сроки и суммы).'}
                          {item.label === 'Официальный источник' && 'Укажите дату проверки и хотя бы одну корректную ссылку на продукт.'}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </aside>

        </div>{/* catalog-editor__grid */}
      </fieldset>
    </form>
  );
}

export function CatalogProductsWorkspace({
  csrfToken,
  currentUser
}: {
  csrfToken: string;
  currentUser: CrmAuthenticatedUser;
}) {
  const [banks, setBanks] = useState<CrmBank[]>([]);
  const [products, setProducts] = useState<CrmDepositProduct[]>([]);
  const [offers, setOffers] = useState<CrmDepositOffer[]>([]);
  const [query, setQuery] = useState("");
  const [bankFilter, setBankFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "draft">("all");
  const [typeFilter, setTypeFilter] = useState<"all" | "deposit" | "savings_account">("all");
  const [editor, setEditor] = useState<EditorContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function loadCatalog() {
    setLoading(true);
    try {
      const [bankPage, productPage, offerPage] = await requestCatalogData();
      setBanks(bankPage.items);
      setProducts(productPage.items);
      setOffers(offerPage.items);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось загрузить каталог.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    void requestCatalogData()
      .then(([bankPage, productPage, offerPage]) => {
        if (cancelled) return;
        setBanks(bankPage.items);
        setProducts(productPage.items);
        setOffers(offerPage.items);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : "Не удалось загрузить каталог.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function showEditor(context: EditorContext) {
    setEditor(context);
    window.requestAnimationFrame(() => window.scrollTo({ behavior: "smooth", top: 0 }));
  }

  async function editProduct(product: CrmDepositProduct, selectedOfferId?: string) {
    setOpeningId(product.publicId);
    setError(null);
    try {
      const offer = offers.find((item) => item.product.publicId === product.publicId && (selectedOfferId === undefined || item.publicId === selectedOfferId)) ?? null;
      if (offer === null) {
        showEditor({
          offer: null,
          product,
          publishedVersion: null,
          templateProduct: null,
          version: null
        });
        return;
      }
      const versions = await apiRequest<CrmListResponse<CrmDepositOfferVersion>>(
        `/crm/deposit-offers/${offer.publicId}/versions`
      );
      const editable = versions.items.find((version) =>
        ["draft", "rejected"].includes(version.publicationStatus)
      );
      const published = versions.items.find(
        (version) => version.versionNumber === offer.currentPublishedVersionNumber
      );
      showEditor({
        offer,
        product,
        publishedVersion: published ?? null,
        templateProduct: null,
        version: editable ?? published ?? versions.items[0] ?? null
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось открыть вклад.");
    } finally {
      setOpeningId(null);
    }
  }

  async function createFromTemplate(productPublicId: string) {
    if (productPublicId.length === 0) {
      showEditor({
        offer: null,
        product: null,
        publishedVersion: null,
        templateProduct: null,
        version: null
      });
      return;
    }
    const product = products.find((item) => item.publicId === productPublicId);
    if (product === undefined) return;
    setOpeningId(product.publicId);
    setError(null);
    try {
      const offer = offers.find((item) => item.product.publicId === product.publicId) ?? null;
      let version: CrmDepositOfferVersion | null = null;
      if (offer !== null) {
        const versions = await apiRequest<CrmListResponse<CrmDepositOfferVersion>>(
          `/crm/deposit-offers/${offer.publicId}/versions`
        );
        version =
          versions.items.find(
            (item) => item.versionNumber === offer.currentPublishedVersionNumber
          ) ??
          versions.items[0] ??
          null;
      }
      showEditor({
        offer: null,
        product: null,
        publishedVersion: null,
        templateProduct: product,
        version
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось взять вклад за основу.");
    } finally {
      setOpeningId(null);
    }
  }

  async function deleteProduct(product: CrmDepositProduct) {
    if (
      !window.confirm(
        `Удалить вклад «${product.name}» навсегда? Карточка, предложение, ставки и история версий будут удалены. Это действие нельзя отменить.`
      )
    )
      return;
    try {
      await apiRequest<void>(
        `/crm/deposit-products/${product.publicId}`,
        { body: JSON.stringify({ revision: product.revision }), method: "DELETE" },
        csrfToken
      );
      setEditor(null);
      setNotice("Вклад и вся история его версий удалены навсегда.");
      await loadCatalog();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось удалить вклад.");
    }
  }

  // ── Derived state ──────────────────────────────────────────────────────────

  const productStatus = (product: CrmDepositProduct): "active" | "draft" => {
    return offers.some(item => item.product.publicId === product.publicId && item.currentPublishedVersionNumber !== null) ? "active" : "draft";
  };

  const summary = useMemo(
    () => ({
      drafts: products.filter((p) => productStatus(p) === "draft").length,
      published: products.filter((p) => productStatus(p) === "active").length
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [offers, products]
  );

  const visibleProducts = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("ru-RU");
    return products.filter((product) => {
      // text search
      if (
        normalized.length > 0 &&
        ![product.name, product.bank.name]
          .join(" ")
          .toLocaleLowerCase("ru-RU")
          .includes(normalized)
      )
        return false;
      // bank filter
      if (bankFilter !== "all" && product.bank.publicId !== bankFilter) return false;
      // status filter
      if (statusFilter !== "all" && productStatus(product) !== statusFilter) return false;
      // type filter
      if (typeFilter !== "all" && product.productType !== typeFilter) return false;
      return true;
    }).sort((a, b) => {
      const bankCompare = a.bank.name.localeCompare(b.bank.name, "ru-RU");
      if (bankCompare !== 0) return bankCompare;
      return a.name.localeCompare(b.name, "ru-RU");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, offers, query, bankFilter, statusFilter, typeFilter]);

  
  const handleExportRates = async () => {
    try {
      const res = await apiRequest("/crm/offers-sync/export", { method: "GET" }, csrfToken);
      const blob = new Blob([JSON.stringify(res, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "deposit-rates.json";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError("Ошибка экспорта: " + err.message);
    }
  };

  const handleImportRates = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json";
    input.onchange = async (e: any) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        const res = await apiRequest("/crm/offers-sync/import", {
          method: "POST",
          body: JSON.stringify(data)
        }, csrfToken) as any;
        setNotice(`Импорт завершен! Создано: ${res.createdCount || 0}, Обновлено: ${res.updatedCount || 0}`);
        await loadCatalog(); // refresh list
      } catch (err: any) {
        setError("Ошибка импорта: " + err.message);
      }
    };
    input.click();
  };

  const canWrite = currentUser.permissions.includes("catalog.product.write");
  const activeFilters = [
    bankFilter !== "all",
    statusFilter !== "all",
    typeFilter !== "all",
    query.trim().length > 0
  ].filter(Boolean).length;

  // ── Editor split-view ──────────────────────────────────────────────────────

  if (editor !== null) {
    return (
      <div className="crm-content catalog-admin-content catalog-workspace">
        <aside className="catalog-editor-rail" style={{ background: '#f9fafb', borderRight: '1px solid #eaeaea' }}>
          <div className="catalog-editor-rail__tools" style={{ padding: '24px 20px 16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {canWrite ? (
              <button
                className="primary-button"
                onClick={() =>
                  showEditor({
                    offer: null,
                    product: null,
                    publishedVersion: null,
                    templateProduct: null,
                    version: null
                  })
                }
                type="button"
                style={{ width: '100%', borderRadius: '12px', padding: '12px', fontSize: '15px', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
              >
                <span style={{ fontSize: '18px' }}>＋</span> Создать новый
              </button>
            ) : null}
            <label style={{ flexGrow: 1, position: 'relative' }}>
              <span aria-hidden="true" style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: '#9ca3af', fontSize: '18px' }}>⌕</span>
              <input
                aria-label="Поиск вкладов"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Название или банк"
                type="search"
                value={query}
                style={{ 
                  width: '100%', padding: '12px 14px 12px 40px', 
                  borderRadius: '12px', border: 'none', 
                  fontSize: '14px', outline: 'none', background: '#f3f4f6',
                  color: '#111'
                }}
              />
            </label>
          </div>
          <p style={{ margin: '0 20px 16px', fontSize: '13px', color: '#6b7280', fontWeight: 500 }}>Найдено {visibleProducts.length} вкладов</p>
          <div className="catalog-editor-rail__list" style={{ padding: '0 20px 20px', display: 'flex', flexDirection: 'column', gap: '8px', borderTop: 'none' }}>
            {visibleProducts.map((product) => {
              const bank = banks.find((item) => item.publicId === product.bank.publicId);
              const active = editor.product?.publicId === product.publicId;

              return (
                <button
                  aria-current={active ? "true" : undefined}
                  disabled={openingId === product.publicId}
                  key={product.publicId}
                  onClick={() => void editProduct(product)}
                  type="button"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '14px',
                    width: '100%',
                    textAlign: 'left',
                    padding: '16px',
                    borderRadius: '16px',
                    background: active ? '#f0fdf4' : '#fff',
                    border: active ? '2px solid #16a34a' : '1px solid transparent',
                    boxShadow: active ? '0 4px 12px rgba(22, 163, 74, 0.1)' : '0 2px 6px rgba(0,0,0,0.02)',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                    position: 'relative'
                  }}
                  onMouseEnter={(e) => {
                    if (!active) e.currentTarget.style.boxShadow = '0 6px 12px rgba(0,0,0,0.05)';
                  }}
                  onMouseLeave={(e) => {
                    if (!active) e.currentTarget.style.boxShadow = '0 2px 6px rgba(0,0,0,0.02)';
                  }}
                >
                  <div style={{ flexShrink: 0 }}>
                    <CatalogBankMark bank={bank} />
                  </div>
                  <span style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', gap: '4px', overflow: 'hidden' }}>
                    <small style={{ fontSize: '13px', color: '#6b7280', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>{product.bank.name}</small>
                    <strong style={{ fontSize: '15px', color: '#111', fontWeight: 600, whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>{product.name}</strong>
                  </span>
                  <div style={{ flexShrink: 0 }}>
                    <ProductStatus status={productStatus(product)} />
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
        <div className="catalog-workspace__editor">
          {editor.product && <div className="catalog-variant-controls">
            <label>Вариант продукта (валюта / канал)
              <select value={editor.offer?.publicId ?? ""} disabled={openingId !== null} onChange={event => {
                if (editor.product && window.confirm("Открыть другой вариант? Сначала сохраните текущие изменения.")) void editProduct(editor.product, event.target.value);
              }}>
                {!editor.offer && <option value="">Новый вариант</option>}
                {offers.filter(offer => offer.product.publicId === editor.product!.publicId).map(offer => <option key={offer.publicId} value={offer.publicId}>{offer.slug === "main" ? "Основной" : offer.slug}</option>)}
              </select>
            </label>
            <button type="button" className="secondary-button" onClick={() => {
              if (window.confirm("Создать отдельный вариант со своими ставками? Сначала сохраните текущие изменения.")) showEditor({ product: editor.product, offer: null, version: null, publishedVersion: null, templateProduct: null });
            }}>Добавить валюту / вариант</button>
          </div>}
          <ProductEditor
            banks={banks}
            context={editor}
            csrfToken={csrfToken}
            currentUser={currentUser}
            key={`${editor.product?.publicId ?? editor.templateProduct?.publicId ?? "new-product"}:${editor.offer?.publicId ?? "new-variant"}:${editor.version?.versionNumber ?? 0}`}
            onCancel={() => setEditor(null)}
            onDelete={deleteProduct}
            onSaved={async (message, newContext) => {
              if (newContext) {
                setEditor(newContext);
              }
              await loadCatalog();
            }}
            onTemplateSelect={createFromTemplate}
            products={products}
          />
        </div>
      </div>
    );
  }

  // ── Main list view ─────────────────────────────────────────────────────────


  return (
    <div className="crm-content catalog-admin-content" style={{ padding: '32px 40px', background: '#f9fafb', minHeight: '100vh', display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* ── HEADER & SEARCH ── */}
      <div style={{ background: '#fff', borderRadius: '24px', padding: '24px 32px', boxShadow: '0 4px 20px rgba(0,0,0,0.03)', display: 'flex', flexDirection: 'column', gap: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h1 style={{ fontSize: '28px', fontWeight: 700, color: '#111', margin: '0 0 8px 0', letterSpacing: '-0.02em' }}>Карточки вкладов</h1>
            <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '14px', color: '#16a34a', fontWeight: 500 }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#16a34a' }} />
                {summary.published} опубликовано
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '14px', color: '#f59e0b', fontWeight: 500 }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#f59e0b' }} />
                {summary.drafts} черновиков
              </span>
            </div>
          </div>
          
          <div style={{ display: 'flex', gap: '12px' }}>
            {canWrite && (
              <button
                className="secondary-button"
                onClick={handleExportRates}
                type="button"
                style={{ padding: '10px 16px', borderRadius: '12px', background: '#f3f4f6', border: 'none', fontWeight: 500, display: 'flex', gap: '8px', alignItems: 'center' }}
              >
                Экспорт
              </button>
            )}
            {canWrite && (
              <button
                className="secondary-button"
                onClick={handleImportRates}
                type="button"
                style={{ padding: '10px 16px', borderRadius: '12px', background: '#f3f4f6', border: 'none', fontWeight: 500, display: 'flex', gap: '8px', alignItems: 'center' }}
              >
                Импорт
              </button>
            )}
            {canWrite && (
              <button
                className="primary-button"
                onClick={() =>
                  showEditor({
                    offer: null,
                    product: null,
                    publishedVersion: null,
                    templateProduct: null,
                    version: null
                  })
                }
                type="button"
                style={{ padding: '10px 24px', borderRadius: '12px', fontWeight: 600, display: 'flex', gap: '8px', alignItems: 'center', boxShadow: '0 4px 12px rgba(22, 163, 74, 0.2)' }}
              >
                <span style={{ fontSize: '18px' }}>＋</span> Добавить вклад
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={{ flexGrow: 1, position: 'relative', minWidth: '300px' }}>
            <span aria-hidden="true" style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: '#9ca3af', fontSize: '20px' }}>⌕</span>
            <input
              aria-label="Поиск вкладов"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Название или банк"
              type="search"
              value={query}
              style={{ width: '100%', padding: '14px 16px 14px 46px', borderRadius: '12px', border: '1px solid #e5e7eb', fontSize: '15px', outline: 'none', background: '#f9fafb', transition: 'all 0.2s' }}
              onFocus={(e) => { e.currentTarget.style.background = '#fff'; e.currentTarget.style.borderColor = '#16a34a'; e.currentTarget.style.boxShadow = '0 0 0 4px rgba(22, 163, 74, 0.1)'; }}
              onBlur={(e) => { e.currentTarget.style.background = '#f9fafb'; e.currentTarget.style.borderColor = '#e5e7eb'; e.currentTarget.style.boxShadow = 'none'; }}
            />
          </label>
          
          <select
            onChange={(event) => setBankFilter(event.target.value)}
            value={bankFilter}
            style={{ padding: '14px 16px', borderRadius: '12px', border: '1px solid #e5e7eb', fontSize: '14px', outline: 'none', background: '#fff', minWidth: '180px', cursor: 'pointer' }}
          >
            <option value="all">Все банки</option>
            {banks.map((bank) => (
              <option key={bank.publicId} value={bank.publicId}>
                {bank.name}
              </option>
            ))}
          </select>
          
          <select
            onChange={(event) => setStatusFilter(event.target.value as any)}
            value={statusFilter}
            style={{ padding: '14px 16px', borderRadius: '12px', border: '1px solid #e5e7eb', fontSize: '14px', outline: 'none', background: '#fff', minWidth: '160px', cursor: 'pointer' }}
          >
            <option value="all">Все статусы</option>
            <option value="active">Опубликован</option>
            <option value="draft">Черновик</option>
          </select>
          
          <select
            onChange={(event) => setTypeFilter(event.target.value as any)}
            value={typeFilter}
            style={{ padding: '14px 16px', borderRadius: '12px', border: '1px solid #e5e7eb', fontSize: '14px', outline: 'none', background: '#fff', minWidth: '200px', cursor: 'pointer' }}
          >
            <option value="all">Все типы продуктов</option>
            <option value="deposit">Вклад</option>
            <option value="savings_account">Накопительный счёт</option>
          </select>
          
          {activeFilters > 0 && (
            <button
              onClick={() => {
                setQuery("");
                setBankFilter("all");
                setStatusFilter("all");
                setTypeFilter("all");
              }}
              type="button"
              style={{ padding: '14px 16px', borderRadius: '12px', background: 'transparent', border: 'none', color: '#6b7280', fontSize: '14px', fontWeight: 500, cursor: 'pointer' }}
            >
              ✕ Сбросить
            </button>
          )}
        </div>
      </div>

      {/* Notices */}
      {notice && (
        <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '16px 24px', borderRadius: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ color: '#166534', fontWeight: 500 }}>{notice}</span>
          <button onClick={() => setNotice(null)} style={{ background: 'none', border: 'none', fontSize: '24px', color: '#166534', cursor: 'pointer' }}>×</button>
        </div>
      )}
      {error && (
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', padding: '16px 24px', borderRadius: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ color: '#991b1b', fontWeight: 500 }}>{error}</span>
          <button onClick={() => setError(null)} style={{ background: 'none', border: 'none', fontSize: '24px', color: '#991b1b', cursor: 'pointer' }}>×</button>
        </div>
      )}

      {/* ── CARDS GRID ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: '24px' }}>
        {loading && products.length === 0 ? (
          <div style={{ gridColumn: '1 / -1', padding: '64px', textAlign: 'center', color: '#6b7280', fontSize: '16px' }}>Загружаем продукты…</div>
        ) : visibleProducts.length === 0 ? (
          <div style={{ gridColumn: '1 / -1', padding: '64px', textAlign: 'center', color: '#6b7280', fontSize: '16px' }}>
            {activeFilters > 0
              ? "Ничего не найдено. Попробуйте изменить фильтры."
              : "Вкладов пока нет. Добавьте первый продукт."}
          </div>
        ) : (
          visibleProducts.map((product) => {
            const offer = offers.find((item) => item.product.publicId === product.publicId);
            const bank = banks.find((item) => item.publicId === product.bank.publicId);
            const status = productStatus(product);
            const isOpening = openingId === product.publicId;

            return (
              <article 
                key={product.publicId}
                style={{
                  background: '#fff',
                  borderRadius: '24px',
                  border: '1px solid #f3f4f6',
                  boxShadow: '0 4px 16px rgba(0,0,0,0.04)',
                  padding: '24px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '20px',
                  position: 'relative',
                  transition: 'all 0.25s ease',
                  cursor: 'pointer'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-4px)'; e.currentTarget.style.boxShadow = '0 12px 24px rgba(0,0,0,0.08)'; e.currentTarget.style.borderColor = '#eaeaea'; }}
                onMouseLeave={(e) => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = '0 4px 16px rgba(0,0,0,0.04)'; e.currentTarget.style.borderColor = '#f3f4f6'; }}
                onClick={(e) => {
                  // Ignore if clicking on a button inside
                  if ((e.target as HTMLElement).closest('button')) return;
                  void editProduct(product);
                }}
              >
                {/* Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px' }}>
                  <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
                    <div style={{ flexShrink: 0 }}><CatalogBankMark bank={bank} /></div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <span style={{ fontSize: '13px', color: '#6b7280' }}>{product.bank.name}</span>
                      <strong style={{ fontSize: '18px', color: '#111', fontWeight: 600, lineHeight: 1.2 }}>{product.name}</strong>
                    </div>
                  </div>
                  <div style={{ flexShrink: 0 }}>
                    <ProductStatus status={status} />
                  </div>
                </div>

                <div style={{ display: 'inline-block', fontSize: '12px', padding: '4px 10px', background: '#f3f4f6', color: '#4b5563', borderRadius: '8px', width: 'fit-content', fontWeight: 500 }}>
                  {product.productType === "savings_account" ? "Накопительный счёт" : "Вклад"}
                </div>

                {/* Summary */}
                {product.seoDescription && (
                  <p style={{ margin: 0, fontSize: '14px', color: '#4b5563', lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {product.seoDescription}
                  </p>
                )}

                {/* Footer Meta & Button */}
                <div style={{ marginTop: 'auto', paddingTop: '20px', borderTop: '1px solid #f3f4f6', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                  <div style={{ display: 'flex', gap: '24px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <span style={{ fontSize: '11px', textTransform: 'uppercase', color: '#9ca3af', fontWeight: 600, letterSpacing: '0.05em' }}>Версия</span>
                      <strong style={{ fontSize: '14px', color: '#111' }}>
                        {offer?.currentPublishedVersionNumber !== null && offer !== undefined
                          ? `№ ${offer.currentPublishedVersionNumber}`
                          : "—"}
                      </strong>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <span style={{ fontSize: '11px', textTransform: 'uppercase', color: '#9ca3af', fontWeight: 600, letterSpacing: '0.05em' }}>Обновлён</span>
                      <strong style={{ fontSize: '14px', color: '#111' }}>{formatDate(product.updatedAt)}</strong>
                    </div>
                  </div>
                  
                  <button
                    disabled={isOpening}
                    onClick={(e) => { e.stopPropagation(); void editProduct(product); }}
                    type="button"
                    style={{
                      background: '#16a34a', color: '#fff', border: 'none', padding: '10px 20px', borderRadius: '10px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', transition: 'background 0.2s'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.background = '#15803d'}
                    onMouseLeave={(e) => e.currentTarget.style.background = '#16a34a'}
                  >
                    {isOpening ? "Открываем…" : "Изменить"}
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
