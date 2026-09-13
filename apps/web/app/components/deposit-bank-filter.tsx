"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { BankMark } from "./bank-mark";
import { CheckIcon } from "./check-icon";
import { matchesBankSearch } from "../../lib/bank-aliases";

export interface DepositBankFilterOption {
  name: string;
  logoUrl: string | null;
  publicId: string;
  shortName: string | null;
  slug: string;
}

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase("ru-RU");
}

function SearchIcon() {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 20 20">
      <circle cx="8.5" cy="8.5" r="5.5" />
      <path d="m13 13 4 4" />
    </svg>
  );
}

interface ScrollIndicatorState {
  offset: number;
  thumbHeight: number;
  trackHeight: number;
  trackTop: number;
  visible: boolean;
}

const emptyScrollIndicator: ScrollIndicatorState = {
  offset: 0,
  thumbHeight: 0,
  trackHeight: 0,
  trackTop: 0,
  visible: false
};

export function DepositBankFilter({
  banks,
  selectedSlugs
}: {
  banks: DepositBankFilterOption[];
  selectedSlugs: string[];
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(() => new Set(selectedSlugs));
  const [scrollIndicator, setScrollIndicator] = useState<ScrollIndicatorState>(emptyScrollIndicator);
  const listRef = useRef<HTMLDivElement>(null);
  const matchingBanks = useMemo(() => {
    const trimmed = query.trim();
    if (trimmed.length === 0) return banks;
    return banks.filter((bank) => matchesBankSearch(bank, trimmed));
  }, [banks, query]);

  function toggle(slug: string, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(slug);
      else next.delete(slug);
      return next;
    });
  }

  function syncScrollIndicator(element = listRef.current) {
    if (element === null) return;

    const trackHeight = element.clientHeight;
    const maxScroll = element.scrollHeight - trackHeight;

    if (maxScroll <= 0 || trackHeight === 0) {
      setScrollIndicator(emptyScrollIndicator);
      return;
    }

    const thumbHeight = Math.max(28, Math.round((trackHeight * trackHeight) / element.scrollHeight));
    const offset = Math.round((element.scrollTop / maxScroll) * (trackHeight - thumbHeight));

    setScrollIndicator({
      offset,
      thumbHeight,
      trackHeight,
      trackTop: element.offsetTop,
      visible: true
    });
  }

  useEffect(() => {
    const element = listRef.current;
    if (element === null) return;

    syncScrollIndicator(element);
    const observer = new ResizeObserver(() => syncScrollIndicator(element));
    observer.observe(element);

    return () => observer.disconnect();
  }, [matchingBanks.length]);

  return (
    <div className="deposit-bank-filter">
      {[...selected].map((slug) => (
        <input key={slug} name="bank" type="hidden" value={slug} />
      ))}
      <label className="deposit-bank-filter__search">
        <SearchIcon />
        <input
          aria-label="Поиск банка"
          autoComplete="off"
          onChange={(event) => {
            setQuery(event.target.value);
          }}
          placeholder="Название банка"
          type="search"
          value={query}
        />
      </label>
      <div
        aria-label="Выбор банков"
        className="deposit-bank-filter__list"
        onScroll={(event) => syncScrollIndicator(event.currentTarget)}
        ref={listRef}
        role="group"
      >
        {matchingBanks.map((bank) => (
          <label key={bank.publicId}>
            <input
              checked={selected.has(bank.slug)}
              onChange={(event) => toggle(bank.slug, event.target.checked)}
              type="checkbox"
            />
            <span aria-hidden="true">
              <CheckIcon />
            </span>
            <BankMark
              className="deposit-bank-filter__bank-mark"
              logoUrl={bank.logoUrl}
              name={bank.shortName ?? bank.name}
            />
            <span>{bank.shortName ?? bank.name}</span>
          </label>
        ))}
        {matchingBanks.length === 0 ? (
          <p className="deposit-bank-filter__empty">Банк с таким названием не найден.</p>
        ) : null}
      </div>
      {scrollIndicator.visible ? (
        <span
          aria-hidden="true"
          className="deposit-bank-filter__scroll-indicator"
          style={{ height: scrollIndicator.trackHeight, top: scrollIndicator.trackTop }}
        >
          <span
            style={{
              height: scrollIndicator.thumbHeight,
              transform: `translateY(${scrollIndicator.offset}px)`
            }}
          />
        </span>
      ) : null}
    </div>
  );
}
