"use client";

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
import { effectiveDepositRateDecimal } from "@bank-scanner/contracts/deposit-rate";
import type {
  DepositCardFeatureKey,
  DepositCardIcon,
  DepositCardPresentation
} from "@bank-scanner/contracts/catalog";

import { apiRequest } from "../lib/api";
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
  currencyCode: string;
  allRegions: boolean;
  autoRenewalAvailable: boolean;
  bankPublicId: string;
  branchMinAmount: string;
  capitalizationAvailable: boolean;
  categoryLabel: string;
  conditionBorderColor: string;
  conditionIcon: DepositCardIcon;
  conditionLabel: string;
  conditions: ConditionFormValues[];
  description: string;
  earlyTerminationNote: string;
  earlyTerminationRate: string;
  earlyTerminationRule: "custom" | "demand_rate" | "preferential";
  eligibilityNote: string;
  externalCode: string;
  interestNote: string;
  interestPaymentFrequency: "annually" | "at_maturity" | "monthly" | "quarterly" | "upfront";
  pensionAvailable: boolean;
  premiumAvailable: boolean;
  salaryAvailable: boolean;
  showEffectiveRate: boolean;
  featurePresentation: FeaturePresentationFormValues[];
  maxAmount: string;
  maxTermDays: string;
  minAmount: string;
  minTermDays: string;
  name: string;
  metricPresentation: DepositCardPresentation["metrics"];
  nuances: string;
  openingChannel: "any" | "branch" | "mobile" | "online";
  openingNote: string;
  partialWithdrawalAvailable: boolean;
  partialWithdrawalNote: string;
  productType: "deposit" | "savings_account";
  rateBands: RateBandFormValues[];
  replenishmentAvailable: boolean;
  replenishmentNote: string;
  residentOnly: boolean;
  seoDescription: string;
  seoTitle: string;
  slug: string;
  sourceCheckedAt: string;
  sourceUrl: string;
  specialConditions: string;
  summary: string;
  autoRenewalNote: string;
}

interface FeaturePresentationFormValues {
  borderColor: string;
  enabled: boolean;
  icon: DepositCardIcon;
  key: DepositCardFeatureKey;
  label: string;
}

interface ConditionFormValues {
  affectsRate: boolean;
  description: string;
  key: string;
  required: boolean;
  title: string;
}

interface RateBandFormValues {
  amountFrom: string;
  amountTo: string;
  conditionGroup: string;
  effectiveRate: string;
  key: string;
  nominalRate: string;
  publicId: string | null;
  rateKind: "base" | "conditional" | "promotional";
  termFromDays: string;
  termToDays: string;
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
    autoRenewalNote: textValue(details.autoRenewalNote),
    branchMinAmount: textValue(opening.branchMinAmount),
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
              affectsRate: condition.affectsRate !== false,
              description,
              key: `condition-${index}`,
              required: condition.required !== false,
              title
            }
          ];
    }),
    earlyTerminationNote: textValue(details.earlyTerminationNote),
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
          saved !== undefined ||
          (presentationFeatures.length === 0 &&
            ["interest_payment", "replenishment", "partial_withdrawal", "minimum_amount"].includes(
              fallback.key
            )),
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
    partialWithdrawalNote: textValue(details.partialWithdrawalNote),
    replenishmentNote: textValue(details.replenishmentNote)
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
    termToDays: String(band?.termToDays ?? fallback.termToDays)
  };
}

function automaticEffectiveRate(
  band: RateBandFormValues,
  values: Pick<ProductFormValues, "capitalizationAvailable" | "interestPaymentFrequency">
): string {
  return (
    effectiveDepositRateDecimal({
      capitalizationAvailable: values.capitalizationAvailable,
      interestPaymentFrequency: values.interestPaymentFrequency,
      nominalRate: band.nominalRate.replace(",", "."),
      termDays: Number(band.termToDays)
    }) ?? ""
  )
    .replace(/\.0+$/, "")
    .replace(/(\.\d*?)0+$/, "$1");
}

function dateInputValue(value: string | null | undefined): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "Europe/Moscow",
    year: "numeric"
  }).formatToParts(value === undefined || value === null ? new Date() : new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "";

  return `${part("year")}-${part("month")}-${part("day")}`;
}

