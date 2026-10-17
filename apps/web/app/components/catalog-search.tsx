"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition, useRef } from "react";

import { SystemIcon } from "./system-icon";
import { clearDepositModalParameters } from "../../lib/deposit-filter-navigation";
import {
  readDepositNavigation,
  stageDepositNavigation,
  commitDepositNavigation,
  DEPOSIT_NAVIGATION_COMMIT
} from "../../lib/deposit-navigation-state";

export function CatalogSearch({ defaultValue }: { defaultValue: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState(defaultValue);
  const [isPending, startTransition] = useTransition();

  const searchParamsQ = searchParams.get("q") ?? "";
  const lastPushedQ = useRef(defaultValue);

  function changeQuery(value: string) {
    setQuery(value);
    const params = readDepositNavigation();
    if (value.trim()) params.set("q", value.trim());
    else params.delete("q");
    params.delete("p");
    params.delete("cursor");
    stageDepositNavigation(params);
  }

  useEffect(() => {
    if (searchParamsQ !== lastPushedQ.current) {
      if ((readDepositNavigation().get("q") ?? "") !== searchParamsQ) return;
      setQuery(searchParamsQ);
      lastPushedQ.current = searchParamsQ;
    }
  }, [searchParamsQ]);

  useEffect(() => {
    const trimmedQuery = query.trim();
    if (trimmedQuery === lastPushedQ.current) return;

    const handler = setTimeout(() => {
      lastPushedQ.current = trimmedQuery;
      const params = clearDepositModalParameters(readDepositNavigation());
      if (trimmedQuery) {
        params.set("q", trimmedQuery);
      } else {
        params.delete("q");
      }

      params.delete("p");

      commitDepositNavigation(params);
      startTransition(() => {
        router.push(`?${params.toString()}#banks`, { scroll: false });
      });
    }, 300);

    const cancel = () => clearTimeout(handler);
    window.addEventListener(DEPOSIT_NAVIGATION_COMMIT, cancel);
    return () => {
      cancel();
      window.removeEventListener(DEPOSIT_NAVIGATION_COMMIT, cancel);
    };
  }, [query, router, searchParams]);

  return (
    <div className="catalog-results-search">
      <SystemIcon className="catalog-results-search__icon" name="search" size="xs" />
      <input
        aria-label="Поиск по банкам и вкладам"
        id="search-input"
        onChange={(event) => changeQuery(event.target.value)}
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
        <button aria-label="Очистить поиск" onClick={() => changeQuery("")} type="button">
          <SystemIcon name="close" size="xs" />
        </button>
      ) : null}
    </div>
  );
}
