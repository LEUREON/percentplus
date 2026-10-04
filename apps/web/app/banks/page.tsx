import Link from "next/link";
import type { Metadata } from "next";

import { BankMark, BankRating } from "../components/bank-mark";
import { Breadcrumbs } from "../components/breadcrumbs";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { SiteSelect } from "../components/site-select";
import { SystemIcon } from "../components/system-icon";
import { getBanks } from "../../lib/catalog";
import { matchesBankSearch } from "../../lib/bank-aliases";
import { getPublicSiteSettings, pageMetadata } from "../../lib/site-settings";

export const dynamic = "force-dynamic";
export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("banks");
}

interface BanksPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

type BankSort = "name_asc" | "products_desc" | "rating_desc" | "reviews_desc";

const bankSortOptions = [
  { label: "По рейтингу", value: "rating_desc" },
  { label: "Больше продуктов", value: "products_desc" },
  { label: "Больше отзывов", value: "reviews_desc" },
  { label: "По названию", value: "name_asc" }
] as const;

function searchValue(value: string | string[] | undefined): string {
  return typeof value === "string" ? value.trim().slice(0, 100) : "";
}

function bankSort(value: string | string[] | undefined): BankSort {
  return typeof value === "string" &&
    ["name_asc", "products_desc", "rating_desc", "reviews_desc"].includes(value)
    ? (value as BankSort)
    : "rating_desc";
}

function reviewLabel(count: number): string {
  const remainder100 = count % 100;
  const remainder10 = count % 10;
  if (remainder100 >= 11 && remainder100 <= 14) return `${count} отзывов`;
  if (remainder10 === 1) return `${count} отзыв`;
  if (remainder10 >= 2 && remainder10 <= 4) return `${count} отзыва`;
  return `${count} отзывов`;
}

function bankCountLabel(count: number): string {
  const remainder100 = count % 100;
  const remainder10 = count % 10;
  if (remainder100 >= 11 && remainder100 <= 14) return `${count} банков в каталоге`;
  if (remainder10 === 1) return `${count} банк в каталоге`;
  if (remainder10 >= 2 && remainder10 <= 4) return `${count} банка в каталоге`;
  return `${count} банков в каталоге`;
}

function productCountLabel(count: number): string {
  const remainder100 = count % 100;
  const remainder10 = count % 10;
  if (remainder100 >= 11 && remainder100 <= 14) return "продуктов";
  if (remainder10 === 1) return "продукт";
  if (remainder10 >= 2 && remainder10 <= 4) return "продукта";
  return "продуктов";
}

