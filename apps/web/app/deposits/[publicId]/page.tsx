import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { depositTermsSummary } from "@bank-scanner/contracts/deposit-rate";

import type { CatalogFavoriteItem } from "../../components/catalog-favorites";
import { BankMark, BankRating } from "../../components/bank-mark";
import { Breadcrumbs } from "../../components/breadcrumbs";
import { DepositInfoIcon, type DepositInfoIconName } from "../../components/deposit-info-icon";
import { DepositRateHistoryChart } from "../../components/deposit-rate-history-chart";
import { FavoriteButton } from "../../components/favorite-button";
import { SiteFooter } from "../../components/site-footer";
import { SiteHeader } from "../../components/site-header";
import { PublishedDepositInformation } from "../../components/published-deposit";
import { getDeposit } from "../../../lib/catalog";
import { formatCurrency } from "../../../lib/currency";
import { getPublicSiteSettings } from "../../../lib/site-settings";

export const dynamic = "force-dynamic";

interface DepositPageProps {
  params: Promise<{ publicId: string }>;
}

interface DepositFactProps {
  description: string;
  icon: DepositInfoIconName;
  label: string;
  positive?: boolean;
  value: string;
}

export async function generateMetadata({ params }: DepositPageProps): Promise<Metadata> {
  const { publicId } = await params;
  const deposit = await getDeposit(publicId);
  if (deposit === null) return {};

  return {
    alternates: { canonical: `/deposits/${deposit.publicId}` },
    description: deposit.product.seoDescription ?? deposit.product.description ?? undefined,
    title: deposit.product.seoTitle ?? `${deposit.product.name} — ${deposit.bank.name}`
  };
}

function rate(value: number | string): string {
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(Number(value));
}

function preciseRate(value: number | string): string {
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 3 }).format(Number(value));
}

function days(value: number): string {
  if (value >= 28 && value <= 1_100) return `${Math.max(1, Math.round(value / 30.4))} мес.`;
  return `${value} дней`;
}

function term(from: number, to: number): string {
  const fromLabel = days(from);
  const toLabel = days(to);
  return from === to || fromLabel === toLabel ? fromLabel : `${fromLabel} - ${toLabel}`;
}

function earlyTerminationLabel(value: string): string {
  return (
    {
      custom: "По особым условиям банка",
      demand_rate: "По ставке до востребования",
      preferential: "По льготной ставке"
    }[value] ?? value
  );
}

function openingLabel(value: string): string {
  return (
    {
      any: "Онлайн и в отделении",
      branch: "В отделении",
      mobile: "В приложении",
      online: "Онлайн"
    }[value] ?? value
  );
}

function payoutLabel(value: string): string {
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

function rateKindLabel(value: string): string {
  return (
    {
      base: "Базовая",
      conditional: "При выполнении условий",
      promotional: "Промо"
    }[value] ?? value
  );
}

function dateLabel(value: string): string {
  return new Date(value).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric"
  });
}

function DepositFact({ description, icon, label, positive = false, value }: DepositFactProps) {
  return (
    <div className={`deposit-product-fact${positive ? " is-positive" : ""}`}>
      <span className="deposit-product-fact__icon">
        <DepositInfoIcon name={icon} />
      </span>
      <dt>{label}</dt>
      <dd>{value}</dd>
      <small>{description}</small>
    </div>
  );
}

function SectionHeading({ children, description }: { children: ReactNode; description: string }) {
  return (
    <div className="deposit-product-section__heading">
      <h2>{children}</h2>
      <p>{description}</p>
    </div>
  );
}

function ArrowUpRightIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20">
      <path d="M6 14 14 6M8 6h6v6" />
    </svg>
  );
}

