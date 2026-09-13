import type { Metadata } from "next";

import { AccountPanel } from "../components/account-panel";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";

export const metadata: Metadata = {
  description: "Личный кабинет пользователя Процент Плюс.",
  title: "Личный кабинет"
};

export default async function AccountPage({
  searchParams
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const initialTab = tab === "favorites" || tab === "security" ? tab : "profile";

  return (
    <>
      <SiteHeader />
      <main className="account-page">
        <div className="catalog-container account-page__container">
          <header className="account-page__heading">
            <h1>Личный кабинет</h1>
            <p>Управляйте профилем, безопасностью и сохранёнными предложениями.</p>
          </header>
          <AccountPanel initialTab={initialTab} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
