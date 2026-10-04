"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { CustomerUser } from "@bank-scanner/contracts/customer-auth";

import { PublicApiError, publicApiRequest } from "../../lib/customer-api";
import type { MarketRatesResponse } from "../../lib/market-rates";
import { setCatalogFavoritesAuthenticated, useCatalogFavorites } from "./catalog-favorites";
import { SystemIcon } from "./system-icon";
import { useSiteSettings } from "./site-settings-provider";

const RATE_FORMATTER = new Intl.NumberFormat("ru-RU", {
  maximumFractionDigits: 4,
  minimumFractionDigits: 4
});

const DATE_FORMATTER = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" });
const CURRENCY_SYMBOLS: Record<string, string> = { CNY: "¥", EUR: "€", USD: "$" };

function formatMarketDate(value: string): string {
  return DATE_FORMATTER.format(new Date(`${value}T12:00:00`));
}

function BrandMark() {
  return (
    <Link aria-label="Процент Плюс — вклады" className="bank-nav-brand" href="/deposits">
      <Image alt="Процент Плюс" className="brand-lockup" height={50} priority src="/brand-logo.svg" width={180} />
    </Link>
  );
}

function MarketStrip({
  compact = false,
  market
}: {
  compact?: boolean;
  market: MarketRatesResponse | null;
}) {
  const dateLabel =
    market?.asOf === null || market?.asOf === undefined ? "сегодня" : formatMarketDate(market.asOf);

  return (
    <div
      aria-label={`Курсы Банка России на ${dateLabel}`}
      className={`bank-market-strip${compact ? " is-compact" : ""}`}
    >
      <Link className="bank-market-meta" href="/rates">
        <span>{market === null ? "Обновляем курсы" : "Курс ЦБ"}</span>
        <small>{dateLabel}</small>
      </Link>
      {(market?.currencies ?? []).map((rate) => (
        <span className="bank-rate" key={rate.code}>
          <small>
            <b>{CURRENCY_SYMBOLS[rate.code]}</b>
            {rate.code}
          </small>
          <strong>{RATE_FORMATTER.format(rate.value)} ₽</strong>
        </span>
      ))}
      {market?.keyRate === null || market?.keyRate === undefined ? (
        <span className="bank-rate bank-key-rate">
          <small>Ключевая ставка</small>
          <strong>—</strong>
          <em>Банк России</em>
        </span>
      ) : (
        <Link className="bank-rate bank-key-rate" href="/rates#rates">
          <small>Ключевая ставка</small>
          <strong>{market.keyRate.value.toFixed(2).replace(".", ",")}%</strong>
          <em>обновлено {formatMarketDate(market.keyRate.asOf)}</em>
        </Link>
      )}
    </div>
  );
}

