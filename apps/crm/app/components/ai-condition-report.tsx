"use client";
import type { AiAuditVerdict } from "@bank-scanner/contracts/ai-rate-auditor";

export function AiConditionReport({
  review,
  proposed = false
}: {
  review: AiAuditVerdict["conditionReview"];
  proposed?: boolean;
}) {
  if (!review)
    return <p className="air-muted">Отдельная сверка условий в этом отчёте не выполнялась.</p>;
  return (
    <section className="air-condition-report" aria-label="Сверка условий">
      <h4>
        {proposed ? "Сверка предложенных условий и параметров" : "Сверка существующих условий"}
      </h4>
      <p>
        Всего: {review.total} · Подтверждено: {review.matched} · Расхождения: {review.changed} · Не
        подтверждено: {review.unverified}
      </p>
      <p className="air-muted">
        {proposed
          ? "Публикация карточки требует подтверждения условий и параметров по источникам."
          : "Условия автоматически не меняются. При расхождении проверьте текст в редакторе по источнику."}
      </p>
      {!!review.skipped && (
        <p className="air-notice">
          Для экономии или из-за отсутствия контекста пропущено условий: {review.skipped}. Они
          отмечены в таблице как неподтверждённые.
        </p>
      )}
      <div className="air-table-scroll">
        <table className="air-comparisons air-condition-comparisons">
          <caption className="air-table-caption">Условия в карточке и подтверждение банка</caption>
          <thead>
            <tr>
              <th scope="col">Условие в карточке</th>
              <th scope="col">В источнике</th>
              <th scope="col">Результат и причина</th>
            </tr>
          </thead>
          <tbody>
            {review.checks.map((check) => (
              <tr key={check.id}>
                <td>
                  <strong>{check.label}</strong>
                  <p className="air-condition-text">
                    {check.before.startsWith(`${check.label}\n`)
                      ? check.before.slice(check.label.length + 1)
                      : check.before === check.label
                        ? ""
                        : check.before}
                  </p>
                </td>
                <td>
                  {check.sourceQuote ? (
                    <blockquote>{check.sourceQuote}</blockquote>
                  ) : (
                    <span className="air-muted">Подтверждающая цитата не найдена</span>
                  )}
                  {check.sourceId && <small>Источник: {check.sourceId}</small>}
                  {check.additionalEvidence?.map((item, index) => (
                    <div key={`${item.sourceId}-${index}`}>
                      <blockquote>{item.quote}</blockquote>
                      <small>Источник: {item.sourceId}</small>
                    </div>
                  ))}
                </td>
                <td>
                  <span className={`air-status is-${check.status}`}>
                    {check.status === "matched"
                      ? "Подтверждено"
                      : check.status === "mismatch"
                        ? "Есть расхождение"
                        : "Нужна ручная сверка"}
                  </span>
                  <p>{check.explanation}</p>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
