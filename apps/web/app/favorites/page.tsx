import type { Metadata } from "next";

import { FavoritesPanel } from "../components/favorites-panel";
import { SiteFooter } from "../components/site-footer";
import { SiteHeader } from "../components/site-header";

export const metadata: Metadata = {
  description: "Сохранённые вклады, счета и инвестиционные продукты.",
  title: "Избранное"
};

export default function FavoritesPage() {
  return (
    <>
      <SiteHeader />
      <main className="favorites-page deposits-page">
        <section
          aria-labelledby="favorites-page-title"
          className="deposit-category-hero favorites-hero"
        >
          <div className="catalog-container">
            <div className="deposit-category-hero__panel">
              <div className="deposit-category-hero__copy">
                <h1 id="favorites-page-title">
                  <span>Избранное</span>
                </h1>
                <p>Сохранённые вклады, счета и финансовые продукты в одном месте.</p>
              </div>
            </div>
          </div>
        </section>
        <section className="catalog-content favorites-content">
          <div className="catalog-container">
            <FavoritesPanel />
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
