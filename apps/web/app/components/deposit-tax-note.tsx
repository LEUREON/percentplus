"use client";
import { useEffect, useState } from "react";
import { calculateDepositTaxEstimate } from "../../lib/deposit-tax";
import { taxPaymentYear, type DepositTaxPolicy } from "../../lib/deposit-tax-policy";
import { formatCurrency } from "../../lib/currency";

export function DepositTaxNote({
  income,
  currencyCode,
  nominalRate,
  fixedRate,
  days,
  openingDate,
  frequency
}: {
  income: number | null;
  currencyCode: string;
  nominalRate: number | null;
  fixedRate: boolean;
  days: number;
  openingDate: string;
  frequency: string;
}) {
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const year = taxPaymentYear(openingDate || today, days, frequency);
  const [policy, setPolicy] = useState<DepositTaxPolicy | null>(null);
  const eligible =
    income !== null && income > 0 && currencyCode === "RUB" && year !== null && year >= 2025;
  useEffect(() => {
    if (!eligible || year === null) return;
    const abort = new AbortController();
    fetch(`/api/deposit-tax-policy?year=${year}`, { signal: abort.signal })
      .then(async (response) =>
        response.ok ? (response.json() as Promise<DepositTaxPolicy>) : null
      )
      .then((data) => {
        if (!abort.signal.aborted) setPolicy(data);
      })
      .catch(() => {});
    return () => abort.abort();
  }, [eligible, year]);
  if (income === null || income <= 0 || (fixedRate && nominalRate !== null && nominalRate <= 1))
    return null;
  if (!eligible || !policy || policy.taxYear !== year || policy.taxFreeLimit === null) {
    return (
      <p className="deposit-tax-unavailable">
        Налог зависит от года выплаты и доходов по другим вкладам. Точную сумму определит ФНС.
      </p>
    );
  }
  const estimate = calculateDepositTaxEstimate({
    currencyCode,
    interestIncome: income,
    nominalRate: fixedRate ? (nominalRate ?? 100) : 100,
    taxFreeLimit: policy.taxFreeLimit
  });
  if (estimate.tax <= 0) return null;
  return (
    <div className="deposit-simple-result-total deposit-simple-result-tax">
      <span>Налог, ориентировочно</span>
      <strong>≈ {formatCurrency(estimate.tax, "RUB")}</strong>
      <small>Доход после налога: ≈ {formatCurrency(income - estimate.tax, "RUB")}</small>
      <details className="deposit-tax-assumptions">
        <summary>Как рассчитан налог</summary>
        <p>
          Оценка для налогового резидента РФ по этому продукту за {year} год, без других вкладов и
          доходов. Необлагаемый доход — {formatCurrency(policy.taxFreeLimit, "RUB")}
          {policy.isFinal
            ? "."
            : ` по известным ставкам ЦБ за ${policy.referenceYear} год; окончательный лимит ${year} года ещё неизвестен.`}{" "}
          Налог уплачивается отдельно и не удерживается из показанной выплаты банка.
        </p>
        <a
          href="https://www.nalog.gov.ru/rn62/news/activities_fts/16639281/"
          target="_blank"
          rel="noreferrer"
        >
          Правила ФНС
        </a>
      </details>
    </div>
  );
}
