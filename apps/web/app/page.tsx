import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";

import { BankMark, BankRating } from "./components/bank-mark";
import { BankUiDepositFinder } from "./components/bank-ui-deposit-finder";
import { DepositOfferCard } from "./components/deposit-offer-card";
import { SiteFooter } from "./components/site-footer";
import { SiteHeader } from "./components/site-header";
import { SystemIcon } from "./components/system-icon";
import { getBanks, getDepositCurrencies, getDeposits } from "../lib/catalog";
import { getPublicSiteSettings } from "../lib/site-settings";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { seo } = await getPublicSiteSettings();
  const canonical = new URL("/", `${seo.siteUrl}/`).toString();
  const image =
    seo.defaultOgImageUrl.length > 0
      ? new URL(seo.defaultOgImageUrl, `${seo.siteUrl}/`).toString()
      : undefined;

  const title = `${seo.siteName} — агрегатор вкладов, курсов валют и банков России`;
  const description =
    "Независимый финансовый сервис Процент Плюс: сравнение выгодных вкладов банков России с высокими процентными ставками, официальные курсы валют ЦБ РФ и актуальный рейтинг банков.";

  return {
    alternates: { canonical },
    description,
    keywords: [
      "вклады",
      "вклады банков",
      "курсы валют",
      "валюты",
      "банки",
      "банки России",
      "процент плюс",
      "ставка по вкладу",
      "калькулятор вкладов",
      "ключевая ставка ЦБ"
    ],
    openGraph: {
      description,
      ...(image === undefined ? {} : { images: [{ url: image }] }),
      siteName: seo.siteName,
      title,
      type: "website",
      url: canonical
    },
    robots: {
      follow: seo.indexSite,
      index: seo.indexSite
    },
    title: {
      absolute: title
    }
  };
}

const defaultHomeFilters = {
  amount: "500000",
  autoRenewal: false,
  bankSlugs: [],
  capitalization: false,
  currency: "RUB",
  earlyTerminationRule: "" as const,
  interestPaymentFrequency: "" as const,
  nonResident: false,
  openingChannel: "",
  partialWithdrawal: false,
  pension: false,
  premium: false,
  productType: "" as const,
  rateFrom: "",
  rateTo: "",
  replenishment: false,
  salary: false,
  sort: "rate_desc" as const,
  termDays: "",
  termFromDays: "",
  termToDays: ""
};

