"use client";

import { useMemo, useState } from "react";
import { matchesBankSearch } from "../../lib/bank-aliases";
import { BankMark } from "./bank-mark";
import { SystemIcon } from "./system-icon";
import { useDepositFilterInsight } from "./deposit-filter-insights";
import { depositResultCountLabel } from "../../lib/deposit-result-view";

export interface FinderBank {
  logoUrl: string | null;
  name: string;
  publicId: string;
  shortName: string | null;
  slug: string;
}

export function DepositFilterBanks({
  banks,
  selected,
  counts,
  onChange
}: {
  banks: FinderBank[];
  selected: string[];
  counts: Map<string, number>;
  onChange: (banks: string[]) => void;
}) {
  const { computing, resultView } = useDepositFilterInsight();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(50);
  const visibleBanks = useMemo(
    () => banks.filter((bank) => !query.trim() || matchesBankSearch(bank, query)),
    [banks, query]
  );
  return (
    <section className="deposit-filter-bank-section" aria-labelledby="filter-bank-title">
      <div className="deposit-filter-section-heading">
        <h3 id="filter-bank-title">В каких банках искать</h3>
        <p>Можно выбрать несколько. Если не выбирать — покажем все банки.</p>
      </div>
      <label className="deposit-filter-search">
        <SystemIcon name="search" size="xs" />
        <input
          type="search"
          aria-label="Найти банк"
          placeholder="Название банка"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setLimit(50);
          }}
        />
      </label>
      <div className="deposit-filter-bank-list">
        {visibleBanks.slice(0, limit).map((bank) => {
          const checked = selected.includes(bank.slug);
          const count = counts.get(bank.slug) ?? 0;
          return (
            <label className="deposit-filter-option deposit-filter-bank" key={bank.publicId}>
              <input
                type="checkbox"
                aria-label={bank.name}
                checked={checked}
                onChange={() =>
                  onChange(
                    checked
                      ? selected.filter((slug) => slug !== bank.slug)
                      : [...selected, bank.slug]
                  )
                }
              />
              <span className="deposit-filter-option__check" aria-hidden="true">
                {checked && <SystemIcon name="check" size="xs" />}
              </span>
              <BankMark
                className="deposit-filter-bank__logo"
                logoUrl={bank.logoUrl}
                name={bank.shortName ?? bank.name}
              />
              <span className="deposit-filter-option__copy">
                <span>{bank.name}</span>
              </span>
              <small
                className="deposit-filter-bank__count"
                aria-label={
                  computing
                    ? "Считаем предложения"
                    : `${count} ${depositResultCountLabel(count, resultView)}`
                }
              >
                {computing ? "…" : count}
              </small>
            </label>
          );
        })}
        {!visibleBanks.length && (
          <div className="deposit-filter-empty" role="status">
            <p>
              {banks.length ? "Такой банк не найден" : "Для этой суммы и срока банков пока нет"}
            </p>
            {query && (
              <button type="button" onClick={() => setQuery("")}>
                Очистить поиск
              </button>
            )}
          </div>
        )}
      </div>
      {visibleBanks.length > limit && (
        <button
          className="deposit-filter-text-button"
          type="button"
          onClick={() => setLimit((current) => current + 50)}
        >
          Показать ещё банки ({visibleBanks.length - limit})
        </button>
      )}
      {selected.length > 0 && (
        <button className="deposit-filter-text-button" type="button" onClick={() => onChange([])}>
          Снять выбор банков
        </button>
      )}
    </section>
  );
}
