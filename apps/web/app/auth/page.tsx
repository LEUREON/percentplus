import type { Metadata } from "next";

import { AuthPanel } from "../components/auth-panel";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";
import { SystemIcon } from "../components/system-icon";

export const metadata: Metadata = {
  description: "Вход и регистрация пользователя Процент Плюс.",
  title: "Вход и регистрация"
};

interface AuthPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AuthPage({ searchParams }: AuthPageProps) {
  const params = await searchParams;
  const requested = typeof params.returnTo === "string" ? params.returnTo : "/account";
  const returnTo =
    requested.startsWith("/") && !requested.startsWith("//") ? requested : "/account";

  return (
    <>
      <SiteHeader />
      <main className="auth-access deposits-page">
        <section className="auth-access__hero">
          <div className="catalog-container auth-access__hero-inner">
            <h1>Личный кабинет</h1>
            <p>Сохраняйте предложения и управляйте своим выбором в одном месте.</p>
          </div>
        </section>

        <section className="auth-access__content">
          <div className="catalog-container auth-access__surface">
            <div className="auth-access__overview">
              <span aria-hidden="true" className="auth-access__overview-icon">
                <SystemIcon name="user" size="md" />
              </span>
              <h2>Всё важное под рукой</h2>
              <p>
                Войдите, чтобы вернуться к сохранённым продуктам и продолжить работу с сервисом.
              </p>

              <ul className="auth-access__benefits">
                <li>
                  <span aria-hidden="true">
                    <SystemIcon name="heart" />
                  </span>
                  <div>
                    <strong>Избранные продукты</strong>
                    <small>Сохранённые вклады и счета доступны с любого устройства.</small>
                  </div>
                </li>
                <li>
                  <span aria-hidden="true">
                    <SystemIcon name="document" />
                  </span>
                  <div>
                    <strong>Ваши отзывы</strong>
                    <small>Следите за публикацией и статусом отправленных отзывов.</small>
                  </div>
                </li>
                <li>
                  <span aria-hidden="true">
                    <SystemIcon name="settings" />
                  </span>
                  <div>
                    <strong>Настройки профиля</strong>
                    <small>Управляйте данными аккаунта в одном кабинете.</small>
                  </div>
                </li>
              </ul>
            </div>

            <AuthPanel returnTo={returnTo} />
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
