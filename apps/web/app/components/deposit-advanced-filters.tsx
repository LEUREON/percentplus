"use client";

import { useId, useState, type ReactNode } from "react";

export function DepositAdvancedFilters({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const contentId = useId();

  return (
    <section className={`catalog-top-filter__advanced${isOpen ? " is-open" : ""}`}>
      <button
        aria-controls={contentId}
        aria-expanded={isOpen}
        className="catalog-top-filter__advanced-trigger"
        onClick={() => setIsOpen((current) => !current)}
        type="button"
      >
        <svg
          aria-hidden="true"
          className="catalog-top-filter__advanced-icon"
          fill="none"
          viewBox="0 0 24 24"
        >
          <path d="M4 5h16l-6.5 7.2v5.1L10.5 19v-6.8L4 5Z" />
        </svg>
        <span>Дополнительные фильтры</span>
        <small>Условия вклада, проценты, открытие и банки</small>
        <svg
          aria-hidden="true"
          className="catalog-top-filter__advanced-chevron"
          fill="none"
          viewBox="0 0 20 20"
        >
          <path d="m5.5 7.75 4.5 4.5 4.5-4.5" />
        </svg>
      </button>
      <div
        id={contentId}
        className="catalog-top-filter__advanced-content-wrapper"
        aria-hidden={!isOpen}
      >
        <div className="catalog-top-filter__advanced-content-inner">
          {children}
        </div>
      </div>
    </section>
  );
}
