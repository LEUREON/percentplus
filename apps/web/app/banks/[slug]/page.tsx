import Link from "next/link";
import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BankMark, BankRating } from "../../components/bank-mark";
import { BankReviewPanel } from "../../components/bank-review-panel";
import { ConfiguredAdSlot } from "../../components/configured-ad-slot";
import { DepositOfferCard } from "../../components/deposit-offer-card";
import { SiteFooter } from "../../components/site-footer";
import { SiteHeader } from "../../components/site-header";
import { SystemIcon } from "../../components/system-icon";
import { getBank, getBankReviews, getDeposits } from "../../../lib/catalog";
import { getPublicSiteSettings } from "../../../lib/site-settings";

export const dynamic = "force-dynamic";

interface BankPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

const reviewCriteria = [
  { key: "productRating", label: "Продукты и ставки" },
  { key: "openingRating", label: "Оформление" },
  { key: "serviceRating", label: "Поддержка" },
  { key: "digitalRating", label: "Приложение" },
  { key: "transparencyRating", label: "Прозрачность" }
] as const;

export async function generateMetadata({ params }: BankPageProps): Promise<Metadata> {
  const { slug } = await params;
  const bank = await getBank(slug);
  return bank === null
    ? {}
    : {
        description: bank.description ?? `Вклады, продукты и отзывы клиентов о банке ${bank.name}.`,
        alternates: { canonical: `/banks/${bank.slug}` },
        title: `${bank.shortName ?? bank.name}: вклады, продукты и отзывы`
      };
}

function reviewDate(value: string): string {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(new Date(value));
}

function formatRating(value: number) {
  return new Intl.NumberFormat("ru-RU", {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2
  }).format(value);
}

function RatingStars({ rating }: { rating: number }) {
  const fill = `${Math.max(0, Math.min(5, rating)) * 20}%`;
  return (
    <span
      aria-label={`Оценка ${formatRating(rating)} из 5`}
      className="review-stars review-stars--fractional"
      style={{ "--rating-fill": fill } as CSSProperties}
    >
      ★★★★★
    </span>
  );
}

function websiteLabel(value: string): string {
  try {
    return new URL(value).hostname.replace(/^www\./, "");
  } catch {
    return value;
  }
}

