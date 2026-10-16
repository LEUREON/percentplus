"use client";
import { useEffect, useId, useRef } from "react";
import type {
  AiAuditComparison,
  AiAuditRunRecord,
  AiAuditVerdict,
  DepositAiConfig
} from "@bank-scanner/contracts/ai-rate-auditor";
import { canApplyComparison } from "../lib/ai-rate-application";
import { AiConditionReport } from "./ai-condition-report";
import {
  rateReportSummary,
  formatAuditTime as time,
  auditResultName as resultName,
  downloadAuditReport as download,
  conditionReviewNeedsAttention
} from "../lib/ai-rate-report";
const number = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 4 });
const percent = (value: unknown) => (typeof value === "number" ? `${number.format(value)}%` : "—");
const comparedValue = (comparison: AiAuditComparison, value: unknown) =>
  comparison.kind === "cbr_offset" && typeof value === "number"
    ? `ЦБ ${value < 0 ? "−" : "+"} ${number.format(Math.abs(value))} п.п.`
    : percent(value);
function comparisonName(c: AiAuditComparison) {
  if (c.application) return "Применено";
  if (c.applicationError) return "Не применено";
  return c.status === "matched"
    ? "Без изменений"
    : c.status === "mismatch"
      ? "Изменилась"
      : "Не подтверждена";
}
function RateReport({
  verdict,
  onApply,
  busy,
  canApply
}: {
  verdict: AiAuditVerdict;
  onApply: (c: AiAuditComparison) => void;
  busy: boolean;
  canApply: boolean;
}) {
  return (
    <div className="air-report">
      <p className="air-report-summary">{verdict.summary}</p>
      {verdict.scope !== "rates_only" && (
        <p className="air-notice">
          Старый отчёт содержит проверку других полей. Запустите новую проверку — применить его
          изменения нельзя.
        </p>
      )}
      {verdict.error && <p className="air-error">{verdict.error}</p>}
      <div className="air-table-scroll">
        <table className="air-comparisons">
          <caption className="air-table-caption">Сравнение ставок</caption>
          <thead>
            <tr>
              <th>Строка ставки</th>
              <th>В карточке</th>
              <th>В источнике</th>
              <th>Результат и причина</th>
              <th>Действие</th>
            </tr>
          </thead>
          <tbody>
            {(verdict.comparisons ?? [])
              .filter((c) => c.unit === "percent")
              .map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.label}</strong>
                    <details>
                      <summary>Сопоставление и цитата</summary>
                      <p>{c.explanation}</p>
                      <blockquote>{c.sourceQuote || "Цитата отсутствует"}</blockquote>
                      {c.cbrFormulaEvidence && (
                        <>
                          <small>
                            Формула фиксированного значения: {c.cbrFormulaEvidence.sourceId}
                          </small>
                          <blockquote>{c.cbrFormulaEvidence.sourceQuote}</blockquote>
                        </>
                      )}
                      <small>
                        Источник: {c.sourceId ?? "не подтверждён"} · Уверенность:{" "}
                        {c.confidence === "high"
                          ? "высокая"
                          : c.confidence === "medium"
                            ? "средняя"
                            : "низкая"}
                      </small>
                      <pre>{formatContext(c.context)}</pre>
                    </details>
                  </td>
                  <td>{comparedValue(c, c.before)}</td>
                  <td>{comparedValue(c, c.after)}</td>
                  <td>
                    <span className={`air-status is-${c.application ? "applied" : c.status}`}>
                      {comparisonName(c)}
                    </span>
                    {c.application ? (
                      <p>
                        {time(c.application.appliedAt)} · {c.application.appliedBy}
                      </p>
                    ) : (
                      <p>
                        {c.notAppliedReason ||
                          (c.status === "matched"
                            ? "Верная ставка оставлена без изменений"
                            : c.explanation)}
                      </p>
                    )}
                  </td>
                  <td>
                    {verdict.scope === "rates_only" &&
                    !verdict.error &&
                    verdict.status !== "error" &&
                    canApplyComparison(c) &&
                    canApply &&
                    !c.application ? (
                      <button disabled={busy} onClick={() => onApply(c)}>
                        {c.kind === "cbr_offset" ? "Применить надбавку" : "Применить ставку"}
                      </button>
                    ) : (
                      <span className="air-muted">
                        {c.application
                          ? "Опубликована"
                          : c.status === "matched"
                            ? "Не требуется"
                            : "Не применяется"}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
        {!verdict.comparisons?.some((c) => c.unit === "percent") && (
          <p className="air-empty">
            Сравнений ставок нет. Для получения результата нужна новая проверка.
          </p>
        )}
      </div>
      {verdict.comparisons?.some((comparison) => comparison.kind === "cbr_offset") && (
        <p className="air-muted">
          Для ставок от ЦБ сравнивается надбавка банка. После применения итоговый процент
          пересчитывается по ставке ЦБ, используемой в карточке. Изменение самой ключевой ставки
          обрабатывает отдельная синхронизация.
        </p>
      )}
      <AiConditionReport review={verdict.conditionReview} />
      {!!verdict.warnings?.length && (
        <details>
          <summary>Замечания к источникам ({verdict.warnings.length})</summary>
          <ul>
            {verdict.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </details>
      )}
      {!!verdict.sources?.length && (
        <details>
          <summary>Проверенные источники</summary>
          <ul>
            {verdict.sources.map((s) => (
              <li key={s.id}>
                {s.id}:{" "}
                <a href={s.url} target="_blank" rel="noreferrer">
                  {s.title || s.url}
                </a>{" "}
                — {s.status === "loaded" ? "прочитан" : `ошибка: ${s.error ?? "недоступен"}`}
              </li>
            ))}
          </ul>
        </details>
      )}
      <small className="air-muted">
        Проверено {time(verdict.checkedAt)} · {(verdict.durationMs / 1000).toFixed(1)} с
        {verdict.timings
          ? ` · Источники: ${(verdict.timings.sourcesMs / 1000).toFixed(1)} с · Модель: ${(verdict.timings.modelMs / 1000).toFixed(1)} с`
          : ""}
        {verdict.diagnostics?.code ? ` · Код: ${verdict.diagnostics.code}` : ""}
        {verdict.usage
          ? ` · Токены: ${verdict.usage.inputTokens} вход / ${verdict.usage.outputTokens} выход`
          : ""}
      </small>
    </div>
  );
}
export function RateReportDialog({
  products,
  run,
  busy,
  canApply,
  notice,
  error,
  onApply,
  onClose
}: {
  products: DepositAiConfig[];
  run: AiAuditRunRecord | undefined;
  busy: boolean;
  canApply: boolean;
  notice: string;
  error: string;
  onApply: (deposit: DepositAiConfig, comparison: AiAuditComparison) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previousFocus = document.activeElement;
    const overflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);
  const reports = products.flatMap((deposit) =>
    deposit.lastResult
      ? [{ deposit, verdict: deposit.lastResult, ...rateReportSummary(deposit.lastResult) }]
      : []
  );
  const totals = reports.reduce(
    (sum, report) => ({
      total: sum.total + report.counts.total,
      matched: sum.matched + report.counts.matched,
      changed: sum.changed + report.counts.changed,
      applied: sum.applied + report.counts.applied,
      unverified: sum.unverified + report.counts.unverified
    }),
    { total: 0, matched: 0, changed: 0, applied: 0, unverified: 0 }
  );
  const groups = new Map<string, typeof reports>();
  for (const report of reports)
    groups.set(report.deposit.bankName, [...(groups.get(report.deposit.bankName) ?? []), report]);
  return (
    <dialog
      ref={ref}
      className="air-dialog air-report-dialog"
      aria-labelledby={titleId}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < bounds.left ||
          event.clientX > bounds.right ||
          event.clientY < bounds.top ||
          event.clientY > bounds.bottom
        )
          onClose();
      }}
    >
      <header className="air-report-dialog-header">
        <div>
          <small className="air-report-eyebrow">
            ИИ Анализ ·{" "}
            {run?.triggeredBy === "schedule"
              ? "Автопроверка · Только ставки"
              : run?.configuration?.checkConditions
                ? "Ручная проверка · Ставки и условия"
                : "Проверка ставок"}
          </small>
          <h2 id={titleId}>
            {products.length === 1 ? products[0]?.productName : "Отчёт о проверке"}
          </h2>
          <p>
            {products.length === 1
              ? products[0]?.bankName
              : `Продуктов в отчёте: ${reports.length}`}{" "}
            · {time(run?.startedAt ?? reports[0]?.verdict.checkedAt)}
          </p>
        </div>
        <button autoFocus aria-label="Закрыть отчёт" onClick={onClose}>
          ✕
        </button>
      </header>
      <div className="air-report-dialog-body">
        {error && (
          <p className="air-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="air-notice" role="status">
            {notice}
          </p>
        )}
        {run && (run.status !== "completed" || run.completed < run.total) && (
          <p className="air-notice">
            {run.status === "running"
              ? "Проверка ещё выполняется."
              : "Проверка завершена не полностью."}{" "}
            Получены результаты по {run.completed} из {run.total} продуктов. Итог ниже относится
            только к полученным результатам.
          </p>
        )}
        <dl className="air-report-metrics" aria-label="Краткий итог проверки">
          {(
            [
              ["Строк ставок", totals.total, "neutral"],
              ["Без изменений", totals.matched, "success"],
              ["Найдено изменений", totals.changed, "warning"],
              ["Из них применено", totals.applied, "success"],
              ["Не подтверждено", totals.unverified, "warning"]
            ] as const
          ).map(([label, value, tone]) => (
            <div key={label} className={`is-${tone}`}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p className="air-report-scope">
          Рекомендации сформированы из сохранённых результатов без дополнительного запроса к ИИ.
          Сверка условий носит справочный характер; условия автоматически не меняются.
        </p>
        {[...groups].map(([bank, bankReports]) => (
          <section className="air-report-bank" key={bank} aria-label={bank}>
            {reports.length > 1 && <h3 className="air-report-bank-name">{bank}</h3>}
            {bankReports.map(({ deposit, verdict, recommendations }) => (
              <article className="air-report-product" key={deposit.offerPublicId}>
                <div className="air-report-product-heading">
                  <h3>{deposit.productName}</h3>
                  <span
                    className={`air-status is-${conditionReviewNeedsAttention(verdict) ? "unverified" : verdict.status}`}
                  >
                    {resultName(verdict)}
                  </span>
                </div>
                <h4>Рекомендации</h4>
                <ul className="air-report-recommendations">
                  {recommendations.map((item, index) => (
                    <li key={index} className={`is-${item.tone}`}>
                      <strong>{item.title}</strong>
                      <p>{item.text}</p>
                    </li>
                  ))}
                </ul>
                <RateReport
                  verdict={verdict}
                  busy={busy}
                  canApply={canApply}
                  onApply={(c) => onApply(deposit, c)}
                />
              </article>
            ))}
          </section>
        ))}
        {!reports.length && (
          <p className="air-empty">Готовых результатов в этом запуске пока нет.</p>
        )}
      </div>
      <footer className="air-report-dialog-footer">
        <button
          onClick={() =>
            download(`rate-report-${run?.id ?? "product"}.json`, {
              exportedAt: new Date().toISOString(),
              run: run
                ? {
                    id: run.id,
                    startedAt: run.startedAt,
                    status: run.status,
                    completed: run.completed,
                    total: run.total
                  }
                : undefined,
              totals,
              products: reports.map(({ deposit, verdict, counts, recommendations }) => ({
                offerPublicId: deposit.offerPublicId,
                bankName: deposit.bankName,
                productName: deposit.productName,
                counts,
                recommendations,
                verdict
              }))
            })
          }
        >
          Скачать отчёт
        </button>
        <button className="air-primary" onClick={onClose}>
          Закрыть
        </button>
      </footer>
    </dialog>
  );
}
function formatContext(value: string) {
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}