export function SiteHeader() {
  const settings = useSiteSettings();
  const pathname = usePathname();
  const [user, setUser] = useState<CustomerUser | null>(null);
  const [marketRates, setMarketRates] = useState<MarketRatesResponse | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [headerCondensed, setHeaderCondensed] = useState(false);
  const { favorites } = useCatalogFavorites();

  useEffect(() => {
    let condensed = false;
    const updateHeaderState = () => {
      if (!condensed && window.scrollY > 96) {
        condensed = true;
        setHeaderCondensed(true);
      } else if (condensed && window.scrollY < 24) {
        condensed = false;
        setHeaderCondensed(false);
      }
    };

    const initialFrame = window.requestAnimationFrame(updateHeaderState);
    window.addEventListener("scroll", updateHeaderState, { passive: true });
    return () => {
      window.cancelAnimationFrame(initialFrame);
      window.removeEventListener("scroll", updateHeaderState);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const loadUser = () => {
      void publicApiRequest<{ user: CustomerUser }>("/auth/me")
        .then((response) => {
          if (!active) return;
          setUser(response.user);
          void setCatalogFavoritesAuthenticated(true);
        })
        .catch((error: unknown) => {
          if (!active || !(error instanceof PublicApiError) || error.status !== 401) return;
          setUser(null);
          void setCatalogFavoritesAuthenticated(false);
        });
    };

    loadUser();
    window.addEventListener("customer-auth-changed", loadUser);
    return () => {
      active = false;
      window.removeEventListener("customer-auth-changed", loadUser);
    };
  }, []);

  useEffect(() => {
    let active = true;
    void fetch("/api/market-rates")
      .then(async (response) => {
        if (!response.ok) throw new Error("Market rates are unavailable.");
        return (await response.json()) as MarketRatesResponse;
      })
      .then((response) => {
        if (active) setMarketRates(response);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileMenuOpen]);

  const navItems = [
    { href: "/deposits", label: "Вклады", title: "Вклады в банках России", selected: pathname.startsWith("/deposits") },
    { href: "/rates", label: "Валюты", title: "Курсы валют ЦБ РФ", selected: pathname.startsWith("/rates") },
    { href: "/banks", label: "Банки", title: "Банки России и отзывы", selected: pathname.startsWith("/banks") }
  ];
  const favoritesHref = user === null ? "/favorites" : "/account?tab=favorites";

  const navigationLinks = (mobile: boolean) => (
    <nav aria-label="Основная навигация сайта" className={mobile ? "bank-mobile-links" : "bank-nav-links"}>
      {navItems.map((item) => (
        <Link
          aria-current={item.selected ? "page" : undefined}
          className="selection-control selection-control-option bank-nav-link"
          data-selected={item.selected ? "true" : "false"}
          href={item.href}
          key={item.href}
          title={item.title}
          {...(mobile ? { onClick: () => setMobileMenuOpen(false) } : {})}
        >
          <span>{item.label}</span>
          {mobile ? <SystemIcon name="chevronRight" size="xs" /> : null}
        </Link>
      ))}
    </nav>
  );

  return (
    <header className={`bank-site-header${headerCondensed ? " is-condensed" : ""}`}>
      <div className="bank-site-header__inner bank-site-header__desktop">
        <div className="bank-navigation bank-navigation-desktop">
          <div className="bank-navigation-main">
            <BrandMark />
            {navigationLinks(false)}
            <div className="bank-nav-actions">
              <Link
                aria-label={`Избранное: ${favorites.length}`}
                className="bank-nav-icon-action"
                href={favoritesHref}
              >
                <SystemIcon name="heart" />
                {favorites.length > 0 ? (
                  <span aria-hidden="true" className="bank-favorites-count">
                    <span>{favorites.length > 99 ? "99+" : favorites.length}</span>
                  </span>
                ) : null}
              </Link>
              {settings.features.loginEnabled ? (<Link
                aria-label="Открыть профиль"
                className="bank-nav-icon-action"
                href={user === null ? "/auth" : "/account"}
              >
                <SystemIcon name="user" />
              </Link>) : null}
              {settings.features.consultationEnabled ? (<Link className="bank-consultation-action" href="/consultation">
                <SystemIcon name="support" />
                <span>Консультация</span>
              </Link>) : null}
            </div>
          </div>
          <MarketStrip market={marketRates} />
        </div>
      </div>

      <div className="bank-site-header__inner bank-site-header__mobile">
        <div className="bank-navigation bank-navigation-mobile">
          <div className="bank-mobile-bar">
            <BrandMark />
            <div className="bank-mobile-actions">
              <Link
                aria-label={`Избранное: ${favorites.length}`}
                className="bank-nav-icon-action"
                href={favoritesHref}
              >
                <SystemIcon name="heart" />
                {favorites.length > 0 ? (
                  <span aria-hidden="true" className="bank-favorites-count">
                    <span>{favorites.length > 99 ? "99+" : favorites.length}</span>
                  </span>
                ) : null}
              </Link>
              <button
                aria-expanded={mobileMenuOpen}
                aria-label={mobileMenuOpen ? "Закрыть меню" : "Открыть меню"}
                className="bank-nav-icon-action"
                onClick={() => setMobileMenuOpen((open) => !open)}
                type="button"
              >
                <SystemIcon name={mobileMenuOpen ? "close" : "menu"} />
              </button>
            </div>
          </div>
          {mobileMenuOpen ? (
            <div className="bank-mobile-panel">
              {navigationLinks(true)}
              <MarketStrip compact market={marketRates} />
              <div className="bank-mobile-service-actions">
                <Link
                  className="bank-mobile-profile-action"
                  href={user === null ? "/auth" : "/account"}
                >
                  <SystemIcon name="user" />
                  <span>
                    <strong>{user === null ? "Войти" : user.displayName}</strong>
                    <small>Личный кабинет</small>
                  </span>
                  <SystemIcon name="chevronRight" size="xs" />
                </Link>
                <Link className="bank-mobile-consultation-action" href="/consultation">
                  <SystemIcon name="support" />
                  <span>Консультация</span>
                </Link>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  );
}
