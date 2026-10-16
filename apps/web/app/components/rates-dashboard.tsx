"use client";

import { MoneyInput } from "@bank-scanner/ui/money-input";

import { useEffect, useMemo, useState } from "react";

import type { MarketRatesResponse } from "../../lib/market-rates";
import { SiteSelect } from "./site-select";

const currencyFlagCodes: Record<string, string> = {
  AED: "ae",
  AMD: "am",
  AUD: "au",
  AZN: "az",
  BDT: "bd",
  BGN: "bg",
  BHD: "bh",
  BOB: "bo",
  BRL: "br",
  BYN: "by",
  CAD: "ca",
  CHF: "ch",
  CNY: "cn",
  CUP: "cu",
  CZK: "cz",
  DKK: "dk",
  DZD: "dz",
  EGP: "eg",
  ETB: "et",
  EUR: "eu",
  GBP: "gb",
  GEL: "ge",
  HKD: "hk",
  HUF: "hu",
  IDR: "id",
  INR: "in",
  IRR: "ir",
  JPY: "jp",
  KGS: "kg",
  KRW: "kr",
  KZT: "kz",
  MDL: "md",
  MMK: "mm",
  MNT: "mn",
  NGN: "ng",
  NOK: "no",
  NZD: "nz",
  OMR: "om",
  PLN: "pl",
  QAR: "qa",
  RON: "ro",
  RSD: "rs",
  RUB: "ru",
  SAR: "sa",
  SEK: "se",
  SGD: "sg",
  THB: "th",
  TJS: "tj",
  TMT: "tm",
  TRY: "tr",
  UAH: "ua",
  USD: "us",
  UZS: "uz",
  VND: "vn",
  XDR: "un",
  ZAR: "za"
};

const popularCurrencyCodes = ["USD", "EUR", "CNY", "AED", "TRY"];

interface ConverterCurrency {
  code: string;
  name: string;
  unitValue: number;
}

const rubCurrency: ConverterCurrency = {
  code: "RUB",
  name: "Российский рубль",
  unitValue: 1
};

function formatNumber(value: number, digits = 4): string {
  return value.toLocaleString("ru-RU", {
    maximumFractionDigits: digits,
    minimumFractionDigits: 2
  });
}

function formatDate(value: string | null | undefined): string {
  if (value === null || value === undefined) return "дата не указана";
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric"
  }).format(new Date(`${value}T12:00:00`));
}

function formatConvertedAmount(value: number, code: string): string {
  const digits = Math.abs(value) >= 100 ? 2 : 4;
  return `${formatNumber(value, digits)} ${code}`;
}

