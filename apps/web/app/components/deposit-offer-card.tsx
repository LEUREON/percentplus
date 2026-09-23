import Link from "next/link";
import type { CSSProperties } from "react";
import type { PublicDepositOfferListItem } from "@bank-scanner/contracts/catalog";

import { calculateNominalIncome } from "../../lib/deposit-income";
import { calculateEffectiveDepositRate } from "@bank-scanner/contracts/deposit-rate";
import { formatCurrency } from "../../lib/currency";
import { isPremiumDepositOffer } from "../../lib/premium-deposit";
import { BankMark, BankRating } from "./bank-mark";
import type { CatalogFavoriteItem } from "./catalog-favorites";
import { DepositOfferModals } from "./deposit-offer-modals";
import { FavoriteButton } from "./favorite-button";
import { SystemIcon, type SystemIconName } from "./system-icon";

const RATE_FORMATTER = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
const DEFAULT_CONDITION_BORDER = "#f1dfbd";
const DEFAULT_FEATURE_BORDER = "#dfe8df";
const DEFAULT_RATE_BORDER = "#cce7d0";

function formatDays(days: number): string {
  if (days >= 28) return `${Math.max(1, Math.round(days / 30.4))} мес.`;
  return `${days} дн.`;
}

function paymentFrequency(value: string): string {
  return (
    {
      annually: "Ежегодно",
      at_maturity: "В конце срока",
      monthly: "Ежемесячно",
      quarterly: "Ежеквартально",
      upfront: "В начале срока"
    }[value] ?? value
  );
}

function openingAvailability(primary: string, channels: string[]) {
  const normalizedPrimary = primary.toLowerCase();
  const normalized = new Set(channels.map((channel) => channel.toLowerCase()));

  return {
    hasBranch:
      normalizedPrimary === "any" || normalizedPrimary === "branch" || normalized.has("branch"),
    hasOnline:
      normalizedPrimary === "any" ||
      normalizedPrimary === "online" ||
      normalizedPrimary === "mobile" ||
      normalized.has("online") ||
      normalized.has("mobile")
  };
}

function customBorder(borderColor: string, defaultColor: string): CSSProperties | undefined {
  return borderColor.toLowerCase() === defaultColor
    ? undefined
    : ({
        "--card-custom-border": borderColor
      } as CSSProperties);
}

function DepositMinimumFeature({
  borderColor,
  branch,
  icon,
  label,
  online
}: {
  borderColor: string;
  branch: string;
  icon: SystemIconName;
  label: string;
  online: string;
}) {
  return (
    <div
      className="deposit-feature deposit-minimum-feature"
      style={customBorder(borderColor, DEFAULT_FEATURE_BORDER)}
    >
      <span>
        <SystemIcon name={icon} />
      </span>
      <div>
        <small>{label}</small>
        <div className="deposit-minimum-values">
          <span>
            <span>Онлайн</span>
            <strong>{online}</strong>
          </span>
          <span>
            <span>Отделение</span>
            <strong>{branch}</strong>
          </span>
        </div>
      </div>
    </div>
  );
}

function DepositMetric({
  accent = false,
  caption,
  label,
  borderColor,
  defaultBorderColor,
  kind,
  value
}: {
  accent?: boolean;
  borderColor: string;
  caption: string;
  defaultBorderColor: string;
  label: string;
  kind: string;
  value: string;
}) {
  return (
    <div
      className={`deposit-metric${accent ? " is-accent" : ""}`}
      data-metric={kind}
      style={customBorder(borderColor, defaultBorderColor)}
    >
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{caption}</small>
    </div>
  );
}

function DepositFeature({
  icon,
  label,
  borderColor,
  value,
  warning = false
}: {
  borderColor: string;
  icon: SystemIconName;
  label: string;
  value: string;
  warning?: boolean;
}) {
  return (
    <div
      className={`deposit-feature${value === "Нет" ? " is-unavailable" : ""}${warning ? " is-warning" : ""}`}
      style={customBorder(borderColor, DEFAULT_FEATURE_BORDER)}
    >
      <span>
        <SystemIcon name={warning ? "warning" : icon} />
      </span>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
      </div>
    </div>
  );
}

