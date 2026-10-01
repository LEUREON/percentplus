import Link from "next/link";
import { SiteHeader } from "./components/site-header";
import { SiteFooter } from "./components/site-footer";
import styles from "./not-found.module.css";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="catalog-container">
        <div className={styles.container}>
          <div className={styles.icon}>
            <svg
              width="96"
              height="96"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10" />
              <path d="M16 16s-1.5-2-4-2-4 2-4 2" />
              <line x1="9" y1="9" x2="9.01" y2="9" />
              <line x1="15" y1="9" x2="15.01" y2="9" />
            </svg>
          </div>
          <h1 className={styles.code}>404</h1>
          <h2 className={styles.title}>Страница не найдена</h2>
          <p className={styles.description}>
            Возможно, страница была удалена, перемещена или вы ошиблись при вводе адреса.
            Но не переживайте, самые выгодные предложения все еще здесь!
          </p>
          <div className={styles.actions}>
            <Link href="/" className="ui-button button-primary">
              Вернуться на главную
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
