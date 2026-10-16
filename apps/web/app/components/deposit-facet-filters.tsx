"use client";

import { useMemo, useState } from "react";
import {
  FACET_GROUPS,
  countDepositFacets,
  facetLabel,
  normalizeFacetText,
  type DepositFacetCatalog,
  type FacetSelection
} from "../../lib/deposit-facets";
import { SystemIcon } from "./system-icon";

export function DepositFacetFilters({
  catalog,
  selection,
  onChange
}: {
  catalog: DepositFacetCatalog;
  selection: FacetSelection;
  onChange: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const counts = useMemo(() => countDepositFacets(catalog, selection), [catalog, selection]);
  const search = normalizeFacetText(query);
  const options = catalog.options.filter(
    (option) =>
      !search ||
      normalizeFacetText(
        `${option.label} ${FACET_GROUPS.find((g) => g.id === option.group)?.label}`
      ).includes(search)
  );
  function toggle(id: string) {
    onChange(
      selection.ids.includes(id)
        ? selection.ids.filter((value) => value !== id)
        : [...selection.ids, id]
    );
  }
  return (
    <div className="deposit-facets">
      <label className="deposit-finder-bank-search deposit-facet-search">
        <SystemIcon name="search" size="xs" />
        <input
          aria-label="Найти условие"
          placeholder="Найти условие: выплата, пополнение…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <p className="deposit-facet-hint">
        Условия из доступных предложений. Число рядом — подходящие варианты ставок.
      </p>
      {selection.ids.length > 0 && (
        <div className="deposit-facet-selection" aria-label="Выбранные условия">
          {selection.ids.map((id) => {
            const label =
              catalog.options.find((option) => option.id === id)?.label ?? facetLabel(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => toggle(id)}
                aria-label={`Снять условие «${label}»`}
              >
                {label}
                <SystemIcon name="close" size="xs" />
              </button>
            );
          })}
        </div>
      )}
      {FACET_GROUPS.map((group, index) => {
        const groupOptions = options.filter((option) => option.group === group.id);
        if (!groupOptions.length) return null;
        const selectedCount = selection.ids.filter((id) => id.startsWith(`${group.id}:`)).length;
        return (
          <details
            className="deposit-facet-group"
            key={group.id}
            open={index < 3 || !!search || selectedCount > 0}
          >
            <summary>
              <span>
                {group.label}
                {selectedCount > 0 && <b>{selectedCount}</b>}
              </span>
              <SystemIcon name="chevronDown" size="xs" />
            </summary>
            <p className="deposit-facet-hint">
              {group.mode === "any"
                ? "Подойдёт любой из выбранных вариантов"
                : "Должны выполняться все выбранные условия"}
            </p>
            <div className="deposit-finder-option-grid">
              {groupOptions.map((option) => {
                const selected = selection.ids.includes(option.id);
                const count = counts.get(option.id) ?? 0;
                return (
                  <button
                    key={option.id}
                    className="deposit-facet-option"
                    type="button"
                    aria-pressed={selected}
                    disabled={!selected && count === 0}
                    data-selected={selected}
                    onClick={() => toggle(option.id)}
                  >
                    <span className="deposit-finder-check" aria-hidden="true">
                      {selected && <SystemIcon name="check" size="xs" />}
                    </span>
                    <span>{option.label}</span>
                    <small aria-label={`${count} вариантов`}>{count}</small>
                  </button>
                );
              })}
            </div>
          </details>
        );
      })}
      {!options.length && (
        <p className="deposit-facet-hint" role="status">
          {search
            ? "Условия не найдены. Попробуйте другое название."
            : "Для выбранной суммы и срока дополнительных условий пока нет."}
        </p>
      )}
    </div>
  );
}
