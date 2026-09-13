"use client";

import { useState } from "react";

const managementOptions = [
  { icon: "plus", key: "replenishment", label: "Пополнение" },
  { icon: "minus", key: "partialWithdrawal", label: "Частичное снятие" },
  { icon: "percent", key: "capitalization", label: "Капитализация процентов" },
  { icon: "renew", key: "autoRenewal", label: "Автопродление" }
] as const;

type ManagementKey = (typeof managementOptions)[number]["key"];
type DepositFilterIconName = (typeof managementOptions)[number]["icon"] | "user-check";

function DepositFilterIcon({ name }: { name: DepositFilterIconName }) {
  if (name === "plus") {
    return <path d="M12 6v12M6 12h12" />;
  }

  if (name === "minus") {
    return <path d="M6 12h12" />;
  }

  if (name === "percent") {
    return (
      <>
        <path d="m6 18 12-12" />
        <circle cx="7.5" cy="7.5" r="1.5" />
        <circle cx="16.5" cy="16.5" r="1.5" />
      </>
    );
  }

  if (name === "renew") {
    return (
      <>
        <path d="M16.5 6.5A7 7 0 0 0 5 8.2" />
        <path d="M5 4.5v3.7h3.7" />
        <path d="M7.5 17.5A7 7 0 0 0 19 15.8" />
        <path d="M19 19.5v-3.7h-3.7" />
      </>
    );
  }

  return (
    <>
      <circle cx="12" cy="8" r="3" />
      <path d="M5.5 19a6.5 6.5 0 0 1 10.2-5.3M15.5 17.5l1.7 1.7 3.3-3.7" />
    </>
  );
}

function FilterButton({
  active,
  icon,
  label,
  onClick
}: {
  active: boolean;
  icon: DepositFilterIconName;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-pressed={active}
      className={`catalog-management-button${active ? " is-active" : ""}`}
      onClick={onClick}
      type="button"
    >
      <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
        <DepositFilterIcon name={icon} />
      </svg>
      {label}
    </button>
  );
}

export function DepositManagementFilters({
  initialValues
}: {
  initialValues: Record<ManagementKey, boolean>;
}) {
  const [selected, setSelected] = useState(initialValues);

  return (
    <fieldset aria-label="Управление вкладом" className="catalog-management-buttons">
      {managementOptions.map((option) => {
        const isActive = selected[option.key];

        return (
          <FilterButton
            active={isActive}
            icon={option.icon}
            key={option.key}
            onClick={() =>
              setSelected((current) => ({ ...current, [option.key]: !current[option.key] }))
            }
            label={option.label}
          />
        );
      })}
      {managementOptions.map((option) =>
        selected[option.key] ? (
          <input key={option.key} name={option.key} type="hidden" value="true" />
        ) : null
      )}
    </fieldset>
  );
}

export function DepositNonResidentFilter({ initialValue }: { initialValue: boolean }) {
  const [isActive, setIsActive] = useState(initialValue);

  return (
    <div className="catalog-non-resident-filter">
      <FilterButton
        active={isActive}
        icon="user-check"
        label="Доступно нерезидентам"
        onClick={() => setIsActive((current) => !current)}
      />
      {isActive ? <input name="nonResident" type="hidden" value="true" /> : null}
    </div>
  );
}