export function DepositOfferCard({
  amount,
  featured,
  item,
  savedHref
}: {
  amount: number;
  featured: boolean;
  item: PublicDepositOfferListItem;
  savedHref?: string | undefined;
}) {
  const rate = Number(item.offer.matchedRate);
  const selectedTerm = item.offer.matchedTermDays;
  const premium = item.offer.premium;
  const requestedAmount = amount || 500_000;
  const minimumAmount = Number(item.offer.minAmount);
  const calculationAmount =
    premium && Number.isFinite(minimumAmount) && requestedAmount < minimumAmount
      ? minimumAmount
      : requestedAmount;
  const income = calculateNominalIncome({
    amount: calculationAmount,
    nominalRate: rate,
    termDays: selectedTerm,
    interestPaymentFrequency: item.offer.interestPaymentFrequency,
    capitalizationInterval: item.offer.capitalizationInterval,
    terms: item.offer.terms,
    includeCapitalization: item.offer.capitalizationAvailable && item.offer.includeCapitalizationInRate
  });
  const canEstimateIncome = calculateEffectiveDepositRate({
    nominalRate: rate, termDays: selectedTerm, terms: item.offer.terms,
    capitalizationAvailable: item.offer.capitalizationAvailable && item.offer.includeCapitalizationInRate,
    interestPaymentFrequency: item.offer.interestPaymentFrequency,
    capitalizationInterval: item.offer.capitalizationInterval
  }) !== null;
  const hasConditions = item.offer.conditions.length > 0 || item.offer.specialConditions !== null;
  const availableTerm =
    item.offer.minTermDays === item.offer.maxTermDays
      ? formatDays(item.offer.minTermDays)
      : item.offer.minTermDays >= 28 && item.offer.maxTermDays >= 28
        ? `${Math.max(1, Math.round(item.offer.minTermDays / 30.4))}–${Math.max(1, Math.round(item.offer.maxTermDays / 30.4))} мес.`
        : `${formatDays(item.offer.minTermDays)}–${formatDays(item.offer.maxTermDays)}`;
  const conditionLines =
    item.offer.conditions.length > 0
      ? item.offer.conditions.map(({ title }) => title).slice(0, 2)
      : item.offer.specialConditions === null
        ? []
        : [item.offer.specialConditions];
  const { hasBranch, hasOnline } = openingAvailability(
    item.offer.openingChannel,
    item.offer.openingChannels
  );
  const onlineMinimum = hasOnline
    ? formatCurrency(Number(item.offer.minAmount), item.offer.currencyCode)
    : "Недоступно";
  const branchMinimum = hasBranch
    ? formatCurrency(
        Number(item.offer.branchMinAmount ?? item.offer.minAmount),
        item.offer.currencyCode
      )
    : "Недоступно";
  const favoriteItem: CatalogFavoriteItem = {
    bankName: item.bank.name,
    href: savedHref ?? `/deposits/${item.publicId}`,
    kind: "deposit",
    name: item.product.name,
    publicId: item.publicId.length > 36 ? item.publicId.slice(0, 36) : item.publicId
  };
  const metricValues = {
    income: {
      caption:
        calculationAmount === requestedAmount
          ? `за ${formatDays(selectedTerm)}`
          : `при сумме ${formatCurrency(calculationAmount, item.offer.currencyCode)}`,
      value: canEstimateIncome ? formatCurrency(income, item.offer.currencyCode) : "По условиям банка"
    },
    rate: { caption: "годовых", value: `${RATE_FORMATTER.format(rate)}%` },
    term: { caption: item.product.productType === "savings_account" ? "накопительный счёт" : availableTerm, value: item.product.productType === "savings_account" ? "Бессрочно" : formatDays(selectedTerm) }
  };
  const featureValues: Record<string, { value: string; warning: boolean }> = {
    auto_renewal: {
      value: !item.offer.autoRenewalAvailable ? "Нет" : (item.offer.autoRenewalConditionText || "Доступно"),
      warning: item.offer.autoRenewalHasAddl
    },
    capitalization: {
      value: !item.offer.capitalizationAvailable ? "Нет" : (item.offer.capitalizationConditionText || "Доступно"),
      warning: item.offer.capitalizationHasAddl
    },
    interest_payment: {
      value: paymentFrequency(item.offer.interestPaymentFrequency),
      warning: false
    },
    partial_withdrawal: {
      value: !item.offer.partialWithdrawalAvailable ? "Нет" : (item.offer.partialWithdrawalConditionText || "Доступно"),
      warning: item.offer.partialWithdrawalHasAddl
    },
    replenishment: {
      value: !item.offer.replenishmentAvailable ? "Нет" : (item.offer.replenishmentConditionText || "Доступно"),
      warning: item.offer.replenishmentHasAddl
    }
  };

  return (
    <article
      className="deposit-offer-card"
      data-featured={featured ? "true" : "false"}
      data-premium={premium ? "true" : undefined}
    >
      <div className="deposit-offer-identity">
        <div className="deposit-bank-block">
          <div className="deposit-bank-symbol">
            <Link aria-label={`О банке ${item.bank.name}`} href={`/banks/${item.bank.slug}`}>
              <BankMark
                className="deposit-bank-mark"
                logoUrl={item.bank.logoUrl}
                name={item.bank.name}
              />
            </Link>
            {item.bank.rating !== null ? (
              <Link
                aria-label={`Рейтинг банка ${item.bank.name}: ${item.bank.rating.replace(".", ",")} из 5. Читать отзывы`}
                className="deposit-bank-rating"
                href={`/banks/${item.bank.slug}#reviews`}
                title="Рейтинг банка — перейти к отзывам"
              >
                <BankRating rating={item.bank.rating} />
              </Link>
            ) : null}
          </div>
          <Link className="deposit-bank-name" href={`/banks/${item.bank.slug}`}>
            {item.bank.name}
          </Link>
        </div>
        <div className="deposit-product-copy">
          <h3>{item.product.name}</h3>
          <div className="deposit-product-tags">
            <span className="deposit-category">
              {item.offer.presentation.categoryLabel ||
                (item.product.productType === "savings_account" ? "Счёт" : "Вклад")}
            </span>
            {premium ? (
              <span className="deposit-premium-badge">
                <SystemIcon name="star" size="xs" /> Premium
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div
        className="deposit-metrics"
        aria-label="Основные параметры вклада"
        data-wide-values={metricValues.income.value.length > 10 ? "true" : undefined}
      >
        {item.offer.presentation.metrics.map((metric) => (
          <DepositMetric
            accent={metric.key === "rate"}
            borderColor={metric.borderColor}
            caption={metricValues[metric.key].caption}
            defaultBorderColor={
              metric.key === "rate" ? DEFAULT_RATE_BORDER : DEFAULT_FEATURE_BORDER
            }
            key={metric.key}
            kind={metric.key}
            label={metric.label}
            value={metricValues[metric.key].value}
          />
        ))}
      </div>

      <div
        className={`deposit-condition is-${hasConditions ? "warning" : "success"}`}
        style={customBorder(item.offer.presentation.conditionBorderColor, DEFAULT_CONDITION_BORDER)}
      >
        <span>
          <SystemIcon name={hasConditions ? item.offer.presentation.conditionIcon : "check"} />
        </span>
        <div>
          <strong>{hasConditions ? "Есть условия" : item.offer.presentation.conditionLabel}</strong>
          {conditionLines.map((line) => (
            <small key={line}>{line}</small>
          ))}
        </div>
      </div>

            <div className="deposit-feature-grid">
        <DepositFeature
          borderColor={DEFAULT_FEATURE_BORDER}
          icon="calendar"
          label="Выплата процентов"
          value={featureValues.interest_payment?.value ?? "—"}
          warning={featureValues.interest_payment?.warning ?? false}
        />
        <DepositFeature
          borderColor={DEFAULT_FEATURE_BORDER}
          icon="plus"
          label="Пополнение"
          value={featureValues.replenishment?.value ?? "—"}
          warning={featureValues.replenishment?.warning ?? false}
        />
        <DepositFeature
          borderColor={DEFAULT_FEATURE_BORDER}
          icon="minus"
          label="Снятие"
          value={featureValues.partial_withdrawal?.value ?? "—"}
          warning={featureValues.partial_withdrawal?.warning ?? false}
        />
        <DepositMinimumFeature
          borderColor={DEFAULT_FEATURE_BORDER}
          icon="wallet"
          label="Мин. сумма"
          branch={branchMinimum}
          online={onlineMinimum}
        />
      </div>

      <div className="deposit-card-actions">
        <DepositOfferModals amount={calculationAmount} item={item} savedHref={savedHref} />
        <FavoriteButton appearance="deposit" item={favoriteItem} />
      </div>
    </article>
  );
}
