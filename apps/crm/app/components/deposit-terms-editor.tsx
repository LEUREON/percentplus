"use client";

import { depositTermLabels, type DepositTerms } from "@bank-scanner/contracts/deposit-rate";

export function DepositTermsEditor({ value, onChange, savings }: {
  value: DepositTerms; onChange: (value: DepositTerms) => void; savings: boolean;
}) {
  const field = <K extends keyof DepositTerms>(key: K, next: DepositTerms[K]) => onChange({ ...value, [key]: next });
  const groups: { title: string; keys: (keyof typeof depositTermLabels)[] }[] = [
    { title: "Расчёт ставки", keys: ["followingRate", "indexFormula", "indexReview", "maximumInterestBalance", "calendarTerm"] },
    { title: "Клиент и условия повышенной ставки", keys: ["newMoney", "newCustomer", "spending", "subscription", "combination", "age", "regions"] },
    { title: "Пополнение, снятие и закрытие", keys: ["replenishmentWindow", "replenishmentMinimum", "withdrawalMinimumBalance", "renewal", "earlyClosure"] },
    { title: "Даты действия тарифа", keys: ["validFrom", "validTo"] }
  ];
  return <details className="catalog-advanced-fields" open={savings || value.rateModel !== "fixed"}>
    <summary>Особые правила и ограничения</summary>
    <p>Укажите только условия из тарифа банка. Пустое поле означает «не указано». Эти сведения появятся в подробной карточке сайта.</p>
    <div className="catalog-form-grid">
      <label>Модель ставки<select value={value.rateModel} onChange={e => field("rateModel", e.target.value as DepositTerms["rateModel"])}>
        <option value="fixed">Фиксированная ставка</option><option value="stepped">Меняется по периодам</option><option value="indexed">Привязана к индексу / ключевой ставке</option>
      </select></label>
      {savings && <label>На какой остаток начисляются проценты<select value={value.balanceBasis} onChange={e => field("balanceBasis", e.target.value as DepositTerms["balanceBasis"])}>
        <option value="unknown">Выберите механизм</option><option value="daily">Ежедневный остаток</option><option value="minimum_monthly">Минимальный за месяц</option><option value="average_monthly">Среднемесячный</option>
      </select></label>}
    </div>
    {value.rateModel === "stepped" && <div>
      <p>Периоды внутри одного договора, а не сроки разных вкладов. Для всех строк таблицы применяется один график. Доход без капитализации рассчитывается по периодам.</p>
      {value.periods.map((period, index) => <div className="catalog-form-grid" key={index}>
        <label>С дня<input type="number" min={1} value={period.fromDay || ""} onChange={e => field("periods", value.periods.map((p, i) => i === index ? { ...p, fromDay: Number(e.target.value) } : p))} /></label>
        <label>По день<input type="number" min={1} value={period.toDay || ""} onChange={e => field("periods", value.periods.map((p, i) => i === index ? { ...p, toDay: Number(e.target.value) } : p))} /></label>
        <label>Ставка периода, %<input type="number" min={0} max={100} step="0.0001" value={period.rate} onChange={e => field("periods", value.periods.map((p, i) => i === index ? { ...p, rate: Number(e.target.value) } : p))} /></label>
        <button type="button" className="secondary-button" onClick={() => field("periods", value.periods.filter((_, i) => i !== index))}>Удалить период</button>
      </div>)}
      <button type="button" className="secondary-button" disabled={value.periods.length >= 50} onClick={() => field("periods", [...value.periods, { fromDay: (value.periods.at(-1)?.toDay ?? 0) + 1, toDay: (value.periods.at(-1)?.toDay ?? 0) + 30, rate: 0 }])}>Добавить период</button>
    </div>}
    {groups.map(group => <details className="catalog-term-group" key={group.title} open={group.keys.some(key => Boolean(value[key]))}>
      <summary>{group.title}</summary>
      <div className="catalog-form-grid">{group.keys.map(key => {
        if (value.rateModel !== "indexed" && ["indexFormula", "indexReview"].includes(key)) return null;
        if (value.rateModel !== "stepped" && key === "followingRate") return null;
        return <label key={key}>{depositTermLabels[key]}{key === "validFrom" || key === "validTo"
          ? <input type="date" value={value[key]} onChange={e => field(key, e.target.value)} />
          : <textarea rows={2} maxLength={1000} value={value[key]} onChange={e => field(key, e.target.value)} />}</label>;
      })}</div>
    </details>)}
    <p>Для переменной ставки, месячного остатка, календарных сроков и сложной капитализации сайт покажет условия без обещания точного дохода. Даты тарифа — справочные; публикация и снятие с сайта пока выполняются вручную.</p>
  </details>;
}