export default async function BankPage({ params, searchParams }: BankPageProps) {
  const { slug } = await params;
  const { p } = await searchParams;
  const currentPage = typeof p === "string" ? Math.max(1, parseInt(p, 10) || 1) : 1;
  const pageSize = 10;

  const [bank, reviews, deposits, siteSettings] = await Promise.all([
    getBank(slug),
    getBankReviews(slug),
    getDeposits({
      amount: "500000",
      autoRenewal: false,
      bankSlugs: [slug],
      capitalization: false,
      currency: "RUB",
      earlyTerminationRule: "",
      interestPaymentFrequency: "",
      nonResident: false,
      openingChannel: "",
      partialWithdrawal: false,
      productType: "",
      rateFrom: "",
      rateTo: "",
      replenishment: false,
      sort: "rate_desc",
      termDays: "365",
      termFromDays: "",
      termToDays: ""
    }),
    getPublicSiteSettings()
  ]);

  if (bank === null) notFound();

  const reviewData = reviews ?? {
    items: [],
    summary: {
      averageRating: null,
      distribution: { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 },
      totalCount: 0
    }
  };

  const bankDeposits = deposits?.items ?? [];
  const bankUrl = `${siteSettings.seo.siteUrl.replace(/\/$/, "")}/banks/${encodeURIComponent(bank.slug)}`;
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "BankOrCreditUnion",
    description: bank.description ?? undefined,
    image: bank.logoUrl ?? undefined,
    name: bank.name,
    sameAs: bank.websiteUrl ?? undefined,
    url: bankUrl,
    ...(reviewData.summary.totalCount > 0 && reviewData.summary.averageRating !== null
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Number(reviewData.summary.averageRating).toFixed(1),
            reviewCount: reviewData.summary.totalCount
          }
        }
      : {})
  };
  const criterionAverages = reviewCriteria.map((criterion) => {
    const values = reviewData.items
      .map((review) => Number(review[criterion.key]))
      .filter((value) => Number.isFinite(value));
    const average =
      values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;

    return { ...criterion, average };
  });

  return (
    <>
      <script
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c")
        }}
        type="application/ld+json"
      />
      <SiteHeader />
      <main className="deposits-page bank-profile-page">
        <section className="deposit-category-hero bank-profile-page__hero">
          <div className="catalog-container">
            <div className="deposit-category-hero__panel bank-profile-page__hero-panel">
              <Link className="back-link" href="/banks">
                <SystemIcon name="arrowLeft" size="xs" />
                Все банки
              </Link>
              <div className="bank-profile-hero__identity">
                <BankMark className="bank-profile-hero__logo" logoUrl={bank.logoUrl} name={bank.name} />
                <div className="bank-profile-hero__content">
                  <div className="bank-profile-hero__title-row">
                    <h1>{bank.name}</h1>
                    {bank.rating !== null || reviewData.summary.averageRating !== null ? (
                      <a className="bank-profile-hero__rating" href="#reviews" style={{ textDecoration: 'none' }}>
                        <BankRating rating={bank.rating ?? reviewData.summary.averageRating} />
                      </a>
                    ) : null}
                  </div>
                  <div className="bank-profile-hero__meta">
                    {bank.licenseNumber ? (
                      <span className="bank-profile-hero__license">
                        Лицензия ЦБ РФ № {bank.licenseNumber}
                      </span>
                    ) : null}
                    {bank.websiteUrl ? (
                      <a
                        className="bank-profile-hero__website"
                        href={bank.websiteUrl}
                        rel="noreferrer"
                        target="_blank"
                      >
                        {websiteLabel(bank.websiteUrl)}
                        <SystemIcon name="externalLink" size="xs" />
                      </a>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="catalog-container configured-ad-container">
          <ConfiguredAdSlot placementId="bank_profile" />
        </div>

        <div className="catalog-container bank-profile-page__body">
          <section className="bank-profile-section" id="deposits">
            <div className="bank-profile-section__heading">
              <div>
                <h2>Вклады и счета</h2>
                <small>
                  {bankDeposits.length > 0
                    ? `${bankDeposits.length} предложений банка ${bank.shortName ?? bank.name}`
                    : "Нет активных предложений онлайн"}
                </small>
              </div>
              {bank.hasActiveDeposits ? (
                <Link
                  className="bank-profile-section__all-link"
                  href={`/deposits?bank=${bank.slug}#catalog`}
                >
                  Все вклады банка
                  <SystemIcon name="chevronRight" size="xs" />
                </Link>
              ) : null}
            </div>

            {bankDeposits.length === 0 ? (
              <div className="bank-profile-deposits-empty">
                <strong>Нет доступных онлайн-вкладов</strong>
                <p>Банк принимает заявки в отделениях или обновляет тарифные сетки.</p>
                <Link className="button button--secondary" href="/deposits">
                  Подобрать вклады других банков
                </Link>
              </div>
            ) : (
              <div className="catalog-offers bank-profile-offers-list">
                {bankDeposits.map((item) => (
                  <DepositOfferCard
                    amount={500_000}
                    featured={false}
                    item={item}
                    key={item.publicId}
                  />
                ))}
              </div>
            )}
          </section>

          <section className="bank-profile-section bank-profile-reviews-section" id="reviews">
            <div className="bank-profile-section__heading">
              <div>
                <h2>Отзывы клиентов</h2>
                <small>
                  {reviewData.summary.totalCount > 0
                    ? `Всего ${reviewData.summary.totalCount} проверенных отзывов`
                    : "Пока нет отзывов"}
                </small>
              </div>
            </div>

            <div className="bank-profile-reviews-layout">
              <aside className="bank-profile-reviews-aside">
                <div className="bank-profile-rating-summary">
                  <div className="bank-profile-rating-summary__score">
                    <div>
                      <strong>
                        {reviewData.summary.averageRating === null
                          ? "—"
                          : formatRating(Number(reviewData.summary.averageRating))}
                      </strong>
                      <span>из 5</span>
                    </div>
                    <RatingStars rating={Number(reviewData.summary.averageRating ?? 0) || 5} />
                    <small>{reviewData.summary.totalCount} отзывов</small>
                  </div>
                  <dl className="bank-profile-rating-criteria">
                    {criterionAverages.map((criterion) => (
                      <div key={criterion.key}>
                        <dt>{criterion.label}</dt>
                        <dd>
                          <span>
                            <i
                              style={{
                                width: `${((criterion.average ?? 0) / 5) * 100}%`
                              }}
                            />
                          </span>
                          {criterion.average === null ? "—" : formatRating(criterion.average)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </aside>

              <div className="bank-profile-reviews-main">
                <div className="bank-profile-review-panel-container">
                  <BankReviewPanel bankName={bank.shortName ?? bank.name} bankSlug={bank.slug} />
                </div>

                {reviewData.items.length === 0 ? (
                  <div className="bank-reviews-empty">
                    <strong>Опубликованных отзывов пока нет</strong>
                    <p>Станьте первым, кто поделится своим опытом обслуживания в банке.</p>
                  </div>
                ) : (
                  <>
                    <div className="bank-review-list">
                      {reviewData.items
                        .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                        .map((review) => (
                          <article className="bank-review-card" key={review.publicId}>
                            <header className="bank-review-card__header">
                              <div className="bank-review-author">
                                <span aria-hidden="true">
                                  {review.author.displayName.slice(0, 1).toUpperCase()}
                                </span>
                                <div>
                                  <strong>{review.author.displayName}</strong>
                                  <small>{reviewDate(review.createdAt)}</small>
                                </div>
                              </div>
                              <RatingStars rating={review.rating} />
                            </header>
                            <h3>{review.title}</h3>
                            <dl className="review-criteria">
                              {reviewCriteria.map((criterion) => (
                                <div key={criterion.key}>
                                  <dt>{criterion.label}</dt>
                                  <dd>{Number(review[criterion.key as keyof typeof review])}/5</dd>
                                </div>
                              ))}
                            </dl>
                            {review.pros === null ? null : (
                              <p className="review-comment review-comment--pros">
                                <strong>Плюсы:</strong> {review.pros}
                              </p>
                            )}
                            {review.cons === null ? null : (
                              <p className="review-comment review-comment--cons">
                                <strong>Минусы:</strong> {review.cons}
                              </p>
                            )}
                            <p className="bank-review-card__body">{review.body}</p>
                          </article>
                        ))}
                    </div>

                    {Math.ceil(reviewData.items.length / pageSize) > 1 && (
                      <div className="bank-reviews-pagination">
                        {Array.from({ length: Math.ceil(reviewData.items.length / pageSize) }).map(
                          (_, i) => (
                            <Link
                              key={i}
                              href={`/banks/${slug}?p=${i + 1}#reviews`}
                              className={`pagination-link ${currentPage === i + 1 ? "pagination-link--active" : ""}`}
                            >
                              {i + 1}
                            </Link>
                          )
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
