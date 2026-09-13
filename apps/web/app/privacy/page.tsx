import type { Metadata } from "next";
import { readFile } from "node:fs/promises";
import path from "node:path";
import Link from "next/link";
import { SiteHeader } from "../components/site-header";
import { SiteFooter } from "../components/site-footer";
import { LegalDocument } from "../components/legal-document";

export const metadata: Metadata = {
  title: "Политика конфиденциальности — percentplus.ru",
  description: "Цели обработки данных, права пользователей, порядок обращений и передачи заявок.",
  robots: { index: false, follow: false }
};

export default async function PrivacyPage() {
  const markdown = await readFile(
    path.resolve(process.cwd(), "../../docs/legal/percentplus-privacy-policy.md"),
    "utf8"
  );
  return (
    <>
      <SiteHeader />
      <main className="legal-page catalog-container">
        <Link className="legal-back" href="/deposits">
          ← К вкладам
        </Link>
        <header className="legal-page__header">
          <span>percentplus.ru · Правовая информация</span>
          <h1>Политика конфиденциальности</h1>
          <p>Как обрабатываются данные пользователей сайта.</p>
        </header>
        <LegalDocument markdown={markdown} />
        <div className="legal-page__related">
          <Link href="/cookies">Использование cookies и настройки →</Link>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
