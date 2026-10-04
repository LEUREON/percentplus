import Link from "next/link";
import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { bankReviewSortOptions, type BankReviewSort } from "@bank-scanner/contracts/reviews";

import { BankMark, BankRating } from "../../components/bank-mark";
import { BankReviewPanel } from "../../components/bank-review-panel";
import { BankReviewList } from "../../components/bank-review-list";
import { BankReviewSortSelect } from "../../components/bank-review-sort";
import { Breadcrumbs } from "../../components/breadcrumbs";
import { ConfiguredAdSlot } from "../../components/configured-ad-slot";
import { depositCardKey } from "../../../lib/deposit-variants";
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
  const { p, sort } = await searchParams;
  const currentPage =
    typeof p === "string" && /^[1-9]\d*$/.test(p) && Number(p) <= 100000 ? Number(p) : 1;
  const reviewSort: BankReviewSort =
    typeof sort === "string" && (bankReviewSortOptions as readonly string[]).includes(sort)
      ? (sort as BankReviewSort)
      : "newest";
  const pageSize = 10;

  const [bank, reviews, deposits, siteSettings] = await Promise.all([
    getBank(slug),
    getBankReviews(slug, reviewSort, currentPage),
    getDeposits({
      amount: "",
      autoRenewal: false,
      bankSlugs: [slug],
      capitalization: false,
      currency: "",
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
      termDays: "",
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
  const totalPages = Math.max(1, Math.ceil(reviewData.summary.totalCount / pageSize));
  const pageHref = (page: number) =>
    `/banks/${encodeURIComponent(slug)}?sort=${reviewSort}&p=${page}#reviews`;
  if (reviews !== null && currentPage > totalPages) redirect(pageHref(totalPages));
  const paginationPages = [
    ...new Set([1, totalPages, currentPage - 1, currentPage, currentPage + 1])
  ]
    .filter((page) => page >= 1 && page <= totalPages)
    .sort((a, b) => a - b);
  const siteUrl = siteSettings.seo.siteUrl.replace(/\/$/, "");
  const bankUrl = `${siteUrl}/banks/${encodeURIComponent(bank.slug)}`;
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", item: `${siteUrl}/`, name: "Главная", position: 1 },
          { "@type": "ListItem", item: `${siteUrl}/banks`, name: "Банки", position: 2 },
          { "@type": "ListItem", item: bankUrl, name: bank.name, position: 3 }
        ]
      },
      {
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
      }
    ]
  };
  const criterionAverages = reviewCriteria.map((criterion) => {
    const values = reviewData.items
      .map((review) => Number(review[criterion.key]))
      .filter((value) => Number.isFinite(value));
    const average =
      reviews?.summary.criteria?.[criterion.key] ??
      (values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length);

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
      <Breadcrumbs
        items={[
          { href: "/", label: "Главная" },
          { href: "/banks", label: "Банки" },
          { label: bank.name }
        ]}
        siteUrl={siteSettings.seo.siteUrl}
      />
      <main className="deposits-page bank-profile-page">
        <section className="deposit-category-hero bank-profile-page__hero">
          <div className="catalog-container">
            <div className="deposit-category-hero__panel bank-profile-page__hero-panel">
              <Link className="back-link" href="/banks">
                <SystemIcon name="arrowLeft" size="xs" />
                Все банки
              </Link>
              <div className="bank-profile-hero__identity">
                <BankMark
                  className="bank-profile-hero__logo"
                  logoUrl={bank.logoUrl}
                  name={bank.name}
                />
                <div className="bank-profile-hero__content">
                  <div className="bank-profile-hero__title-row">
                    <h1>{bank.name}</h1>
                    {bank.rating !== null || reviewData.summary.averageRating !== null ? (
                      <a
                        className="bank-profile-hero__rating"
                        href="#reviews"
                        style={{ textDecoration: "none" }}
                      >
                        <BankRating rating={bank.rating ?? reviewData.summary.averageRating} />
                      </a>
                    ) : null}
                  </div>
                  <div className="bank-profile-hero__meta">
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
                    amount={Number(item.offer.minAmount)}
                    featured={false}
                    item={item}
                    key={depositCardKey(item)}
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
                    ? `Всего отзывов: ${reviewData.summary.totalCount}`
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

                <BankReviewSortSelect sort={reviewSort} />
                {reviewData.items.length === 0 ? (
                  <div className="bank-reviews-empty">
                    <strong>Опубликованных отзывов пока нет</strong>
                    <p>Станьте первым, кто поделится своим опытом обслуживания в банке.</p>
                  </div>
                ) : (
                  <>
                    <BankReviewList
                      key={`${bank.slug}-${reviewSort}-${currentPage}`}
                      bankSlug={bank.slug}
                      sort={reviewSort}
                      page={currentPage}
                      initialItems={reviewData.items}
                    />

                    {totalPages > 1 && (
                      <nav className="bank-reviews-pagination" aria-label="Страницы отзывов">
                        {paginationPages.map((page, index) => (
                          <span key={page}>
                            {index > 0 && page - paginationPages[index - 1]! > 1 ? (
                              <span aria-hidden="true"> … </span>
                            ) : null}
                            <Link
                              href={pageHref(page)}
                              aria-current={currentPage === page ? "page" : undefined}
                              aria-label={`Страница ${page}`}
                              className={`pagination-link ${currentPage === page ? "pagination-link--active" : ""}`}
                            >
                              {page}
                            </Link>
                          </span>
                        ))}
                      </nav>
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
