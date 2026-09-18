"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { SystemIcon } from "./system-icon";

export function CatalogSearch({ defaultValue }: { defaultValue: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(defaultValue);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const currentQ = searchParams.get("q") ?? "";
    setQuery(currentQ);
  }, [searchParams]);

  useEffect(() => {
    const currentQ = searchParams.get("q") ?? "";
    if (query === currentQ) return;

    const handler = setTimeout(() => {
      const params = new URLSearchParams(searchParams.toString());
      if (query.trim()) {
        params.set("q", query.trim());
      } else {
        params.delete("q");
      }

      params.delete("p");

      startTransition(() => {
        router.push(`?${params.toString()}#banks`, { scroll: false });
      });
    }, 300);

    return () => clearTimeout(handler);
  }, [query, router, searchParams]);

  return (
    <div className="catalog-results-search">
      <SystemIcon className="catalog-results-search__icon" name="search" size="xs" />
      <input
        aria-label="Поиск по банкам и вкладам"
        id="search-input"
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Банк или вклад"
        type="search"
        value={query}
      />
      {isPending ? (
        <span
          aria-label="Обновляем результаты"
          className="catalog-results-search__spinner"
          role="status"
        />
      ) : query.length > 0 ? (
        <button aria-label="Очистить поиск" onClick={() => setQuery("")} type="button">
          <SystemIcon name="close" size="xs" />
        </button>
      ) : null}
    </div>
  );
}
