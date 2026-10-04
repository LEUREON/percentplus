import Link from "next/link";
import Image from "next/image";

import { SystemIcon } from "./system-icon";
import { CookieSettingsButton } from "./cookie-preferences";
import { getPublicSiteSettings } from "../../lib/site-settings";

const productLinks = [
  { href: "/deposits", label: "Вклады" },
  { href: "/banks", label: "Банки" },
  { href: "/rates", label: "Курсы валют" },
  { href: "/favorites", label: "Избранное" }
];

const serviceLinks = [
  { href: "/financial-selection", label: "Финансовый подбор" },
  { href: "/consultation", label: "Консультация" },
  { href: "/auth", label: "Вход и регистрация" },
  { href: "/account", label: "Личный кабинет" }
];

export async function SiteFooter() {
  const settings = await getPublicSiteSettings();
  const year = new Date().getFullYear();

  return (
    <div className="site-footer-shell">
      <footer className="site-footer" id="about">
        <div className="site-footer__inner">
          <div className="site-footer__top">
            <div className="site-footer__brand">
              <Link
                aria-label="Процент Плюс — главная"
                className="site-footer__brand-link"
                href="/deposits"
              >
                <Image className="brand-lockup" src="/brand-logo.svg" alt="Процент Плюс" width={195} height={54} />
              </Link>
              <p>Независимый каталог банковских продуктов для спокойного и понятного выбора.</p>
            </div>

            <nav aria-label="Навигация в подвале" className="site-footer__navigation">
              <div className="site-footer__links">
                <strong>Продукты</strong>
                {productLinks.map((item) => (
                  <Link href={item.href} key={item.href}>
                    {item.label}
                  </Link>
                ))}
              </div>
              <div className="site-footer__links">
                <strong>Сервис</strong>
                {serviceLinks
                  .filter((item) => {
                    if (item.href === "/consultation" && !settings.features.consultationEnabled) return false;
                    if (item.href === "/auth" && !settings.features.loginEnabled) return false;
                    if (item.href === "/account" && !settings.features.loginEnabled) return false;
                    return true;
                  })
                  .map((item) => (
                  <Link href={item.href} key={item.href}>
                    {item.label}
                  </Link>
                ))}
              </div>
            </nav>

            {settings.features.consultationEnabled ? (<div className="site-footer__support">
              <span aria-hidden="true" className="site-footer__support-icon">
                <SystemIcon name="support" />
              </span>
              <div>
                <strong>Поможем выбрать продукт</strong>
                <p>Разберём условия и подберём подходящее предложение.</p>
              </div>
              <Link className="site-footer__support-link" href="/consultation">
                Консультация
                <SystemIcon name="chevronRight" size="xs" />
              </Link>
            </div>) : null}
          </div>

          <div className="site-footer__bottom">
            <span>© {year} Процент Плюс</span>
            <p>Информация носит справочный характер и не является индивидуальной рекомендацией.</p>
          </div>
          <nav aria-label="Правовая информация" className="site-footer__legal">
            <Link href="/privacy">Политика конфиденциальности</Link>
            <Link href="/cookies">Использование cookies</Link>
            <CookieSettingsButton />
            <a href="mailto:info@procentplus.ru">info@procentplus.ru</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
