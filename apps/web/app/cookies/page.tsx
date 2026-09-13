import type { Metadata } from "next";
import { readFile } from "node:fs/promises";
import path from "node:path";
import Link from "next/link";
import { SiteHeader } from "../components/site-header";
import { SiteFooter } from "../components/site-footer";
import { CookieSettingsButton } from "../components/cookie-preferences";
import { LegalDocument } from "../components/legal-document";
import { COOKIE_POLICY_VERSION } from "../../lib/cookie-consent";

export const metadata: Metadata = {
  title: "Использование cookies — percentplus.ru",
  description: "Необходимые технологии, аналитика Яндекса, внешняя реклама и управление выбором cookies.",
  robots: { index: false, follow: false }
};

export default async function CookiesPage() {
  const markdown = await readFile(
    path.resolve(process.cwd(), "../../docs/legal/percentplus-cookies.md"),
    "utf8"
  );
  return (
    <>
      <SiteHeader />
      <main className="legal-page catalog-container">
        <Link className="legal-back" href="/deposits">← К вкладам</Link>
        <header className="legal-page__header">
          <span>percentplus.ru · Версия {COOKIE_POLICY_VERSION}</span>
          <h1>Использование cookies</h1>
          <p>Вы решаете, разрешать ли аналитику и внешнюю рекламу.</p>
        </header>
        <div className="legal-page__related">
          <CookieSettingsButton>Изменить настройки cookies</CookieSettingsButton>
        </div>
        <LegalDocument markdown={markdown} />
        <div className="legal-page__related">
          <Link href="/privacy">Политика конфиденциальности →</Link>
          <CookieSettingsButton />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