function initialValues(
  banks: CrmBank[],
  product: CrmDepositProduct | null,
  version: CrmDepositOfferVersion | null,
  templateProduct: CrmDepositProduct | null = null
): ProductFormValues {
  const sourceProduct = product ?? templateProduct;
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
    allRegions: version?.allRegions ?? true,
    autoRenewalAvailable: version?.autoRenewalAvailable ?? false,
    autoRenewalNote: details.autoRenewalNote,
    bankPublicId: sourceProduct?.bank.publicId ?? "",
    branchMinAmount: details.branchMinAmount,
    capitalizationAvailable: version?.capitalizationAvailable ?? false,
    categoryLabel:
      details.categoryLabel ||
      (sourceProduct?.productType === "savings_account" ? "Счёт" : "Вклад"),
    conditionBorderColor: details.conditionBorderColor,
    conditionIcon: details.conditionIcon,
    conditionLabel: details.conditionLabel,
    conditions: details.conditions,
    description: sourceProduct?.description ?? "",
    earlyTerminationNote: details.earlyTerminationNote,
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
    name: templateProduct === null ? (product?.name ?? "") : `${templateProduct.name} — копия`,
    nuances: details.nuances,
    openingChannel:
      (version?.openingChannel as ProductFormValues["openingChannel"] | undefined) ?? "online",
    openingNote: details.openingNote,
    partialWithdrawalAvailable: version?.partialWithdrawalAvailable ?? false,
    partialWithdrawalNote: details.partialWithdrawalNote,
    productType: sourceProduct?.productType ?? "deposit",
    rateBands:
      version !== null && version.rateBands.length > 0
        ? version.rateBands.map((item, index) => rateBandValues(item, fallback, index))
        : [rateBandValues(undefined, fallback, 0)],
    replenishmentAvailable: version?.replenishmentAvailable ?? false,
    replenishmentNote: details.replenishmentNote,
    residentOnly: version?.residentOnly ?? true,
    pensionAvailable: details.audiences.pension,
    premiumAvailable: details.audiences.premium,
    salaryAvailable: details.audiences.salary,
    showEffectiveRate: details.showEffectiveRate ?? true,
    seoDescription: sourceProduct?.seoDescription ?? "",
    seoTitle: sourceProduct?.seoTitle ?? "",
    slug:
      templateProduct === null
        ? (product?.slug ?? "")
        : `${templateProduct.slug}-copy-${Date.now().toString().slice(-6)}`,
    sourceCheckedAt: version?.sourceCheckedAt ? dateInputValue(version.sourceCheckedAt) : "",
    sourceUrl: version?.sourceUrl ?? "",
    specialConditions: version?.specialConditions ?? "",
    summary: sourceProduct?.summary ?? ""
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

function ProductPreview({
  bank,
  values
}: {
  bank: CrmBank | undefined;
  values: ProductFormValues;
}) {
  const previewBand = values.rateBands.reduce<RateBandFormValues | undefined>((best, band) => {
    if (best === undefined) return band;
    return Number(decimal(band.nominalRate)) > Number(decimal(best.nominalRate)) ? band : best;
  }, undefined);

  return (
    <section className="catalog-preview catalog-preview--wide">
      <div className="catalog-preview__heading">
        <h3>Краткий предпросмотр</h3>
        <span>Максимальная ставка; на сайте результат зависит от суммы и срока</span>
      </div>
      <div className="catalog-preview-card">
        <div className="catalog-preview-card__identity">
          <CatalogBankMark bank={bank} />
          <span>
            <small>{bank?.shortName ?? bank?.name ?? "Банк"}</small>
            <strong>{values.name || "Название вклада"}</strong>
          </span>
        </div>
        <div className="catalog-preview-card__terms">
          <span>
            <strong>
              {previewBand?.nominalRate ? `${formatRate(previewBand.nominalRate)}%` : "—"}
            </strong>
            <small>годовых</small>
          </span>
          <span>
            <strong>{previewBand?.termToDays || "—"} дн.</strong>
            <small>срок</small>
          </span>
        </div>
        <div className="catalog-preview-card__condition">
          {values.specialConditions ||
            values.conditions
              .map((condition) => condition.title)
              .filter(Boolean)
              .join("; ") ||
            values.rateBands.find((band) => band.rateKind !== "base")?.conditionGroup ||
            values.conditionLabel ||
            "Дополнительные условия не требуются"}
        </div>
      </div>
    </section>
  );
}

function ProductStatus({ status }: { status: string }) {
  return (
    <span className={`catalog-admin-status catalog-admin-status--${status}`}>
      {statusLabels[status] ?? status}
    </span>
  );
}

function requestCatalogData() {
  return Promise.all([
    apiRequest<CrmListResponse<CrmBank>>("/crm/banks"),
    apiRequest<CrmListResponse<CrmDepositProduct>>("/crm/deposit-products"),
    apiRequest<CrmListResponse<CrmDepositOffer>>("/crm/deposit-offers")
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
  onSaved: (message: string) => Promise<void>;
  onTemplateSelect: (productPublicId: string) => Promise<void>;
  products: CrmDepositProduct[];
  csrfToken: string;
}) {
  const [formValues, setValues] = useState(() =>
    initialValues(banks, context.product, context.version, context.templateProduct)
  );
  const values = { ...formValues, ...rateBounds(formValues.rateBands) };
  const progress = useRef({
    product: context.product,
    offer: context.offer,
    version: context.product === null ? null : context.version
  });
  const [slugTouched, setSlugTouched] = useState(context.product !== null);
  const [pending, setPending] = useState(false);
  const [publicationPending, setPublicationPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canApprove = currentUser.permissions.includes("catalog.version.approve");
  const canPublish = currentUser.permissions.includes("catalog.version.publish");
  const selectedBank = banks.find((bank) => bank.publicId === values.bankPublicId);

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
            amountFrom: current.minAmount,
            amountTo: current.maxAmount,
            conditionGroup: "",
            effectiveRate: "",
            key: `new-rate-${Date.now()}-${current.rateBands.length}`,
            nominalRate: "",
            publicId: null,
            rateKind: "base",
            termFromDays: nextTerm,
            termToDays: nextTerm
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
          affectsRate: true,
          description: "",
          key: `new-condition-${Date.now()}-${current.conditions.length}`,
          required: true,
          title: ""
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

  function setFeaturePresentation(index: number, changes: Partial<FeaturePresentationFormValues>) {
    setValues((current) => ({
      ...current,
      featurePresentation: current.featurePresentation.map((feature, featureIndex) =>
        featureIndex === index ? { ...feature, ...changes } : feature
      )
    }));
  }

  function setMetricPresentation(
    index: number,
    changes: Partial<DepositCardPresentation["metrics"][number]>
  ) {
    setValues((current) => ({
      ...current,
      metricPresentation: current.metricPresentation.map((metric, metricIndex) =>
        metricIndex === index ? { ...metric, ...changes } : metric
      )
    }));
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
      await onSaved("Вклад сохранён и опубликован в каталоге.");
    } else {
      await onSaved("Изменения сохранены и отправлены на проверку.");
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const draftOnly =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute("data-intent") === "draft";
    const validationError =
      rateBandsError(values.rateBands) ??
      (values.conditions.some(
        (condition) => !condition.title.trim() || !condition.description.trim()
      )
        ? "Заполните название и объяснение каждого условия или удалите пустое условие."
        : null) ??
      (values.branchMinAmount.trim() && !validAmount(values.branchMinAmount)
        ? "Проверьте минимальную сумму в офисе."
        : null) ??
      (values.earlyTerminationRate.trim() && !validRate(values.earlyTerminationRate)
        ? "Ставка при досрочном закрытии должна быть от 0 до 100%."
        : null) ??
      (values.sourceUrl.trim() && !validHttpUrl(values.sourceUrl)
        ? "Ссылка на источник должна начинаться с https:// или http://."
        : null) ??
      (!draftOnly && (!values.sourceCheckedAt || !validHttpUrl(values.sourceUrl))
        ? "Для публикации укажите официальную страницу и дату проверки. Пока можно сохранить черновик."
        : null);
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
      const minAmount = decimal(values.minAmount);
      const maxAmount = values.maxAmount.trim().length === 0 ? null : decimal(values.maxAmount);
      const earlyTerminationRate =
        values.earlyTerminationRate.trim().length === 0
          ? null
          : decimal(values.earlyTerminationRate);
      const minTermDays = Number(values.minTermDays);
      const maxTermDays = Number(values.maxTermDays);
      const versionPayload = {
        allRegions: values.allRegions,
        autoRenewalAvailable: values.autoRenewalAvailable,
        capitalizationAvailable: values.capitalizationAvailable,
        currencyCode: values.currencyCode,
        earlyTerminationRate,
        earlyTerminationRule: values.earlyTerminationRule,
        extraConditions: mergeEditorialDetails(context.version?.extraConditions, {
          audiences: {
            pension: values.pensionAvailable,
            premium: values.premiumAvailable,
            salary: values.salaryAvailable
          },
          showEffectiveRate: values.showEffectiveRate,
          autoRenewalNote: values.autoRenewalNote.trim() || null,
          conditions: values.conditions
            .map((condition) => ({
              affectsRate: condition.affectsRate,
              description: condition.description.trim(),
              required: condition.required,
              title: condition.title.trim()
            }))
            .filter((condition) => condition.title.length > 0 && condition.description.length > 0),
          earlyTerminationNote: values.earlyTerminationNote.trim() || null,
          eligibilityNote: values.eligibilityNote.trim() || null,
          interestNote: values.interestNote.trim() || null,
          nuances: values.nuances
            .split("\n")
            .map((item) => item.trim())
            .filter(Boolean),
          opening: {
            branchMinAmount:
              values.branchMinAmount.trim().length === 0 ? null : decimal(values.branchMinAmount),
            ...(values.openingChannel !== context.version?.openingChannel
              ? { channels: [values.openingChannel] }
              : {}),
            note: values.openingNote.trim() || null
          },
          partialWithdrawalNote: values.partialWithdrawalNote.trim() || null,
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
          replenishmentNote: values.replenishmentNote.trim() || null,
          schemaVersion: 2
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
          ? new Date(`${values.sourceCheckedAt}T00:00:00+03:00`).toISOString()
          : null,
        sourceUrl: values.sourceUrl.trim() || null,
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
              status: "active",
              summary: values.summary.trim() || null
            }),
            method: "POST"
          },
          csrfToken
        );
      } else {
        product = await apiRequest<CrmDepositProduct>(
          `/crm/deposit-products/${product.publicId}`,
          {
            body: JSON.stringify({
              description: values.description.trim() || null,
              externalCode: values.externalCode.trim() || null,
              name: values.name.trim(),
              productType: values.productType,
              revision: product.revision,
              seoDescription: values.seoDescription.trim() || null,
              seoTitle: values.seoTitle.trim() || null,
              slug: values.slug,
              status: "active",
              summary: values.summary.trim() || null
            }),
            method: "PATCH"
          },
          csrfToken
        );
      }

      progress.current.product = product;

      let offer = progress.current.offer;
      if (offer === null) {
        offer = await apiRequest<CrmDepositOffer>(
          "/crm/deposit-offers",
          {
            body: JSON.stringify({
              depositProductPublicId: product.publicId,
              slug: "main"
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
      const retainedBandIds = new Set(
        values.rateBands
          .map((bandValue) => bandValue.publicId)
          .filter((publicId): publicId is string => publicId !== null)
      );

      for (const existingBand of [...version.rateBands]) {
        if (retainedBandIds.has(existingBand.publicId)) continue;
        const currentBand = version.rateBands.find(
          (candidate) => candidate.publicId === existingBand.publicId
        );
        if (currentBand === undefined) continue;
        version = await apiRequest<CrmDepositOfferVersion>(
          `/crm/deposit-offers/${offer.publicId}/versions/${version.versionNumber}/rate-bands/${currentBand.publicId}`,
          {
            body: JSON.stringify({
              revision: currentBand.revision,
              versionRevision: version.revision
            }),
            method: "DELETE"
          },
          csrfToken
        );
        progress.current.version = version;
      }

      for (const [index, bandValue] of values.rateBands.entries()) {
        const ratePayload = {
          amountFrom: decimal(bandValue.amountFrom),
          amountTo: bandValue.amountTo.trim().length === 0 ? null : decimal(bandValue.amountTo),
          conditionGroup: bandValue.conditionGroup.trim() || null,
          displayPriority: (index + 1) * 10,
          effectiveRate: bandValue.effectiveRate.trim().length === 0
            ? decimal(automaticEffectiveRate(bandValue, values)) || null
            : decimal(bandValue.effectiveRate),
          nominalRate: decimal(bandValue.nominalRate),
          rateKind: bandValue.rateKind,
          termFromDays: Number(bandValue.termFromDays),
          termToDays: Number(bandValue.termToDays)
        };
        const currentBand =
          bandValue.publicId === null
            ? undefined
            : version.rateBands.find((candidate) => candidate.publicId === bandValue.publicId);

        version =
          currentBand === undefined
            ? await apiRequest<CrmDepositOfferVersion>(
                `/crm/deposit-offers/${offer.publicId}/versions/${version.versionNumber}/rate-bands`,
                {
                  body: JSON.stringify({ ...ratePayload, versionRevision: version.revision }),
                  method: "POST"
                },
                csrfToken
              )
            : await apiRequest<CrmDepositOfferVersion>(
                `/crm/deposit-offers/${offer.publicId}/versions/${version.versionNumber}/rate-bands/${currentBand.publicId}`,
                {
                  body: JSON.stringify({
                    ...ratePayload,
                    revision: currentBand.revision,
                    versionRevision: version.revision
                  }),
                  method: "PATCH"
                },
                csrfToken
              );
        progress.current.version = version;
        const savedBand =
          currentBand ??
          version.rateBands.find(
            (candidate) => candidate.displayPriority === ratePayload.displayPriority
          );
        if (savedBand)
          setValues((current) => ({
            ...current,
            rateBands: current.rateBands.map((band) =>
              band.key === bandValue.key ? { ...band, publicId: savedBand.publicId } : band
            )
          }));
      }

      if (draftOnly) {
        await onSaved(
          "Черновик условий сохранён. Для публикации откройте его снова и проверьте источник. Название и описание карточки сохраняются сразу."
        );
        return;
      }
      setPublicationPending(true);
      await finishPublication(offer, version);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось сохранить вклад.");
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
      ready: validHttpUrl(values.sourceUrl) && values.sourceCheckedAt.length === 10
    }
  ];
  const canUnpublish =
    context.publishedVersion !== null &&
    currentUser.permissions.includes("catalog.version.archive");

  return (
    <form className="catalog-editor" onInvalidCapture={revealInvalidField} onSubmit={save}>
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
          {context.product === null ? (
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
          {canUnpublish ? (
            <button
              className="secondary-button danger-button"
              disabled={pending}
              onClick={() => void unpublish()}
              type="button"
            >
              Снять с публикации
            </button>
          ) : null}
          {context.product === null ? null : (
            <button
              className="secondary-button danger-button"
              disabled={pending}
              onClick={() => void onDelete(context.product!)}
              type="button"
            >
              Удалить навсегда
            </button>
          )}
          <button className="secondary-button" disabled={pending} onClick={onCancel} type="button">
            Отмена
          </button>
          <button
            className="secondary-button"
            data-intent="draft"
            disabled={pending || publicationPending}
            type="submit"
          >
            Сохранить черновик
          </button>
          <button className="primary-button" disabled={pending} type="submit">
            {pending
              ? "Сохраняем…"
              : publicationPending
                ? "Завершить публикацию"
                : canApprove && canPublish
                  ? "Сохранить и опубликовать"
                  : "Отправить на проверку"}
          </button>
        </div>
      </header>

      {error === null ? null : (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      <nav className="catalog-editor-nav" aria-label="Разделы формы вклада">
        <a href="#deposit-basics">1. Карточка</a>
        <a href="#deposit-rates">2. Ставки</a>
        <a href="#deposit-operations">3. Операции</a>
        <a href="#deposit-conditions">4. Условия</a>
        <a href="#deposit-source">5. Проверка</a>
      </nav>
      <details className="catalog-editor-details">
        <summary>Посмотреть краткий предпросмотр</summary>
        <ProductPreview bank={selectedBank} values={values} />
      </details>

      <fieldset className="catalog-editor-fields" disabled={pending || publicationPending}>
        <div className="catalog-editor__grid">
          <div className="catalog-editor__main">
            <section className="catalog-form-section" id="deposit-basics">
              <div className="catalog-form-section__heading">
                <span>01</span>
                <div>
                  <h3>Основные данные</h3>
                  <p>Название и описание, которые увидит клиент.</p>
                </div>
              </div>
              <div className="catalog-form-fields">
                <label>
                  Банк
                  <select
                    disabled={context.product !== null}
                    onChange={(event) => setField("bankPublicId", event.target.value)}
                    required
                    value={values.bankPublicId}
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
                </label>
                <div className="catalog-bank-logo-control">
                  <span>Логотип банка</span>
                  <div>
                    <CatalogBankMark bank={selectedBank} />
                    <span>
                      <strong>
                        {selectedBank?.shortName ?? selectedBank?.name ?? "Банк не выбран"}
                      </strong>
                      <small>Меняется в разделе «Банки»</small>
                    </span>
                  </div>
                </div>
                <label>
                  Название продукта
                  <input
                    maxLength={500}
                    onChange={(event) => changeName(event.target.value)}
                    required
                    value={values.name}
                  />
                </label>
                <label>
                  Тип продукта
                  <select
                    onChange={(event) =>
                      setValues((current) => ({
                        ...current,
                        productType: event.target.value as ProductFormValues["productType"],
                        categoryLabel: ["Вклад", "Счёт"].includes(current.categoryLabel)
                          ? event.target.value === "savings_account"
                            ? "Счёт"
                            : "Вклад"
                          : current.categoryLabel
                      }))
                    }
                    value={values.productType}
                  >
                    <option value="deposit">Вклад</option>
                    <option value="savings_account">Накопительный счёт</option>
                  </select>
                </label>
                <label>
                  Валюта предложения
                  <input readOnly value={values.currencyCode} />
                  <small>
                    Валюта существующей версии сохраняется. Новые предложения создаются в рублях.
                  </small>
                </label>
                <label className="catalog-form-field--wide">
                  Краткое описание
                  <textarea
                    maxLength={1000}
                    onChange={(event) => setField("summary", event.target.value)}
                    rows={2}
                    value={values.summary}
                  />
                </label>
              </div>
            </section>

            <section className="catalog-form-section" id="deposit-rates">
              <div className="catalog-form-section__heading">
                <span>02</span>
                <div>
                  <h3>Суммы, сроки и ставки</h3>
                  <p>
                    Для фиксированного срока заполните «от» — «до» подставится автоматически. Для
                    диапазона измените «до». Общие границы вклада рассчитываются из строк ставок.
                  </p>
                </div>
              </div>
              <p className="catalog-editor-help">
                Валюта: {values.currencyCode}. Суммы и сроки вводятся ниже в строках ставок. Пустая
                верхняя граница суммы означает «без ограничения».
              </p>
              <div className="catalog-rate-bands">
                {values.rateBands.map((band, index) => (
                  <div className="catalog-rate-band" key={band.key}>
                    <div className="catalog-rate-band__heading">
                      <strong>Ставка {index + 1}</strong>
                      {values.rateBands.length > 1 ? (
                        <button
                          aria-label={`Удалить тарифный диапазон ${index + 1}`}
                          onClick={() => removeRateBand(index)}
                          type="button"
                        >
                          Удалить
                        </button>
                      ) : null}
                    </div>
                    <div className="catalog-rate-band__fields">
                      <label>
                        Срок от, дней
                        <input
                          min={1}
                          onChange={(event) =>
                            setRateBand(index, "termFromDays", event.target.value)
                          }
                          required
                          type="number"
                          value={band.termFromDays}
                        />
                      </label>
                      <label>
                        Срок до, дней
                        <input
                          min={1}
                          onChange={(event) => setRateBand(index, "termToDays", event.target.value)}
                          required
                          type="number"
                          value={band.termToDays}
                        />
                      </label>
                      <label>
                        Сумма от, {values.currencyCode}
                        <input
                          inputMode="decimal"
                          onChange={(event) => setRateBand(index, "amountFrom", event.target.value)}
                          required
                          value={band.amountFrom}
                        />
                      </label>
                      <label>
                        Сумма до, {values.currencyCode}
                        <input
                          inputMode="decimal"
                          onChange={(event) => setRateBand(index, "amountTo", event.target.value)}
                          placeholder="Без ограничения"
                          value={band.amountTo}
                        />
                      </label>
                      <label>
                        Ставка, %
                        <input
                          inputMode="decimal"
                          onChange={(event) =>
                            setRateBand(index, "nominalRate", event.target.value)
                          }
                          required
                          value={band.nominalRate}
                        />
                      </label>
                      <label>
                        Эффективная ставка, %
                        <input
                          inputMode="decimal"
                          onChange={(event) =>
                            setRateBand(index, "effectiveRate", event.target.value.replace(/[^0-9.,]/g, ""))
                          }
                          placeholder={automaticEffectiveRate(band, values)}
                          title="Оставьте пустым для автоматического расчета"
                          value={band.effectiveRate}
                        />
                        <small>Оставьте пустым для авторасчёта</small>
                      </label>
                      <label>
                        Тип ставки
                        <select
                          onChange={(event) =>
                            setRateBand(
                              index,
                              "rateKind",
                              event.target.value as RateBandFormValues["rateKind"]
                            )
                          }
                          value={band.rateKind}
                        >
                          <option value="base">Базовая</option>
                          <option value="conditional">При выполнении условий</option>
                          <option value="promotional">Промо</option>
                        </select>
                      </label>
                      <label className="catalog-rate-band__condition">
                        Для кого действует ставка
                        <input
                          maxLength={200}
                          onChange={(event) =>
                            setRateBand(index, "conditionGroup", event.target.value)
                          }
                          placeholder="Например, новый клиент"
                          value={band.conditionGroup}
                        />
                      </label>
                    </div>
                  </div>
                ))}
                <button className="catalog-add-rate" onClick={addRateBand} type="button">
                  ＋ Добавить диапазон
                </button>
              </div>
            </section>

            <section className="catalog-form-section" id="deposit-operations">
              <div className="catalog-form-section__heading">
                <span>03</span>
                <div>
                  <h3>Открытие и операции</h3>
                  <p>Эти параметры используются в фильтрах и подробной карточке вклада.</p>
                </div>
              </div>
              <div className="catalog-form-fields catalog-form-fields--four">
                <label>
                  Минимум в офисе, {values.currencyCode}
                  <input
                    inputMode="decimal"
                    onChange={(event) => setField("branchMinAmount", event.target.value)}
                    placeholder="Как онлайн"
                    value={values.branchMinAmount}
                  />
                </label>
                <label>
                  Способ открытия
                  <select
                    onChange={(event) =>
                      setField(
                        "openingChannel",
                        event.target.value as ProductFormValues["openingChannel"]
                      )
                    }
                    value={values.openingChannel}
                  >
                    <option value="online">Онлайн</option>
                    <option value="mobile">В приложении</option>
                    <option value="branch">В отделении</option>
                    <option value="any">Любым способом</option>
                  </select>
                </label>
                <label>
                  Выплата процентов
                  <select
                    onChange={(event) =>
                      setField(
                        "interestPaymentFrequency",
                        event.target.value as ProductFormValues["interestPaymentFrequency"]
                      )
                    }
                    value={values.interestPaymentFrequency}
                  >
                    <option value="at_maturity">В конце срока</option>
                    <option value="monthly">Ежемесячно</option>
                    <option value="quarterly">Ежеквартально</option>
                    <option value="annually">Ежегодно</option>
                    <option value="upfront">В начале срока</option>
                  </select>
                </label>
                <label>
                  Досрочное расторжение
                  <select
                    onChange={(event) =>
                      setField(
                        "earlyTerminationRule",
                        event.target.value as ProductFormValues["earlyTerminationRule"]
                      )
                    }
                    value={values.earlyTerminationRule}
                  >
                    <option value="demand_rate">По ставке до востребования</option>
                    <option value="preferential">Льготная ставка</option>
                    <option value="custom">Особое правило</option>
                  </select>
                </label>
                <label>
                  Ставка при закрытии, %
                  <input
                    inputMode="decimal"
                    onChange={(event) => setField("earlyTerminationRate", event.target.value)}
                    placeholder="0,01"
                    value={values.earlyTerminationRate}
                  />
                </label>
              </div>
              <div className="catalog-form-checks">
                <label>
                  <input
                    checked={values.replenishmentAvailable}
                    onChange={(event) => setField("replenishmentAvailable", event.target.checked)}
                    type="checkbox"
                  />{" "}
                  Пополнение
                </label>
                <label>
                  <input
                    checked={values.partialWithdrawalAvailable}
                    onChange={(event) =>
                      setField("partialWithdrawalAvailable", event.target.checked)
                    }
                    type="checkbox"
                  />{" "}
                  Частичное снятие
                </label>
                <label>
                  <input
                    checked={values.capitalizationAvailable}
                    onChange={(event) => setField("capitalizationAvailable", event.target.checked)}
                    type="checkbox"
                  />{" "}
                  Капитализация
                </label>
                <label>
                  <input
                    checked={values.autoRenewalAvailable}
                    onChange={(event) => setField("autoRenewalAvailable", event.target.checked)}
                    type="checkbox"
                  />{" "}
                  Автопродление
                </label>
                <label>
                  <input
                    checked={values.allRegions}
                    onChange={(event) => setField("allRegions", event.target.checked)}
                    type="checkbox"
                  />{" "}
                  Все регионы РФ
                </label>
                <label>
                  <input
                    checked={values.residentOnly}
                    onChange={(event) => setField("residentOnly", event.target.checked)}
                    type="checkbox"
                  />{" "}
                  Только резиденты РФ
                </label>
                <label>
                  <input
                    checked={values.pensionAvailable}
                    onChange={(event) => setField("pensionAvailable", event.target.checked)}
                    type="checkbox"
                  />{" "}
                  Для пенсионеров
                </label>
                <label>
                  <input
                    checked={values.salaryAvailable}
                    onChange={(event) => setField("salaryAvailable", event.target.checked)}
                    type="checkbox"
                  />{" "}
                  Зарплатный
                </label>
                <label>
                  <input
                    checked={values.premiumAvailable}
                    onChange={(event) => setField("premiumAvailable", event.target.checked)}
                    type="checkbox"
                  />{" "}
                  Премиум
                </label>
                <label>
                  <input
                    checked={values.showEffectiveRate}
                    onChange={(event) => setField("showEffectiveRate", event.target.checked)}
                    type="checkbox"
                  />{" "}
                  Показывать эфф. ставку на сайте
                </label>
              </div>
            </section>

            <section className="catalog-form-section" id="deposit-conditions">
              <div className="catalog-form-section__heading">
                <span>04</span>
                <div>
                  <h3>Условия</h3>
                  <p>
                    Тексты для вкладок «Условия» и «Нюансы» на сайте. Не дублируйте одинаковое
                    пояснение в нескольких полях.
                  </p>
                </div>
              </div>
              <label className="catalog-form-textarea">
                Краткое резюме условий для карточки
                <textarea
                  onChange={(event) => setField("specialConditions", event.target.value)}
                  placeholder="Например: максимальная ставка — для новых денег"
                  rows={4}
                  value={values.specialConditions}
                />
              </label>
              <details className="catalog-editor-details">
                <summary>Подробности операций и требования к клиенту — необязательно</summary>
                <div className="catalog-editorial-grid">
                  <label>
                    Как открыть
                    <textarea
                      onChange={(event) => setField("openingNote", event.target.value)}
                      placeholder="Приложение, интернет-банк или отделение"
                      rows={2}
                      value={values.openingNote}
                    />
                  </label>
                  <label>
                    Пополнение — подробности
                    <textarea
                      onChange={(event) => setField("replenishmentNote", event.target.value)}
                      placeholder="Срок, минимальная сумма и ограничения"
                      rows={2}
                      value={values.replenishmentNote}
                    />
                  </label>
                  <label>
                    Частичное снятие — подробности
                    <textarea
                      onChange={(event) => setField("partialWithdrawalNote", event.target.value)}
                      placeholder="Минимальный остаток и доступная сумма"
                      rows={2}
                      value={values.partialWithdrawalNote}
                    />
                  </label>
                  <label>
                    Выплата процентов — подробности
                    <textarea
                      onChange={(event) => setField("interestNote", event.target.value)}
                      placeholder="Куда и когда выплачиваются проценты"
                      rows={2}
                      value={values.interestNote}
                    />
                  </label>
                  <label>
                    Досрочное закрытие — подробности
                    <textarea
                      onChange={(event) => setField("earlyTerminationNote", event.target.value)}
                      placeholder="Как именно банк пересчитает доход"
                      rows={2}
                      value={values.earlyTerminationNote}
                    />
                  </label>
                  <label>
                    Автопродление — подробности
                    <textarea
                      onChange={(event) => setField("autoRenewalNote", event.target.value)}
                      placeholder="Количество продлений и применяемая ставка"
                      rows={2}
                      value={values.autoRenewalNote}
                    />
                  </label>
                  <label className="catalog-form-field--wide">
                    Требования к клиенту
                    <textarea
                      onChange={(event) => setField("eligibilityNote", event.target.value)}
                      placeholder="Возраст, резидентство, регион и другие ограничения"
                      rows={2}
                      value={values.eligibilityNote}
                    />
                  </label>
                </div>
              </details>
              <div className="catalog-editorial-list">
                <div className="catalog-editorial-list__heading">
                  <div>
                    <strong>Условия ставки</strong>
                    <small>
                      Каждое требование хранится отдельно и показывается клиенту полностью.
                    </small>
                  </div>
                  <button onClick={addCondition} type="button">
                    ＋ Добавить условие
                  </button>
                </div>
                {values.conditions.length === 0 ? (
                  <p className="catalog-editorial-empty">
                    Отдельные условия пока не добавлены. Проверьте, действительно ли максимальная
                    ставка доступна без дополнительных требований.
                  </p>
                ) : (
                  values.conditions.map((condition, index) => (
                    <div className="catalog-editorial-condition" key={condition.key}>
                      <div className="catalog-editorial-condition__heading">
                        <strong>Условие {index + 1}</strong>
                        <button onClick={() => removeCondition(index)} type="button">
                          Удалить
                        </button>
                      </div>
                      <label>
                        Название
                        <input
                          maxLength={180}
                          onChange={(event) => setCondition(index, "title", event.target.value)}
                          placeholder="Например, новые деньги"
                          value={condition.title}
                        />
                      </label>
                      <label>
                        Полное объяснение
                        <textarea
                          maxLength={3000}
                          onChange={(event) =>
                            setCondition(index, "description", event.target.value)
                          }
                          rows={3}
                          value={condition.description}
                        />
                      </label>
                      <div className="catalog-editorial-condition__checks">
                        <label>
                          <input
                            checked={condition.required}
                            onChange={(event) =>
                              setCondition(index, "required", event.target.checked)
                            }
                            type="checkbox"
                          />{" "}
                          Обязательно
                        </label>
                        <label>
                          <input
                            checked={condition.affectsRate}
                            onChange={(event) =>
                              setCondition(index, "affectsRate", event.target.checked)
                            }
                            type="checkbox"
                          />{" "}
                          Влияет на ставку
                        </label>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <label className="catalog-form-textarea">
                Нюансы и ограничения — по одному на строку
                <textarea
                  onChange={(event) => setField("nuances", event.target.value)}
                  placeholder={
                    "Максимальная ставка действует при…\nПополнение доступно только…\nПеред открытием проверьте…"
                  }
                  rows={7}
                  value={values.nuances}
                />
              </label>
            </section>

            <details className="catalog-form-section catalog-editor-details">
              <summary>Дополнительно: оформление карточки</summary>
              <div className="catalog-form-section__heading">
                <span>05</span>
                <div>
                  <h3>Карточка и фильтры</h3>
                  <p>
                    Подписи, иконки и цвета действуют только для этого вклада. Галочки доступности
                    выше автоматически участвуют в фильтрах каталога.
                  </p>
                </div>
              </div>
              <div className="catalog-form-fields catalog-card-style-fields">
                <label>
                  Категория
                  <input
                    maxLength={60}
                    onChange={(event) => setField("categoryLabel", event.target.value)}
                    placeholder="Вклад"
                    value={values.categoryLabel}
                  />
                </label>
                <label>
                  Текст без условий
                  <input
                    maxLength={120}
                    onChange={(event) => setField("conditionLabel", event.target.value)}
                    value={values.conditionLabel}
                  />
                </label>
                <label>
                  Иконка условий
                  <select
                    onChange={(event) =>
                      setField("conditionIcon", event.target.value as DepositCardIcon)
                    }
                    value={values.conditionIcon}
                  >
                    {iconOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Цвет рамки условий
                  <input
                    onChange={(event) => setField("conditionBorderColor", event.target.value)}
                    type="color"
                    value={values.conditionBorderColor}
                  />
                </label>
              </div>

              <div className="catalog-presentation-group">
                <header>
                  <strong>Основные карточки</strong>
                  <small>Можно менять подпись и цвет рамки у ставки, срока и дохода.</small>
                </header>
                <div className="catalog-presentation-list catalog-presentation-list--metrics">
                  {values.metricPresentation.map((metric, index) => (
                    <div className="catalog-presentation-row" key={metric.key}>
                      <span>
                        {metric.key === "rate"
                          ? "Ставка"
                          : metric.key === "term"
                            ? "Срок"
                            : "Доход"}
                      </span>
                      <input
                        aria-label={`Подпись: ${metric.key}`}
                        maxLength={80}
                        onChange={(event) =>
                          setMetricPresentation(index, { label: event.target.value })
                        }
                        value={metric.label}
                      />
                      <input
                        aria-label={`Цвет рамки: ${metric.key}`}
                        onChange={(event) =>
                          setMetricPresentation(index, { borderColor: event.target.value })
                        }
                        type="color"
                        value={metric.borderColor}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="catalog-presentation-group">
                <header>
                  <strong>Дополнительные параметры</strong>
                  <small>Добавляйте или убирайте плитки и настраивайте каждую отдельно.</small>
                </header>
                <div className="catalog-presentation-list">
                  {values.featurePresentation.map((feature, index) => (
                    <div className="catalog-presentation-row" key={feature.key}>
                      <label className="catalog-presentation-enabled">
                        <input
                          checked={feature.enabled}
                          onChange={(event) =>
                            setFeaturePresentation(index, { enabled: event.target.checked })
                          }
                          type="checkbox"
                        />
                        Показывать
                      </label>
                      <input
                        aria-label={`Подпись: ${feature.key}`}
                        maxLength={80}
                        onChange={(event) =>
                          setFeaturePresentation(index, { label: event.target.value })
                        }
                        value={feature.label}
                      />
                      <select
                        aria-label={`Иконка: ${feature.key}`}
                        onChange={(event) =>
                          setFeaturePresentation(index, {
                            icon: event.target.value as DepositCardIcon
                          })
                        }
                        value={feature.icon}
                      >
                        {iconOptions.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                      <input
                        aria-label={`Цвет рамки: ${feature.key}`}
                        onChange={(event) =>
                          setFeaturePresentation(index, { borderColor: event.target.value })
                        }
                        type="color"
                        value={feature.borderColor}
                      />
                    </div>
                  ))}
                </div>
              </div>
            </details>

            <details className="catalog-form-section catalog-editor-details">
              <summary>Дополнительно: SEO и служебные данные</summary>
              <div className="catalog-form-section__heading">
                <span>06</span>
                <div>
                  <h3>SEO и служебные данные</h3>
                  <p>Поисковые подписи и идентификатор продукта для внутреннего учёта.</p>
                </div>
              </div>
              <div className="catalog-form-fields">
                <label className="catalog-form-field--technical">
                  Адрес в каталоге
                  <input
                    onChange={(event) => {
                      setSlugTouched(true);
                      setField("slug", event.target.value.toLowerCase());
                    }}
                    pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                    required
                    value={values.slug}
                  />
                </label>
                <label className="catalog-form-field--wide">
                  Описание для подстановки, если краткое не заполнено
                  <textarea
                    maxLength={10000}
                    onChange={(event) => setField("description", event.target.value)}
                    rows={3}
                    value={values.description}
                  />
                </label>
                <label>
                  Внешний код
                  <input
                    maxLength={200}
                    onChange={(event) => setField("externalCode", event.target.value)}
                    placeholder="Например, bank-product-001"
                    value={values.externalCode}
                  />
                </label>
                <label>
                  SEO-заголовок
                  <input
                    maxLength={250}
                    onChange={(event) => setField("seoTitle", event.target.value)}
                    placeholder="Название вклада и банк"
                    value={values.seoTitle}
                  />
                </label>
                <label className="catalog-form-field--wide">
                  SEO-описание
                  <textarea
                    maxLength={500}
                    onChange={(event) => setField("seoDescription", event.target.value)}
                    placeholder="Краткое описание для поисковой выдачи"
                    rows={3}
                    value={values.seoDescription}
                  />
                </label>
              </div>
            </details>
          </div>

          <aside className="catalog-editor__aside">
            <section id="deposit-source">
              <h3>Источник</h3>
              <div className="catalog-source-fields">
                <label>
                  Дата фактической проверки
                  <input
                    max={dateInputValue(null)}
                    onChange={(event) => setField("sourceCheckedAt", event.target.value)}
                    type="date"
                    value={values.sourceCheckedAt}
                  />
                </label>
                <label>
                  Официальная страница
                  <input
                    onChange={(event) => setField("sourceUrl", event.target.value)}
                    placeholder="https://bank.ru/deposit"
                    type="url"
                    value={values.sourceUrl}
                  />
                </label>
              </div>
              <small>
                Источник и дата обязательны для публикации, но не для черновика. Заполняйте дату
                только после фактической проверки.
              </small>
            </section>
            <section>
              <h3>Готовность</h3>
              <ul className="catalog-readiness">
                {readiness.map((item) => (
                  <li className={item.ready ? "is-ready" : ""} key={item.label}>
                    <span>{item.ready ? "✓" : "!"}</span>
                    {item.label}
                  </li>
                ))}
              </ul>
            </section>
            <p className="catalog-editor-help">
              Черновик сохраняется без источника, но название, банк и строки ставок должны быть
              заполнены корректно.
            </p>
            <div className="catalog-editor__note">
              Изменение опубликованного вклада создаёт новую версию. Предыдущая версия остаётся в
              журнале. Название, описание и SEO относятся к общей карточке и меняются сразу, даже
              при сохранении черновика условий.
            </div>
          </aside>
        </div>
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

  async function editProduct(product: CrmDepositProduct) {
    setOpeningId(product.publicId);
    setError(null);
    try {
      const offer = offers.find((item) => item.product.publicId === product.publicId) ?? null;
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
    const offer = offers.find((item) => item.product.publicId === product.publicId);
    return offer?.currentPublishedVersionNumber !== null && offer !== undefined ? "active" : "draft";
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
        setNotice(`Импорт завершен! Обновлено и опубликовано вкладов: ${res.updatedCount}`);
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
        <aside className="catalog-editor-rail">
          <div className="catalog-editor-rail__tools">
            <label className="catalog-admin-search">
              <span aria-hidden="true">⌕</span>
              <input
                aria-label="Поиск вкладов"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Название или банк"
                type="search"
                value={query}
              />
            </label>
            {canWrite ? (
              <button
                aria-label="Новый вклад"
                className="primary-button catalog-editor-rail__add"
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
              >
                ＋
              </button>
            ) : null}
          </div>
          <p>Найдено {visibleProducts.length} вкладов</p>
          <div className="catalog-editor-rail__list">
            {visibleProducts.map((product) => {
              const bank = banks.find((item) => item.publicId === product.bank.publicId);
              const active = editor.product?.publicId === product.publicId;

              return (
                <button
                  aria-current={active ? "true" : undefined}
                  className="catalog-editor-rail__row"
                  disabled={openingId === product.publicId}
                  key={product.publicId}
                  onClick={() => void editProduct(product)}
                  type="button"
                >
                  <CatalogBankMark bank={bank} />
                  <span>
                    <small>{product.bank.name}</small>
                    <strong>{product.name}</strong>
                  </span>
                  <ProductStatus status={productStatus(product)} />
                </button>
              );
            })}
          </div>
        </aside>
        <div className="catalog-workspace__editor">
          <ProductEditor
            banks={banks}
            context={editor}
            csrfToken={csrfToken}
            currentUser={currentUser}
            key={editor.product?.publicId ?? editor.templateProduct?.publicId ?? "new-product"}
            onCancel={() => setEditor(null)}
            onDelete={deleteProduct}
            onSaved={async (message) => {
              setEditor(null);
              setNotice(message);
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
    <div className="crm-content catalog-admin-content">
      {/* ── Toolbar ─────────────────────────────────────────────────────── */}
      <div className="cat-toolbar">

        {/* Row 1: Title + Primary Action */}
        <div className="cat-toolbar__top">
          <div className="cat-toolbar__title-area">
            <h2 className="cat-toolbar__title">Карточки вкладов</h2>
            <div className="cat-toolbar__stats">
              <span className="cat-stat cat-stat--published">
                <span className="cat-stat__dot" />
                {summary.published} опубликовано
              </span>
              <span className="cat-stat cat-stat--draft">
                <span className="cat-stat__dot" />
                {summary.drafts} черновиков
              </span>
            </div>
          </div>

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
            >
              + Добавить вклад
            </button>
          ) : null}
        </div>

        {/* Divider */}
        <div className="cat-toolbar__divider" />

        {/* Row 2: Search + Filters + AI buttons */}
        <div className="cat-toolbar__bottom">
          <label className="catalog-admin-search cat-toolbar__search">
            <span aria-hidden="true">⌕</span>
            <input
              aria-label="Поиск вкладов"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Название или банк"
              type="search"
              value={query}
            />
          </label>

          <div className="cat-toolbar__filters">
            <label className="catalog-filter-select">
              <span className="sr-only">Банк</span>
              <select onChange={(e) => setBankFilter(e.target.value)} value={bankFilter}>
                <option value="all">Все банки</option>
                {banks.map((bank) => (
                  <option key={bank.publicId} value={bank.publicId}>
                    {bank.shortName ?? bank.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="catalog-filter-select">
              <span className="sr-only">Статус</span>
              <select
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                value={statusFilter}
              >
                <option value="all">Все статусы</option>
                <option value="active">Опубликован</option>
                <option value="draft">Черновик</option>
              </select>
            </label>

            <label className="catalog-filter-select">
              <span className="sr-only">Тип</span>
              <select
                onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
                value={typeFilter}
              >
                <option value="all">Все типы</option>
                <option value="deposit">Вклад</option>
                <option value="savings_account">Накопительный счёт</option>
              </select>
            </label>

            {activeFilters > 0 ? (
              <button
                className="catalog-filter-reset"
                onClick={() => {
                  setQuery("");
                  setBankFilter("all");
                  setStatusFilter("all");
                  setTypeFilter("all");
                }}
                type="button"
              >
                ✕ Сбросить
              </button>
            ) : null}
          </div>

          {canWrite ? (
            <div className="cat-toolbar__ai-actions">
              <button
                className="cat-ai-button cat-ai-button--export"
                onClick={handleExportRates}
                type="button"
                title="Скачать JSON со ставками для обработки нейросетью"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                  <polyline points="7 10 12 15 17 10"/>
                  <line x1="12" y1="15" x2="12" y2="3"/>
                </svg>
                Экспорт
              </button>
              <button
                className="cat-ai-button cat-ai-button--import"
                onClick={handleImportRates}
                type="button"
                title="Загрузить обновлённый JSON от нейросети"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                  <polyline points="17 8 12 3 7 8"/>
                  <line x1="12" y1="3" x2="12" y2="15"/>
                </svg>
                Импорт
              </button>
            </div>
          ) : null}
        </div>

      </div>

      {/* Notices */}
      {notice === null ? null : (
        <div className="page-message" role="status">
          {notice}
          <button aria-label="Закрыть" onClick={() => setNotice(null)} type="button">
            ×
          </button>
        </div>
      )}
      {error === null ? null : (
        <div className="page-message page-message--error" role="alert">
          {error}
          <button aria-label="Закрыть" onClick={() => setError(null)} type="button">
            ×
          </button>
        </div>
      )}

      {/* Cards grid */}
      <section aria-busy={loading} className="catalog-cards-grid">
        {loading && products.length === 0 ? (
          <div className="catalog-cards-empty">Загружаем продукты…</div>
        ) : visibleProducts.length === 0 ? (
          <div className="catalog-cards-empty">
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
              <article className={`deposit-card${isOpening ? " deposit-card--opening" : ""}`} key={product.publicId}>
                {/* Card header */}
                <div className="deposit-card__header">
                  <CatalogBankMark bank={bank} />
                  <div className="deposit-card__identity">
                    <small className="deposit-card__bank">{product.bank.name}</small>
                    <strong className="deposit-card__name">{product.name}</strong>
                    <span className="deposit-card__type">
                      {product.productType === "savings_account" ? "Накопительный счёт" : "Вклад"}
                    </span>
                  </div>
                  <ProductStatus status={status} />
                </div>

                {/* Description */}
                {product.summary ? (
                  <p className="deposit-card__summary">{product.summary}</p>
                ) : null}

                {/* Meta */}
                <div className="deposit-card__meta">
                  <span className="deposit-card__meta-item">
                    <span className="deposit-card__meta-label">Версия</span>
                    <strong>
                      {offer?.currentPublishedVersionNumber !== null && offer !== undefined
                        ? `№ ${offer.currentPublishedVersionNumber}`
                        : "—"}
                    </strong>
                  </span>
                  <span className="deposit-card__meta-item">
                    <span className="deposit-card__meta-label">Обновлён</span>
                    <strong>{formatDate(product.updatedAt)}</strong>
                  </span>
                </div>

                {/* Actions */}
                <div className="deposit-card__actions">
                  <button
                    className="secondary-button"
                    disabled={isOpening}
                    onClick={() => void createFromTemplate(product.publicId)}
                    type="button"
                  >
                    Взять за основу
                  </button>
                  <button
                    className="primary-button"
                    disabled={isOpening}
                    onClick={() => void editProduct(product)}
                    type="button"
                  >
                    {isOpening ? "Открываем…" : "Изменить"}
                  </button>
                </div>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}

