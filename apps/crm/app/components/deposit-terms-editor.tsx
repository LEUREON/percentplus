"use client";

import { Fragment } from "react";
import { depositTermLabels, depositTermBooleanLabels, type DepositTerms } from "@bank-scanner/contracts/deposit-rate";
import { CrmSelect } from "./crm-select";

export function DepositTermsEditor({ value, onChange, savings }: {
  value: DepositTerms; onChange: (value: DepositTerms) => void; savings: boolean;
}) {
  const field = <K extends keyof DepositTerms>(key: K, next: DepositTerms[K]) => onChange({ ...value, [key]: next });
  const groups: { title: string; keys: (keyof typeof depositTermLabels)[] }[] = [
    { title: "Условия повышенной ставки", keys: ["newMoney", "newCustomer", "spending", "subscription", "combination"] },
    { title: "Пополнение, снятие и продление", keys: ["replenishmentWindow", "replenishmentMinimum", "withdrawalMinimumBalance", "renewal", "earlyClosure"] },
    { title: "Дополнительно", keys: ["maximumInterestBalance", "calendarTerm", "age", "regions", "validFrom", "validTo"] }
  ];
  return <>
    <div className="catalog-form-grid">
      <label>Модель ставки
        <CrmSelect
          block
          value={value.rateModel}
          onChange={e => field("rateModel", e.target.value as DepositTerms["rateModel"])}
        >
          <option value="fixed">Фиксированная ставка</option>
          <option value="stepped">Меняется по периодам</option>
          <option value="indexed">Привязана к индексу / ключевой ставке</option>
        </CrmSelect>
      </label>
      {savings && (
        <label>Начисление процентов на остаток
          <CrmSelect
            block
            value={value.balanceBasis}
            onChange={e => field("balanceBasis", e.target.value as DepositTerms["balanceBasis"])}
          >
            <option value="unknown">Выберите механизм</option>
            <option value="daily">Ежедневный остаток</option>
            <option value="minimum_monthly">Минимальный за месяц</option>
            <option value="average_monthly">Среднемесячный</option>
          </CrmSelect>
        </label>
      )}
    </div>
    {value.rateModel === "indexed" && <div className="catalog-form-grid">
      <label>{depositTermLabels["indexFormula"]}<textarea rows={2} maxLength={1000} value={value["indexFormula"] || ""} onChange={e => field("indexFormula", e.target.value)} /></label>
      <label>{depositTermLabels["indexReview"]}<textarea rows={2} maxLength={1000} value={value["indexReview"] || ""} onChange={e => field("indexReview", e.target.value)} /></label>
    </div>}
    {value.rateModel === "stepped" && <div>
      <p>Периоды внутри одного договора, а не сроки разных вкладов. Для всех строк таблицы применяется один график. Доход без капитализации рассчитывается по периодам.</p>
      {value.periods.map((period, index) => <div className="catalog-form-grid" key={index}>
        <label>С дня<input type="number" min={1} value={period.fromDay || ""} onChange={e => field("periods", value.periods.map((p, i) => i === index ? { ...p, fromDay: Number(e.target.value) } : p))} /></label>
        <label>По день<input type="number" min={1} value={period.toDay || ""} onChange={e => field("periods", value.periods.map((p, i) => i === index ? { ...p, toDay: Number(e.target.value) } : p))} /></label>
        <label>Ставка периода, %<input type="number" min={0} max={100} step="0.0001" value={period.rate} onChange={e => field("periods", value.periods.map((p, i) => i === index ? { ...p, rate: Number(e.target.value) } : p))} /></label>
        <button type="button" className="secondary-button" onClick={() => field("periods", value.periods.filter((_, i) => i !== index))}>Удалить период</button>
      </div>)}
      <button type="button" className="secondary-button" disabled={value.periods.length >= 50} onClick={() => field("periods", [...value.periods, { fromDay: (value.periods.at(-1)?.toDay ?? 0) + 1, toDay: (value.periods.at(-1)?.toDay ?? 0) + 30, rate: 0 }])}>Добавить период</button>
      <div className="catalog-form-grid">
        <label>Ставка после истечения всех периодов, % годовых<textarea rows={2} maxLength={1000} value={value["followingRate"] || ""} onChange={e => field("followingRate", e.target.value)} /></label>
      </div>
    </div>}
    <details className="catalog-advanced-fields" open={groups.some(group => group.keys.some(key => Boolean(value[key])))}>
      <summary>Дополнительные условия</summary>
      <p>Укажите только условия из тарифа банка. Пустое поле означает «не указано». Эти сведения появятся в подробной карточке сайта.</p>
      {groups.map(group => <details className="catalog-term-group" key={group.title} open={group.keys.some(key => Boolean(value[key]))}>
        <summary>{group.title}</summary>
        <div className="catalog-form-grid">{group.keys.map(key => {
          if (key === "subscription" || key === "spending" || key === "newMoney" || key === "newCustomer") {
            const boolKey = `requires${key.charAt(0).toUpperCase()}${key.slice(1)}` as keyof typeof depositTermBooleanLabels;
            return <Fragment key={key}>
              <label className="checkbox-label" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <input type="checkbox" checked={Boolean(value[boolKey])} onChange={e => field(boolKey, e.target.checked as any)} />
                {depositTermBooleanLabels[boolKey]}
              </label>
              {value[boolKey] && (
                <label>Подробности:
                  <textarea rows={2} maxLength={1000} value={value[key] || ""} onChange={e => field(key, e.target.value)} />
                </label>
              )}
            </Fragment>;
          }
          return <label key={key}>{depositTermLabels[key]}{key === "validFrom" || key === "validTo"
            ? <input type="date" value={value[key] || ""} onChange={e => field(key, e.target.value)} />
            : <textarea rows={2} maxLength={1000} value={value[key] || ""} onChange={e => field(key, e.target.value)} />}</label>;
        })}</div>
      </details>)}
      <p>Для переменной ставки, месячного остатка, календарных сроков и сложной капитализации сайт покажет условия без обещания точного дохода. Даты тарифа — справочные; публикация и снятие с сайта пока выполняются вручную.</p>
    </details>
  </>;
}