export default async function DepositPage({ params }: DepositPageProps) {
  const { publicId } = await params;
  const [deposit, siteSettings] = await Promise.all([
    getDeposit(publicId),
    getPublicSiteSettings()
  ]);
  if (deposit === null) notFound();

  const details = deposit.offer.details;
  if (deposit.offer.editorValues)
    return (
      <>
        <SiteHeader />
        <main className="deposit-product-page">
          <div className="deposit-product-shell">
            <Link className="deposit-product-back" href="/deposits#catalog">
              Все вклады и счета
            </Link>
            <PublishedDepositInformation item={deposit} />
          </div>
        </main>
        <SiteFooter />
      </>
    );
  const rateBands = [...deposit.offer.rateBands].sort(
    (left, right) =>
      left.termFromDays - right.termFromDays ||
      Number(left.amountFrom) - Number(right.amountFrom) ||
      (left.rateKind === "base" ? -1 : 1) - (right.rateKind === "base" ? -1 : 1) ||
      Number(right.nominalRate) - Number(left.nominalRate)
  );
  const closeRate = deposit.offer.earlyTerminationRate
    ? `${preciseRate(deposit.offer.earlyTerminationRate)}% годовых`
    : null;
  const branchMinAmount = details.opening.branchMinAmount;
  const productLabel = deposit.product.productType === "savings_account" ? "Счёт" : "Вклад";
  const favoriteItem: CatalogFavoriteItem = {
    bankName: deposit.bank.name,
    href: `/deposits/${deposit.publicId}`,
    kind: "deposit",
    name: deposit.product.name,
    publicId: deposit.publicId.length > 36 ? deposit.publicId.slice(0, 36) : deposit.publicId
  };
  const conditions = details.conditions;
  const summary =
    deposit.product.seoDescription ??
    deposit.product.description ??
    "Сравните тарифы по срокам и сумме и проверьте все условия перед оформлением.";
  const siteUrl = siteSettings.seo.siteUrl.replace(/\/$/, "");
  const depositUrl = `${siteUrl}/deposits/${encodeURIComponent(deposit.publicId)}`;
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", item: `${siteUrl}/`, name: "Главная", position: 1 },
          { "@type": "ListItem", item: `${siteUrl}/deposits`, name: "Вклады", position: 2 },
          { "@type": "ListItem", item: depositUrl, name: deposit.product.name, position: 3 }
        ]
      },
      {
        "@type": "FinancialProduct",
        annualPercentageRate: Number(deposit.offer.matchedRate),
        brand: {
          "@type": "Brand",
          name: deposit.bank.name
        },
        category: productLabel,
        description: summary,
        interestRate: Number(deposit.offer.matchedRate),
        name: deposit.product.name,
        provider: {
          "@type": "BankOrCreditUnion",
          name: deposit.bank.name,
          url: `${siteUrl}/banks/${encodeURIComponent(deposit.bank.slug)}`
        },
        url: depositUrl
      }
    ]
  };

  return (
    <>
      <script
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c")
        }}
        type="application/ld+json"
      />
      <SiteHeader />
      <Breadcrumbs
        items={[
          { href: "/", label: "Главная" },
          { href: "/deposits", label: "Вклады" },
          { label: deposit.product.name }
        ]}
        siteUrl={siteSettings.seo.siteUrl}
      />
      <main className="deposit-product-page">
        <div className="deposit-product-shell">
          <Link className="deposit-product-back" href="/deposits#catalog">
            <svg aria-hidden="true" viewBox="0 0 20 20">
              <path d="m12.5 5-5 5 5 5" />
            </svg>
            Все вклады
          </Link>

          <article className="deposit-product-hero">
            <div className="deposit-product-hero__top">
              <div className="deposit-product-identity">
                <Link
                  aria-label={`О банке ${deposit.bank.name}`}
                  className="deposit-product-identity__mark-link"
                  href={`/banks/${deposit.bank.slug}`}
                >
                  <BankMark
                    className="deposit-product-identity__mark"
                    logoUrl={deposit.bank.logoUrl}
                    name={deposit.bank.name}
                  />
                </Link>
                <div className="deposit-product-identity__copy">
                  <div className="deposit-product-identity__bank">
                    <Link href={`/banks/${deposit.bank.slug}`}>{deposit.bank.name}</Link>
                    <BankRating rating={deposit.bank.rating} />
                  </div>
                  <div className="deposit-product-identity__title">
                    <h1>{deposit.product.name}</h1>
                    <span>{productLabel}</span>
                  </div>
                  <p>{summary}</p>
                </div>
              </div>

              <div className="deposit-product-actions">
                <FavoriteButton item={favoriteItem} />
                <a href={deposit.offer.sourceUrl} rel="noreferrer" target="_blank">
                  Условия на сайте банка
                  <ArrowUpRightIcon />
                </a>
              </div>
            </div>

            <dl className="deposit-product-summary" aria-label="Ключевые параметры вклада">
              <div>
                <span className="deposit-product-summary__icon">
                  <DepositInfoIcon name="rate" />
                </span>
                <dt>Ставка</dt>
                <dd>до {rate(deposit.offer.matchedRate)}%</dd>
                <small>номинальная, годовых</small>
              </div>
              <div>
                <span className="deposit-product-summary__icon">
                  <DepositInfoIcon name="calendar" />
                </span>
                <dt>Срок</dt>
                <dd>
                  {deposit.product.productType === "savings_account"
                    ? "Бессрочно"
                    : term(deposit.offer.minTermDays, deposit.offer.maxTermDays)}
                </dd>
                <small>доступный диапазон</small>
              </div>
              <div>
                <span className="deposit-product-summary__icon">
                  <DepositInfoIcon name="wallet" />
                </span>
                <dt>Сумма</dt>
                <dd>от {formatCurrency(deposit.offer.minAmount, deposit.offer.currencyCode)}</dd>
                <small>
                  {deposit.offer.maxAmount === null
                    ? "без верхнего лимита"
                    : `до ${formatCurrency(deposit.offer.maxAmount, deposit.offer.currencyCode)}`}
                </small>
              </div>
              <div>
                <span className="deposit-product-summary__icon">
                  <DepositInfoIcon name="interest" />
                </span>
                <dt>Проценты</dt>
                <dd>{payoutLabel(deposit.offer.interestPaymentFrequency)}</dd>
                <small>
                  {deposit.offer.capitalizationAvailable ? "с капитализацией" : "без капитализации"}
                </small>
              </div>
            </dl>
          </article>

          <section className="deposit-product-section" aria-labelledby="deposit-management-title">
            <SectionHeading description="Открытие, минимальная сумма и доступные операции">
              <span id="deposit-management-title">Управление вкладом</span>
            </SectionHeading>
            <dl className="deposit-product-facts">
              <DepositFact
                description={
                  details.opening.note ??
                  (details.opening.channels.length > 0
                    ? details.opening.channels.join(", ")
                    : "Доступный способ оформления")
                }
                icon="bank"
                label="Открытие"
                value={openingLabel(deposit.offer.openingChannel)}
              />
              <DepositFact
                description="Минимальная сумма при дистанционном оформлении"
                icon="globe"
                label="Минимум онлайн"
                value={formatCurrency(deposit.offer.minAmount, deposit.offer.currencyCode)}
              />
              <DepositFact
                description="Минимальная сумма при оформлении в офисе"
                icon="wallet"
                label="Минимум в отделении"
                value={
                  branchMinAmount === null
                    ? "Не указан"
                    : formatCurrency(branchMinAmount, deposit.offer.currencyCode)
                }
              />
              <DepositFact
                description={
                  details.replenishmentNote ??
                  (deposit.offer.replenishmentAvailable
                    ? "Срок доступного пополнения зависит от тарифа"
                    : "Дополнительные взносы не предусмотрены")
                }
                icon="plus"
                label="Пополнение"
                positive={deposit.offer.replenishmentAvailable}
                value={deposit.offer.replenishmentAvailable ? "Доступно" : "Не предусмотрено"}
              />
              <DepositFact
                description={
                  details.partialWithdrawalNote ??
                  (deposit.offer.partialWithdrawalAvailable
                    ? "Учитывайте минимальный остаток по тарифу"
                    : "Расходные операции не предусмотрены")
                }
                icon="minus"
                label="Частичное снятие"
                positive={deposit.offer.partialWithdrawalAvailable}
                value={deposit.offer.partialWithdrawalAvailable ? "Доступно" : "Не предусмотрено"}
              />
              <DepositFact
                description={
                  details.autoRenewalNote ??
                  (deposit.offer.autoRenewalAvailable
                    ? "Продление проходит на условиях банка в эту дату"
                    : "Для продолжения потребуется открыть новый вклад")
                }
                icon="renewal"
                label="Автопродление"
                positive={deposit.offer.autoRenewalAvailable}
                value={deposit.offer.autoRenewalAvailable ? "Доступно" : "Не предусмотрено"}
              />
              <DepositFact
                description={
                  details.eligibilityNote ??
                  "Возрастные и иные ограничения проверьте в официальных условиях"
                }
                icon="user"
                label="Кому доступно"
                value={deposit.offer.residentOnly ? "Резидентам РФ" : "Физическим лицам"}
              />
              <DepositFact
                description={
                  deposit.offer.allRegions
                    ? "Предложение доступно во всех регионах присутствия банка"
                    : "Доступность зависит от региона оформления"
                }
                icon="globe"
                label="География"
                positive={deposit.offer.allRegions}
                value={deposit.offer.allRegions ? "Все регионы" : "Есть ограничения"}
              />
              <DepositFact
                description="Статус банка в системе страхования вкладов"
                icon="shield"
                label="Страхование"
                positive={deposit.bank.isDepositInsuranceMember === true}
                value={
                  deposit.bank.isDepositInsuranceMember === null
                    ? "Нет данных"
                    : deposit.bank.isDepositInsuranceMember
                      ? "Банк — участник ССВ"
                      : "Участие не подтверждено"
                }
              />
            </dl>
          </section>

          <section
            className="deposit-product-section deposit-product-section--conditions"
            id="conditions"
            aria-labelledby="deposit-conditions-title"
          >
            <SectionHeading description="Что требуется для получения максимального процента">
              <span id="deposit-conditions-title">Условия ставки</span>
            </SectionHeading>
            {conditions.length > 0 ? (
              <div className="deposit-product-conditions">
                {conditions.map((condition, index) => {
                  const actionUrl = condition.buttonUrl || condition.actionUrl;
                  const actionLabel = condition.buttonLabel || condition.actionLabel;
                  return (
                    <article key={`${condition.title}-${index}`}>
                      <span className="deposit-product-condition__icon">
                        <DepositInfoIcon name={condition.affectsRate ? "condition" : "check"} />
                      </span>
                      <div>
                        <div className="deposit-product-condition__heading">
                          <h3>{condition.title}</h3>
                          <small>
                            {condition.affectsRate
                              ? "Влияет на ставку"
                              : condition.required
                                ? "Обязательное условие"
                                : "Дополнительное условие"}
                          </small>
                        </div>
                        <p>{condition.description}</p>
                      </div>
                      {actionUrl && actionLabel ? (
                        <div className="deposit-condition-card-action">
                          <a
                            className="deposit-condition-card-link ui-button button-primary"
                            href={actionUrl}
                            rel="nofollow noopener noreferrer"
                            target="_blank"
                          >
                            <span>{actionLabel}</span>
                            <ArrowUpRightIcon />
                          </a>
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="deposit-product-clear-condition">
                <span>
                  <DepositInfoIcon name="check" />
                </span>
                <div>
                  <strong>Дополнительные требования не указаны</strong>
                  <p>
                    {deposit.offer.specialConditions ??
                      "Проверьте условия получения ставки в тарифе банка."}
                  </p>
                </div>
              </div>
            )}
          </section>

          {deposit.offer.terms && depositTermsSummary(deposit.offer.terms).length > 0 && (
            <section
              className="deposit-product-section"
              aria-label="Правила начисления и ограничения"
            >
              <SectionHeading description="Особые условия из тарифа банка">
                Правила начисления и ограничения
              </SectionHeading>
              <ul>
                {depositTermsSummary(deposit.offer.terms).map((text) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            </section>
          )}
          <section className="deposit-product-section" aria-labelledby="deposit-income-title">
            <SectionHeading description="Как меняется итоговый доход при выплате процентов и закрытии">
              <span id="deposit-income-title">Доход и досрочное закрытие</span>
            </SectionHeading>
            <div className="deposit-product-consequences">
              <article>
                <span className="deposit-product-consequence__icon">
                  <DepositInfoIcon name="interest" />
                </span>
                <div>
                  <small>Начисление процентов</small>
                  <h3>{payoutLabel(deposit.offer.interestPaymentFrequency)}</h3>
                  <strong>
                    {deposit.offer.capitalizationAvailable
                      ? "Капитализация предусмотрена"
                      : "Без капитализации"}
                  </strong>
                  <p>
                    {details.interestNote ??
                      (deposit.offer.capitalizationAvailable
                        ? "Начисленные проценты увеличивают сумму для следующего расчёта."
                        : "Проценты не прибавляются к телу вклада при расчёте следующего периода.")}
                  </p>
                </div>
              </article>
              <article className="is-caution">
                <span className="deposit-product-consequence__icon">
                  <DepositInfoIcon name="condition" />
                </span>
                <div>
                  <small>Досрочное закрытие</small>
                  <h3>{earlyTerminationLabel(deposit.offer.earlyTerminationRule)}</h3>
                  {closeRate ? <strong>{closeRate}</strong> : null}
                  <p>
                    {deposit.offer.earlyTerminationText ??
                      details.earlyTerminationNote ??
                      "При досрочном закрытии фактический доход может быть ниже расчётного."}
                  </p>
                </div>
              </article>
            </div>
          </section>

          <section
            className="deposit-product-section deposit-product-section--history"
            aria-labelledby="deposit-history-title"
          >
            <SectionHeading description="Изменения максимальной номинальной ставки по опубликованным версиям">
              <span id="deposit-history-title">Динамика ставки</span>
            </SectionHeading>
            <DepositRateHistoryChart
              currentRate={deposit.offer.matchedRate}
              history={deposit.offer.rateHistory}
            />
          </section>

          <section
            className="deposit-product-section deposit-product-section--rates"
            aria-labelledby="deposit-rates-title"
          >
            <SectionHeading description="Номинальная ставка — годовая. Расчётный доход указан за минимальный срок строки, без налога; для накопительного счёта — за 30 дней.">
              <span id="deposit-rates-title">Тарифы по срокам и сумме</span>
            </SectionHeading>
            {rateBands.length > 0 ? (
              <div className="deposit-product-table-wrap">
                <table className="deposit-product-table">
                  <thead>
                    <tr>
                      <th scope="col">Срок</th>
                      <th scope="col">Сумма</th>
                      <th scope="col">Условия</th>
                      <th scope="col">Ставка</th>
                      {deposit.offer.showEffectiveRate !== false && (
                        <th scope="col">Расчётный доход, %</th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {rateBands.map((band, index) => (
                      <tr
                        key={`${band.amountFrom}:${band.termFromDays}:${band.nominalRate}:${index}`}
                      >
                        <td>
                          {deposit.product.productType === "savings_account"
                            ? "Бессрочно"
                            : term(band.termFromDays, band.termToDays)}
                        </td>
                        <td>
                          от {formatCurrency(band.amountFrom, deposit.offer.currencyCode)}
                          {band.amountTo === null
                            ? ""
                            : ` до ${formatCurrency(band.amountTo, deposit.offer.currencyCode)}`}
                        </td>
                        <td>
                          {band.conditionGroup
                            ? band.conditionGroup.replace("|#|", " — ")
                            : rateKindLabel(band.rateKind)}
                        </td>
                        <td>
                          <strong>{rate(band.nominalRate)}%</strong>
                        </td>
                        {deposit.offer.showEffectiveRate !== false && (
                          <td>
                            {band.effectiveRate === null ? "—" : `${rate(band.effectiveRate)}%`}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="deposit-product-empty">Тарифная сетка пока не опубликована.</p>
            )}
          </section>

          <section
            className="deposit-product-section deposit-product-section--nuances"
            id="nuances"
            aria-labelledby="deposit-nuances-title"
          >
            <SectionHeading description="Важные детали, которые стоит проверить до оформления">
              <span id="deposit-nuances-title">Нюансы и ограничения</span>
            </SectionHeading>
            {details.nuances.length > 0 || deposit.offer.specialConditions ? (
              <ul className="deposit-product-nuances">
                {deposit.offer.specialConditions ? (
                  <li>
                    <span>
                      <DepositInfoIcon name="condition" />
                    </span>
                    <div>
                      <strong>Особые условия</strong>
                      <p>{deposit.offer.specialConditions}</p>
                    </div>
                  </li>
                ) : null}
                {details.nuances.map((nuance, index) => (
                  <li key={`${nuance}-${index}`}>
                    <span>
                      <DepositInfoIcon name="check" />
                    </span>
                    <div>
                      <strong>Обратите внимание</strong>
                      <p>{nuance}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="deposit-product-clear-condition">
                <span>
                  <DepositInfoIcon name="check" />
                </span>
                <div>
                  <strong>Дополнительные ограничения не указаны</strong>
                  <p>Основные параметры предложения собраны в разделах выше.</p>
                </div>
              </div>
            )}
          </section>

          <section className="deposit-product-source" aria-label="Источник и актуальность данных">
            <div className="deposit-product-source__icon">
              <DepositInfoIcon name="calendar" />
            </div>
            <div>
              <strong>Условия актуальны на {dateLabel(deposit.offer.checkedAt)}</strong>
              <p>
                Действуют с {dateLabel(deposit.offer.validFrom)} Банки могут изменить ставку и
                требования — перед оформлением сверьте условия в официальном источнике.
              </p>
            </div>
            <a href={deposit.offer.sourceUrl} rel="noreferrer" target="_blank">
              Официальный источник
              <ArrowUpRightIcon />
            </a>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
