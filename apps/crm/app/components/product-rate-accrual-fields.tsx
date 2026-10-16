"use client";
import type {
  ProductAccrualRules,
  ProductInterestPayment
} from "@bank-scanner/contracts/product-editor";
export function ProductRateAccrualFields({
  value,
  number,
  payment,
  onPaymentChange,
  onChange
}: {
  value: ProductAccrualRules;
  number: number;
  payment: Pick<ProductInterestPayment, "frequency" | "frequencyDescription">;
  onPaymentChange: (
    value: Pick<ProductInterestPayment, "frequency" | "frequencyDescription">,
    rules?: ProductAccrualRules
  ) => void;
  onChange: (
    value: ProductAccrualRules,
    payment?: Pick<ProductInterestPayment, "frequency" | "frequencyDescription">
  ) => void;
}) {
  return (
    <div className="rate-accrual">
      <div className="rate-accrual-primary">
        <label className="rate-accrual-balance">
          Способ начисления процентов
          <select
            aria-label={`Остаток для начисления — строка ${number}`}
            value={value.balance}
            onChange={(e) =>
              onChange(
                {
                  ...value,
                  balance: e.target.value as ProductAccrualRules["balance"]
                },
                e.target.value === "principal"
                  ? { frequency: "at_maturity", frequencyDescription: payment.frequencyDescription }
                  : undefined
              )
            }
          >
            <option value="daily">Ежедневный остаток</option>
            <option value="minimum_monthly">Минимальный остаток за месяц</option>
            <option value="principal">В конце срока</option>
          </select>
        </label>
        <div className="rate-payment-schedule">
          <label className="rate-accrual-balance">
            Когда выплачиваются проценты
            <select
              aria-label={`Когда выплачиваются проценты — строка ${number}`}
              value={payment.frequency}
              onChange={(event) =>
                onPaymentChange(
                  {
                    frequency: event.target.value as ProductInterestPayment["frequency"],
                    frequencyDescription: payment.frequencyDescription
                  },
                  value.balance === "principal" && event.target.value !== "at_maturity"
                    ? { ...value, balance: "daily" }
                    : undefined
                )
              }
            >
              <option value="">Выберите периодичность</option>
              <option value="at_maturity">В конце срока</option>
              <option value="monthly">Ежемесячно</option>
              <option value="calendar_monthly">За календарный месяц</option>
              <option value="quarterly">Ежеквартально</option>
              <option value="annually">Ежегодно</option>
              <option value="daily">Ежедневно</option>
              <option value="custom">Свой вариант</option>
            </select>
          </label>
          <label className="rate-accrual-balance rate-payment-note">
            {payment.frequency === "custom"
              ? "Описание выплаты"
              : "Уточнение выплаты (необязательно)"}
            <textarea
              rows={2}
              maxLength={4000}
              aria-label={`Уточнение выплаты — строка ${number}`}
              value={payment.frequencyDescription}
              onChange={(event) =>
                onPaymentChange({
                  frequency: payment.frequency,
                  frequencyDescription: event.target.value
                })
              }
              placeholder="Например, в последний день месяца"
            />
          </label>
        </div>
      </div>
      <details className="rate-accrual-options">
        <summary>Дополнительные правила расчёта</summary>
        <div className="rate-accrual-fields">
          <label>
            Дней в году
            <select
              value={value.dayCount}
              onChange={(e) =>
                onChange({
                  ...value,
                  dayCount: e.target.value as ProductAccrualRules["dayCount"]
                })
              }
            >
              <option value="365">365</option>
              <option value="actual">365 / 366 по календарю</option>
            </select>
          </label>
          <label>
            Начало начисления
            <select
              value={value.start}
              onChange={(e) =>
                onChange({
                  ...value,
                  start: e.target.value as ProductAccrualRules["start"]
                })
              }
            >
              <option value="opening">С даты открытия</option>
              <option value="next_day">Со следующего дня</option>
            </select>
          </label>
          <label>
            Капитализация по месяцам
            <select
              value={value.capitalizationTiming}
              onChange={(e) =>
                onChange({
                  ...value,
                  capitalizationTiming: e.target
                    .value as ProductAccrualRules["capitalizationTiming"]
                })
              }
            >
              <option value="anniversary">В дату открытия</option>
              <option value="month_end">В конце календарного периода</option>
            </select>
          </label>
          {value.balance === "minimum_monthly" && (
            <label>
              Неполный месяц открытия
              <select
                value={value.openingMonth}
                onChange={(e) =>
                  onChange({
                    ...value,
                    openingMonth: e.target.value as ProductAccrualRules["openingMonth"]
                  })
                }
              >
                <option value="partial">Начислять за дни после открытия</option>
                <option value="full_only">Начислять со следующего месяца</option>
              </select>
            </label>
          )}
        </div>
        <p className="rate-cell-note">
          Доходность рассчитывается при неизменной сумме, без пополнений и снятий.
        </p>
      </details>
    </div>
  );
}