export default async function BanksPage({ searchParams }: BanksPageProps) {
  const params = await searchParams;
  const query = searchValue(params.query);
  const sort = bankSort(params.sort);
  const [rawBanks, siteSettings] = await Promise.all([
    getBanks(query),
    getPublicSiteSettings()
  ]);
  const filteredBanks =
    query.length > 0 ? rawBanks.filter((bank) => matchesBankSearch(bank, query)) : rawBanks;
  const banks = filteredBanks.toSorted((left, right) => {
    if (sort === "name_asc") {
      return (left.shortName ?? left.name).localeCompare(right.shortName ?? right.name, "ru-RU");
    }
    if (sort === "products_desc") return right.productCount - left.productCount;
    if (sort === "reviews_desc") return right.reviewCount - left.reviewCount;

    const ratingDifference =
      Number(right.reviewAverageRating ?? -1) - Number(left.reviewAverageRating ?? -1);
    return ratingDifference === 0 ? right.reviewCount - left.reviewCount : ratingDifference;
  });

  const siteUrl = siteSettings.seo.siteUrl.replace(/\/$/, "");
  const collectionSchema = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    description: "Каталог проверенных банков России, условия продуктов, рейтинги и отзывы клиентов",
    mainEntity: {
      "@type": "ItemList",
      name: "Каталог банков России",
      numberOfItems: banks.length
    },
    name: "Банки России",
    url: `${siteUrl}/banks`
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
      <Breadcrumbs
        items={[
          { href: "/", label: "Главная" },
          { label: "Банки" }
        ]}
        siteUrl={siteSettings.seo.siteUrl}
      />
      <main className="catalog-page deposits-page banks-directory banks-directory--catalog">
        <section className="deposit-category-hero banks-directory__hero">
          <div className="catalog-container">
            <div className="deposit-category-hero__panel banks-directory__hero-panel">
              <div className="deposit-category-hero__copy">
                <h1>
                  <span>Банки России</span>
                </h1>
                <p>Сравнивайте банки, изучайте продукты и отзывы пользователей в одном каталоге.</p>
              </div>
            </div>
            <form
              action="/banks"
              className="bank-finder"
              id="bank-catalog-form"
              method="get"
              role="search"
            >
              <div className="bank-finder__intro">
                <h2>Поиск банка</h2>
                <p>Введите название — покажем продукты, рейтинг и отзывы.</p>
              </div>
              <div className="bank-finder__controls">
                <label className="bank-finder__field" htmlFor="bank-query">
                  <span>Название банка</span>
                  <span className="bank-finder__input">
                    <SystemIcon name="search" size="sm" />
                    <input
                      defaultValue={query}
                      id="bank-query"
                      maxLength={100}
                      name="query"
                      placeholder="Например, Совкомбанк"
                      type="search"
                    />
                    {query.length > 0 ? (
                      <Link aria-label="Очистить поиск" href={`/banks?sort=${sort}`}>
                        <SystemIcon name="close" size="xs" />
                      </Link>
                    ) : null}
                  </span>
                </label>
                <div aria-live="polite" className="bank-finder__result">
                  <strong>{banks.length}</strong>
                  <span>{bankCountLabel(banks.length).replace(`${banks.length} `, "")}</span>
                </div>
                <button className="button button--primary bank-finder__submit" type="submit">
                  Показать банки
                </button>
              </div>
            </form>
          </div>
        </section>

        <section className="banks-directory__content">
          <div className="catalog-container">
            <div className="catalog-results-toolbar banks-directory__toolbar">
              <div className="catalog-results-toolbar__summary">
                <h2>
                  {query.length > 0 ? `Результаты по запросу «${query}»` : "Банки в каталоге"}
                </h2>
                {query.length > 0 ? (
                  <div aria-label="Активные фильтры" className="catalog-filter-chips">
                    <Link
                      aria-label={`Убрать фильтр «${query}»`}
                      className="catalog-filter-chip"
                      href={`/banks?sort=${sort}`}
                    >
                      {query}
                      <SystemIcon name="close" size="xs" />
                    </Link>
                    <Link className="catalog-filter-chips__clear" href="/banks">
                      Сбросить
                    </Link>
                  </div>
                ) : null}
              </div>
              <div className="catalog-results-toolbar__controls">
                <SiteSelect
                  align="end"
                  ariaLabel="Сортировка банков"
                  autoSubmit
                  className="catalog-results-toolbar__select banks-directory__sort"
                  defaultValue={sort}
                  form="bank-catalog-form"
                  name="sort"
                  options={bankSortOptions}
                />
              </div>
            </div>

            {banks.length === 0 ? (
              <div className="banks-directory__empty">
                <strong>Банк не найден</strong>
                <p>Проверьте название или вернитесь к полному списку банков.</p>
                <Link className="button" href="/banks">
                  Показать все банки
                </Link>
              </div>
            ) : (
              <div className="bank-directory-grid">
                {banks.map((bank) => (
                  <article className="bank-directory-card" key={bank.publicId}>
                    <Link
                      aria-label={`О банке ${bank.name}`}
                      className="bank-directory-card__cover-link"
                      href={`/banks/${bank.slug}`}
                    />
                    <div className="bank-directory-card__main">
                      <div className="bank-directory-card__identity">
                        <div className="deposit-bank-symbol bank-directory-card__symbol">
                          <BankMark
                            className="deposit-bank-mark bank-directory-card__mark"
                            logoUrl={bank.logoUrl}
                            name={bank.name}
                          />
                          <BankRating
                            className="deposit-bank-rating bank-directory-card__rating"
                            rating={bank.reviewAverageRating}
                          />
                        </div>
                        <div className="bank-directory-card__title-wrap">
                          <h3>{bank.shortName ?? bank.name}</h3>
                        </div>
                      </div>

                      <dl className="bank-directory-card__metrics">
                        <div className="bank-directory-card__metric">
                          <dt>Отзывы</dt>
                          <dd>
                            <strong>{bank.reviewCount}</strong>
                            <small>
                              {reviewLabel(bank.reviewCount).replace(`${bank.reviewCount} `, "")}
                            </small>
                          </dd>
                        </div>
                        <div className="bank-directory-card__metric">
                          <dt>Продукты</dt>
                          <dd>
                            <strong>{bank.productCount}</strong>
                            <small>{productCountLabel(bank.productCount)}</small>
                          </dd>
                        </div>
                      </dl>

                      <div className="bank-directory-card__actions">
                        <Link
                          className="button bank-directory-card__secondary-action"
                          href={`/banks/${bank.slug}`}
                        >
                          О банке
                        </Link>
                        {bank.hasActiveDeposits ? (
                          <Link
                            className="button button--primary bank-directory-card__deposit-link bank-directory-card__primary-action"
                            href={`/deposits?bank=${bank.slug}#banks`}
                          >
                            Вклады
                            <SystemIcon name="chevronRight" size="xs" />
                          </Link>
                        ) : null}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
