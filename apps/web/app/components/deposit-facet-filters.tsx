"use client";
import { useId } from "react";
import type { DepositFacetCatalog } from "../../lib/deposit-facets";
import {
  availableFilterChoices,
  filterChoiceMode,
  setFilterChoiceMode
} from "../../lib/deposit-filter-choices";
import { SystemIcon } from "./system-icon";
import { useDepositFilterInsight } from "./deposit-filter-insights";
import { depositResultCountLabel } from "../../lib/deposit-result-view";
export function DepositFacetFilters({
  catalog,
  selected,
  onChange,
  choices,
  title,
  description,
  query = ""
}: {
  catalog: DepositFacetCatalog;
  selected: string[];
  onChange: (ids: string[]) => void;
  choices: string[];
  title: string;
  description?: string;
  query?: string;
}) {
  const titleId = useId();
  const { insight, computing, resultView } = useDepositFilterInsight();
  const available = availableFilterChoices(catalog, selected);
  const search = query.toLocaleLowerCase("ru").trim();
  const options = choices.flatMap((id) =>
    available.filter(
      (choice) =>
        choice.id === id &&
        (!search ||
          `${choice.label} ${choice.description}`.toLocaleLowerCase("ru").includes(search))
    )
  );
  if (!options.length)
    return search ? (
      <p className="deposit-filter-empty" role="status">
        Параметры не найдены. Попробуйте другое слово.
      </p>
    ) : null;
  return (
    <fieldset className="deposit-filter-group" aria-labelledby={titleId}>
      <legend id={titleId}>{title}</legend>
      {description && <p className="deposit-filter-group__description">{description}</p>}
      <div className="deposit-filter-options">
        {options.map((choice) => {
          const mode = filterChoiceMode(choice, selected),
            profile = choice.ids[0]?.startsWith("client:") || choice.id === "nonResident";
          const count = insight?.choiceCounts[choice.id]?.[mode === "no" ? "no" : "yes"];
          const copy = (
            <span className="deposit-filter-option__copy">
              <span>{choice.label}</span>
              <small>{choice.description}</small>
            </span>
          );
          const total = (
            <small
              className="deposit-filter-option__count"
              title={
                count === undefined
                  ? "Считаем предложения"
                  : `${count} ${depositResultCountLabel(count, resultView)} с этим условием и остальными выбранными параметрами`
              }
            >
              {computing ? "…" : (count ?? "—")}
            </small>
          );
          return profile && mode !== "no" ? (
            <label className="deposit-filter-option" key={choice.id}>
              <input
                type="checkbox"
                aria-label={choice.label}
                checked={mode === "yes"}
                onChange={() =>
                  onChange(setFilterChoiceMode(choice, selected, mode === "yes" ? "any" : "yes"))
                }
              />
              <span className="deposit-filter-option__check" aria-hidden="true">
                {mode === "yes" && <SystemIcon name="check" size="xs" />}
              </span>
              {copy}
              {total}
            </label>
          ) : (
            <div className="deposit-filter-option deposit-filter-option--segmented" key={choice.id}>
              {copy}
              <div className="deposit-filter-tristate" role="group" aria-label={choice.label}>
                {(
                  [
                    ["any", "Неважно"],
                    ["yes", "Да"],
                    ["no", "Нет"]
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={mode === value}
                    onClick={() => onChange(setFilterChoiceMode(choice, selected, value))}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {total}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