function parseCurrencyAmount(value: string): number | null {
  const parsed = Number(value.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

interface BenchmarkItem {
  asOf: string;
  code: string;
  description: string;
  name: string;
  source: string;
  value: number;
}

function benchmarkItems(data: MarketRatesResponse): BenchmarkItem[] {
  const items: Array<BenchmarkItem | null> = [
    data.keyRate === null
      ? null
      : {
          asOf: data.keyRate.asOf,
          code: "KEY",
          description: "Основной ориентир денежно-кредитной политики Банка России",
          name: "Ключевая ставка",
          source: data.sources.keyRate,
          value: data.keyRate.value
        },
    data.ruonia === null
      ? null
      : {
          asOf: data.ruonia.asOf,
          code: "RUONIA",
          description: "Средняя ставка однодневных межбанковских кредитов в рублях",
          name: "RUONIA",
          source: data.sources.ruonia,
          value: data.ruonia.value
        },
    data.monetaryPolicy?.depositStanding === null || data.monetaryPolicy === null
      ? null
      : {
          asOf: data.monetaryPolicy.asOf,
          code: "DEPOSIT O/N",
          description: "Нижняя граница процентного коридора Банка России",
          name: "Депозиты постоянного действия",
          source: data.sources.monetaryPolicy,
          value: data.monetaryPolicy.depositStanding
        },
    data.monetaryPolicy?.depositAuction === null || data.monetaryPolicy === null
      ? null
      : {
          asOf: data.monetaryPolicy.asOf,
          code: "DEPOSIT",
          description: "Максимальная ставка заявки на основных депозитных аукционах",
          name: "Депозитные аукционы",
          source: data.sources.monetaryPolicy,
          value: data.monetaryPolicy.depositAuction
        },
    data.monetaryPolicy?.repoAuction === null || data.monetaryPolicy === null
      ? null
      : {
          asOf: data.monetaryPolicy.asOf,
          code: "REPO",
          description: "Минимальная ставка заявки на основных аукционах РЕПО",
          name: "Аукционы РЕПО",
          source: data.sources.monetaryPolicy,
          value: data.monetaryPolicy.repoAuction
        },
    data.monetaryPolicy?.repoOneMonth === null || data.monetaryPolicy === null
      ? null
      : {
          asOf: data.monetaryPolicy.asOf,
          code: "REPO 1M",
          description: "Минимальная ставка заявки на аукционах РЕПО сроком один месяц",
          name: "РЕПО на один месяц",
          source: data.sources.monetaryPolicy,
          value: data.monetaryPolicy.repoOneMonth
        },
    data.monetaryPolicy?.repoOneYear === null || data.monetaryPolicy === null
      ? null
      : {
          asOf: data.monetaryPolicy.asOf,
          code: "REPO 1Y",
          description: "Минимальная ставка заявки на аукционах РЕПО сроком один год",
          name: "РЕПО на один год",
          source: data.sources.monetaryPolicy,
          value: data.monetaryPolicy.repoOneYear
        },
    data.monetaryPolicy?.lendingStanding === null || data.monetaryPolicy === null
      ? null
      : {
          asOf: data.monetaryPolicy.asOf,
          code: "LENDING O/N",
          description: "Ставка предоставления ликвидности постоянного действия на один день",
          name: "Кредиты и РЕПО овернайт",
          source: data.sources.monetaryPolicy,
          value: data.monetaryPolicy.lendingStanding
        }
  ];
  return items.filter((item): item is BenchmarkItem => item !== null);
}

export function RatesDashboard() {
  const [data, setData] = useState<MarketRatesResponse | null>(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [converterAmount, setConverterAmount] = useState("100000");
  const [converterFrom, setConverterFrom] = useState("RUB");
  const [converterTo, setConverterTo] = useState("USD");
  const [showAllBenchmarks, setShowAllBenchmarks] = useState(false);

  useEffect(() => {
    let active = true;
    void fetch("/api/market-rates")
      .then(async (response) => {
        if (!response.ok) throw new Error("Market rates are unavailable.");
        return (await response.json()) as MarketRatesResponse;
      })
      .then((response) => {
        if (active) setData(response);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const normalizedQuery = query.trim().toLocaleLowerCase("ru-RU");
  const currencies = useMemo(
    () =>
      (data?.allCurrencies ?? []).filter((currency) =>
        `${currency.code} ${currency.name}`.toLocaleLowerCase("ru-RU").includes(normalizedQuery)
      ),
    [data, normalizedQuery]
  );
  const benchmarks = useMemo(() => (data === null ? [] : benchmarkItems(data)), [data]);
  const visibleBenchmarks = showAllBenchmarks ? benchmarks : benchmarks.slice(0, 4);
  const popularCurrencies = useMemo(
    () =>
      popularCurrencyCodes.flatMap((code) => {
        const currency = data?.allCurrencies.find((item) => item.code === code);
        return currency === undefined ? [] : [currency];
      }),
    [data]
  );
  const converterCurrencies = useMemo<ConverterCurrency[]>(
    () => [rubCurrency, ...(data?.allCurrencies ?? [])],
    [data]
  );
  const converterOptions = useMemo(
    () =>
      converterCurrencies.map((currency) => ({
        label: `${currency.code} — ${currency.name}`,
        value: currency.code
      })),
    [converterCurrencies]
  );
  const converterCurrencyMap = useMemo(
    () => new Map(converterCurrencies.map((currency) => [currency.code, currency])),
    [converterCurrencies]
  );
  const converterResult = useMemo(() => {
    const amount = parseCurrencyAmount(converterAmount);
    const fromCurrency = converterCurrencyMap.get(converterFrom);
    const toCurrency = converterCurrencyMap.get(converterTo);
    if (amount === null || fromCurrency === undefined || toCurrency === undefined) return null;
    return (amount * fromCurrency.unitValue) / toCurrency.unitValue;
  }, [converterAmount, converterCurrencyMap, converterFrom, converterTo]);
  const converterFromCurrency = converterCurrencyMap.get(converterFrom);
  const converterToCurrency = converterCurrencyMap.get(converterTo);

  function selectCurrency(code: string) {
    setQuery(code);
    document.getElementById("currencies")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function swapConverterCurrencies() {
    setConverterFrom(converterTo);
    setConverterTo(converterFrom);
  }

  return (
    <>
      <section className="deposit-category-hero rates-page__hero">
        <div className="catalog-container">
          <div className="deposit-category-hero__panel rates-page__hero-panel">
            <div className="deposit-category-hero__copy">
              <small>Данные Банка России</small>
              <h1>Курсы валют</h1>
              <p>
                Официальные курсы иностранных валют к российскому рублю и основные индикаторы
                денежного рынка.
              </p>
            </div>
          </div>
        </div>
      </section>

      <div className="catalog-container rates-page__content">
        {error ? (
          <div className="rates-state">
            <strong>Данные временно недоступны</strong>
            <p>Попробуйте обновить страницу немного позже.</p>
          </div>
        ) : data === null ? (
          <div className="rates-state">
            <strong>Загружаем данные Банка России…</strong>
          </div>
        ) : (
          <>
            <div className="rates-overview">
              <section
                aria-labelledby="popular-currencies-title"
                className="rates-section rates-popular-currencies"
              >
                <header className="rates-section__heading">
                  <div>
                    <h2 id="popular-currencies-title">Популярные валюты</h2>
                    <p>Актуальные курсы по данным Банка России</p>
                  </div>
                </header>
                <div className="popular-currency-grid">
                  {popularCurrencies.map((currency) => (
                    <button
                      className="popular-currency-card"
                      key={currency.code}
                      onClick={() => selectCurrency(currency.code)}
                      type="button"
                    >
                      <span
                        aria-hidden="true"
                        className={`currency-flag fi fi-${currencyFlagCodes[currency.code] ?? "un"}`}
                      />
                      <span className="popular-currency-card__name">
                        <strong>{currency.name}</strong>
                        <small>{currency.code}</small>
                      </span>
                      <span className="popular-currency-card__value">
                        {formatNumber(currency.unitValue)} <i>₽</i>
                      </span>
                      <svg
                        aria-hidden="true"
                        className="popular-currency-card__arrow"
                        fill="none"
                        viewBox="0 0 24 24"
                      >
                        <path d="m9 5 7 7-7 7" />
                      </svg>
                    </button>
                  ))}
                </div>
              </section>

              <section
                aria-labelledby="currency-converter-title"
                className="rates-section rates-converter-section"
              >
                <header className="rates-section__heading">
                  <div>
                    <h2 id="currency-converter-title">Конвертер валют</h2>
                    <p>Пересчёт по официальному курсу ЦБ</p>
                  </div>
                </header>
                <div className="currency-converter">
                  <label className="currency-converter__field currency-converter__field--amount">
                    <span>Сумма</span>
                    <span className="currency-converter__input-shell">
                      <MoneyInput
                        allowDecimals
                        aria-label="Сумма"
                        inputMode="decimal"
                        onValueChange={setConverterAmount}
                        placeholder="100 000"
                        value={converterAmount}
                      />
                      <b>{converterFrom}</b>
                    </span>
                  </label>
                  <div className="currency-converter__pair">
                    <div className="currency-converter__field">
                      <span>Из валюты</span>
                      <SiteSelect
                        ariaLabel="Из валюты"
                        className="currency-converter__select"
                        menuAriaLabel="Выберите исходную валюту"
                        onValueChange={setConverterFrom}
                        options={converterOptions}
                        value={converterFrom}
                      />
                    </div>
                    <button
                      aria-label="Поменять валюты местами"
                      className="currency-converter__swap"
                      onClick={swapConverterCurrencies}
                      type="button"
                    >
                      ⇄
                    </button>
                    <div className="currency-converter__field">
                      <span>В валюту</span>
                      <SiteSelect
                        align="end"
                        ariaLabel="В валюту"
                        className="currency-converter__select"
                        menuAriaLabel="Выберите валюту результата"
                        onValueChange={setConverterTo}
                        options={converterOptions}
                        value={converterTo}
                      />
                    </div>
                  </div>
                  <output className="currency-converter__result">
                    <span>Вы получите</span>
                    <strong>
                      {converterResult === null
                        ? "Введите сумму"
                        : formatConvertedAmount(converterResult, converterTo)}
                    </strong>
                    <small>
                      1 {converterFromCurrency?.code ?? converterFrom} ={" "}
                      {converterFromCurrency === undefined || converterToCurrency === undefined
                        ? "—"
                        : formatConvertedAmount(
                            converterFromCurrency.unitValue / converterToCurrency.unitValue,
                            converterTo
                          )}
                    </small>
                  </output>
                </div>
              </section>
            </div>

            <section aria-labelledby="rates-title" className="rates-section" id="rates">
              <header className="rates-section__heading">
                <div>
                  <h2 id="rates-title">Ставки и индикаторы</h2>
                  <p>Денежно-кредитная политика и рынок однодневного рублёвого фондирования</p>
                </div>
                {benchmarks.length > 4 ? (
                  <button
                    aria-expanded={showAllBenchmarks}
                    className="rates-section__toggle"
                    onClick={() => setShowAllBenchmarks((value) => !value)}
                    type="button"
                  >
                    {showAllBenchmarks ? "Свернуть" : `Показать все ${benchmarks.length}`}
                    <span aria-hidden="true">{showAllBenchmarks ? "↑" : "→"}</span>
                  </button>
                ) : null}
              </header>
              {benchmarks.length === 0 ? (
                <div className="rates-state rates-state--compact">
                  Показатели по запросу не найдены.
                </div>
              ) : (
                <div className="benchmark-grid">
                  {visibleBenchmarks.map((item, index) => (
                    <article
                      className={`benchmark-card${index === 0 ? " benchmark-card--featured" : ""}`}
                      key={item.code}
                    >
                      <div>
                        <span>{item.code}</span>
                        <small>на {formatDate(item.asOf)}</small>
                      </div>
                      <strong>
                        {formatNumber(item.value, 2)}
                        <i>%</i>
                      </strong>
                      <h3>{item.name}</h3>
                      <p>{item.description}</p>
                      <a href={item.source} rel="noreferrer" target="_blank">
                        Данные Банка России ↗
                      </a>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section aria-labelledby="currencies-title" className="rates-section" id="currencies">
              <header className="rates-section__heading">
                <div>
                  <h2 id="currencies-title">Все валюты</h2>
                  <p>Официальный курс рубля на {formatDate(data.asOf)}</p>
                </div>
                <div className="rates-currencies-tools">
                  <label className="rates-search">
                    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
                      <circle cx="10.8" cy="10.8" r="6.3" />
                      <path d="m15.5 15.5 4.2 4.2" />
                    </svg>
                    <input
                      aria-label="Найти валюту или код"
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder="Найти валюту или код"
                      type="search"
                      value={query}
                    />
                    {query.length > 0 ? (
                      <button
                        aria-label="Очистить поиск"
                        onClick={() => setQuery("")}
                        type="button"
                      >
                        ×
                      </button>
                    ) : null}
                  </label>
                  <span className="rates-currencies-count">
                    {query.length > 0
                      ? `${currencies.length} из ${data.allCurrencies.length}`
                      : `${data.allCurrencies.length} валюты`}
                  </span>
                </div>
              </header>
              {currencies.length === 0 ? (
                <div className="rates-state rates-state--compact">
                  Валюты по запросу не найдены.
                </div>
              ) : (
                <div className="currency-table-wrap">
                  <table className="currency-table">
                    <thead>
                      <tr>
                        <th>Валюта</th>
                        <th>Код</th>
                        <th>Номинал</th>
                        <th>Курс ЦБ</th>
                        <th>За единицу</th>
                      </tr>
                    </thead>
                    <tbody>
                      {currencies.map((currency) => (
                        <tr key={currency.code}>
                          <td>
                            <span
                              aria-hidden="true"
                              className={`currency-flag fi fi-${currencyFlagCodes[currency.code] ?? "un"}`}
                            />
                            <strong>{currency.name}</strong>
                          </td>
                          <td>
                            <b className="currency-code">{currency.code}</b>
                          </td>
                          <td>{currency.nominal.toLocaleString("ru-RU")}</td>
                          <td>
                            <strong>{formatNumber(currency.value)} ₽</strong>
                          </td>
                          <td>{formatNumber(currency.unitValue)} ₽</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <a
                className="rates-source"
                href={data.sources.currencies}
                rel="noreferrer"
                target="_blank"
              >
                Источник: Банк России ↗
              </a>
            </section>
          </>
        )}
      </div>
    </>
  );
}