export default async function HomePage() {
  const [settings, availableCurrencyCodes, allBanks, topDepositsResponse] = await Promise.all([
    getPublicSiteSettings(),
    getDepositCurrencies(),
    getBanks(),
    getDeposits(defaultHomeFilters)
  ]);

  const currencyCodes = availableCurrencyCodes.length > 0 ? availableCurrencyCodes : ["RUB", "USD", "EUR", "CNY"];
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

  const activeBanks = allBanks.filter((bank) => bank.hasActiveDeposits);
  const bankOptions = activeBanks.map(({ logoUrl, name, publicId, shortName, slug }) => ({
    logoUrl,
    name,
    publicId,
    shortName,
    slug
  }));

  const topOffers = (topDepositsResponse?.items ?? []).slice(0, 6);
  const popularBanks = allBanks
    .filter((b) => b.hasActiveDeposits)
    .sort((a, b) => b.productCount - a.productCount)
    .slice(0, 8);

  const totalDepositsCount = topDepositsResponse?.items?.length ?? 0;

  return (
    <>
      <SiteHeader />
      <main className="home-portal-main">
        {/* Hero Section with the 3 Google Sitelinks Pillars */}
        <section className="home-portal-hero">
          <div className="home-portal-hero__inner">
            <div className="home-portal-hero__intro">
              <span className="home-portal-hero__badge">
                <SystemIcon name="check" size="xs" />
                Независимый финансовый агрегатор
              </span>
              <h1 className="home-portal-hero__title">
                Вклады, курсы валют и банки России
              </h1>
              <p className="home-portal-hero__subtitle">
                Сравнивайте процентные ставки банков, отслеживайте официальные котировки валют ЦБ РФ и выбирайте надежные финансовые продукты без комиссий.
              </p>
            </div>

            {/* 3 Main Categories: Sitelinks Focus */}
            <div className="home-categories-grid">
              <Link
                aria-label="Перейти в раздел Вклады"
                className="home-category-card home-category-card--deposits"
                href="/deposits"
              >
                <div>
                  <div className="home-category-card__header">
                    <div className="home-category-card__icon-wrap">💰</div>
                    <span className="home-category-card__badge">Доходность до 24%</span>
                  </div>
                  <div className="home-category-card__body">
                    <h2>Вклады</h2>
                    <p>
                      Подбор и сравнение вкладов и накопительных счетов. Калькулятор дохода, фильтры по срокам, капитализации и снятию.
                    </p>
                  </div>
                </div>
                <div className="home-category-card__action">
                  <span>Смотреть все вклады</span>
                  <SystemIcon name="chevronRight" size="xs" />
                </div>
              </Link>

              <Link
                aria-label="Перейти в раздел Валюты"
                className="home-category-card home-category-card--rates"
                href="/rates"
              >
                <div>
                  <div className="home-category-card__header">
                    <div className="home-category-card__icon-wrap">💱</div>
                    <span className="home-category-card__badge">Данные ЦБ РФ</span>
                  </div>
                  <div className="home-category-card__body">
                    <h2>Валюты</h2>
                    <p>
                      Официальные курсы иностранных валют к рублю (USD, EUR, CNY), конвертер и динамика ключевой ставки Банка России.
                    </p>
                  </div>
                </div>
                <div className="home-category-card__action">
                  <span>Курсы валют онлайн</span>
                  <SystemIcon name="chevronRight" size="xs" />
                </div>
              </Link>

              <Link
                aria-label="Перейти в раздел Банки"
                className="home-category-card home-category-card--banks"
                href="/banks"
              >
                <div>
                  <div className="home-category-card__header">
                    <div className="home-category-card__icon-wrap">🏦</div>
                    <span className="home-category-card__badge">Рейтинг и отзывы</span>
                  </div>
                  <div className="home-category-card__body">
                    <h2>Банки</h2>
                    <p>
                      Каталог проверенных банков с лицензией Банка России, финансовые показатели, перечень продуктов и реальные отзывы.
                    </p>
                  </div>
                </div>
                <div className="home-category-card__action">
                  <span>Каталог банков</span>
                  <SystemIcon name="chevronRight" size="xs" />
                </div>
              </Link>
            </div>
          </div>
        </section>

        {/* Deposit Finder Interactive Section */}
        <section aria-labelledby="home-finder-title" className="home-section" id="finder">
          <div className="deposit-category-hero" style={{ padding: 0, background: "transparent" }}>
            <BankUiDepositFinder
              amount="500000"
              banks={bankOptions}
              currencies={currencyOptions}
              currency="RUB"
              initialAudiences={{
                nonResident: false,
                pension: false,
                premium: false,
                salary: false
              }}
              initialFeatures={{
                autoRenewal: false,
                capitalization: false,
                partialWithdrawal: false,
                replenishment: false
              }}
              initialOpeningMode=""
              initialProduct=""
              initialRateFrom=""
              initialRateTo=""
              initialSelectedBanks={[]}
              initialTermDays=""
              initialTermFromDays=""
              initialTermToDays=""
              key="home-finder"
              resultCount={totalDepositsCount > 0 ? totalDepositsCount : null}
            />
          </div>
        </section>

        {/* Top Offers Showcase */}
        {topOffers.length > 0 && (
          <section className="home-section" id="top-offers">
            <div className="home-section__header">
              <div className="home-section__header-copy">
                <h2>Выгодные вклады с максимальной процентной ставкой</h2>
                <p>Предложения ведущих банков с высокой доходностью для физических лиц</p>
              </div>
              <Link className="home-section__view-all" href="/deposits#catalog">
                Все вклады ({totalDepositsCount})
                <SystemIcon name="chevronRight" size="xs" />
              </Link>
            </div>
            <div className="deposit-results-list" style={{ gap: "16px" }}>
              {topOffers.map((item, index) => (
                <DepositOfferCard
                  amount={500000}
                  featured={index === 0}
                  item={item}
                  key={item.publicId}
                  savedHref={`/deposits/${item.publicId}`}
                />
              ))}
            </div>
          </section>
        )}

        {/* Popular Banks Directory */}
        {popularBanks.length > 0 && (
          <section className="home-section" id="popular-banks">
            <div className="home-section__header">
              <div className="home-section__header-copy">
                <h2>Банки России</h2>
                <p>Надежные кредитные организации с наибольшим выбором финансовых предложений</p>
              </div>
              <Link className="home-section__view-all" href="/banks">
                Все банки ({allBanks.length})
                <SystemIcon name="chevronRight" size="xs" />
              </Link>
            </div>
            <div className="home-banks-grid">
              {popularBanks.map((bank) => (
                <Link
                  className="home-bank-chip"
                  href={`/banks/${encodeURIComponent(bank.slug)}`}
                  key={bank.publicId}
                >
                  {bank.logoUrl ? (
                    <Image
                      alt={bank.name}
                      className="home-bank-chip__logo"
                      height={36}
                      src={bank.logoUrl}
                      width={36}
                    />
                  ) : (
                    <div className="home-bank-chip__logo" style={{ display: "flex", alignItems: "center", justifyContent: "center", fontSize: "16px" }}>
                      🏦
                    </div>
                  )}
                  <div className="home-bank-chip__info">
                    <span className="home-bank-chip__name">{bank.shortName ?? bank.name}</span>
                    <span className="home-bank-chip__count">{bank.productCount} предложений</span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Trust & Guarantee Principles */}
        <section className="home-section" id="guarantees">
          <div className="home-trust-grid">
            <div className="home-trust-card">
              <span className="home-trust-card__icon">🛡️</span>
              <h3>Государственное страхование</h3>
              <p>
                Все сбережения и вклады на сервисе застрахованы Агентством по страхованию вкладов (АСВ) на сумму до 1,4 млн рублей.
              </p>
            </div>
            <div className="home-trust-card">
              <span className="home-trust-card__icon">⚡</span>
              <h3>Прямая синхронизация ставок</h3>
              <p>
                Мы отслеживаем обновления тарифов банков и изменения ключевой ставки Банка России в режиме реального времени.
              </p>
            </div>
            <div className="home-trust-card">
              <span className="home-trust-card__icon">🔍</span>
              <h3>Независимый выбор</h3>
              <p>
                Честное сравнение реальных процентных ставок без скрытых условий и навязанных платных сервисов.
              </p>
            </div>
          </div>
        </section>

        {/* SEO Informational Text */}
        <section className="home-section" id="seo-guide">
          <article className="home-seo-article">
            <h2>Процент Плюс — каталог финансовых решений</h2>
            <p>
              На портале <strong>Процент Плюс</strong> вы найдете полную информацию о финансовых услугах российских банков. Наш сервис помогает частным клиентам быстро подобрать выгодный банковский вклад, узнать актуальные курсы валют и выбрать проверенный банк с высокой надежностью.
            </p>
            <h3>Ключевые возможности портала:</h3>
            <ul>
              <li>
                <strong>Вклады и накопительные счета:</strong> подробный калькулятор доходности, учет капитализации процентов, условий пополнения и частичного снятия без потери дохода.
              </li>
              <li>
                <strong>Курсы валют и макропоказатели:</strong> котировки доллара США, евро и китайского юаня по данным Банка России, а также актуальное значение ключевой ставки.
              </li>
              <li>
                <strong>Каталог банков:</strong> финансовые рейтинги, сведения о действующих лицензиях ЦБ РФ и реальные отзывы вкладчиков.
              </li>
            </ul>
            <p>
              Все представленные кредитные организации являются участниками государственной системы страхования вкладов.
            </p>
          </article>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
