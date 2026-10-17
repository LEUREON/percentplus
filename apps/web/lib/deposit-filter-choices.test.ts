import { describe, expect, it } from "vitest";
import type { DepositFacetCatalog } from "./deposit-facets";
import {
  DEPOSIT_FILTER_CHOICES,
  availableFilterChoices,
  filterChoiceSelected,
  selectedFilterChoices,
  toggleFilterChoice
} from "./deposit-filter-choices";

const catalog: DepositFacetCatalog = {
  entries: [],
  options: [
    { id: "payment:monthly", group: "payment", label: "Ежемесячно" },
    { id: "payment:calendar_monthly", group: "payment", label: "За календарный месяц" },
    { id: "management:replenishment", group: "management", label: "Пополнение" },
    { id: "condition:покупки", group: "condition", label: "Покупки" }
  ]
};
const monthly = DEPOSIT_FILTER_CHOICES.find((choice) => choice.id === "monthly")!;

describe("public deposit filter vocabulary", () => {
  it("combines both monthly schedules and removes both in one action without changing other filters", () => {
    const selected = toggleFilterChoice(monthly, ["management:replenishment"]);
    expect(selected).toEqual([
      "management:replenishment",
      "payment:monthly",
      "payment:calendar_monthly"
    ]);
    expect(filterChoiceSelected(monthly, ["payment:calendar_monthly"])).toBe(true);
    expect(toggleFilterChoice(monthly, selected)).toEqual(["management:replenishment"]);
    expect(toggleFilterChoice(monthly, ["payment:calendar_monthly"])).toEqual([]);
  });

  it("does not grow the interface with arbitrary bank descriptions and hides absent choices", () => {
    const manyConditions: DepositFacetCatalog = {
      ...catalog,
      options: [
        ...catalog.options,
        ...Array.from({ length: 500 }, (_, index) => ({
          id: `condition:${index}`,
          group: "condition" as const,
          label: `Условие банка ${index}`
        }))
      ]
    };
    expect(availableFilterChoices(manyConditions).map((choice) => choice.id)).toEqual([
      "replenishment",
      "monthly"
    ]);
    expect(availableFilterChoices(catalog, ["rate:fixed"]).map((choice) => choice.id)).toContain(
      "fixed"
    );
  });

  it("keeps old and unknown conditions visible and removable, with one chip for monthly schedules", () => {
    const selected = selectedFilterChoices(
      [
        "payment:monthly",
        "payment:calendar_monthly",
        "condition:покупки",
        "condition:удалено",
        "unknown:filter"
      ],
      catalog
    );
    expect(selected).toEqual([
      {
        id: "monthly",
        ids: ["payment:monthly", "payment:calendar_monthly"],
        label: "Выплата каждый месяц"
      },
      { id: "condition:покупки", ids: ["condition:покупки"], label: "Покупки" },
      { id: "condition:удалено", ids: ["condition:удалено"], label: "удалено" },
      { id: "unknown:filter", ids: ["unknown:filter"], label: "Недоступный фильтр" }
    ]);
  });
});
