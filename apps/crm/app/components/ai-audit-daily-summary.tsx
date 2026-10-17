import type { AiAuditDaySummary } from "@bank-scanner/contracts/ai-rate-auditor";

export function AiAuditDailySummary({
  day,
  mode,
  summary
}: {
  day: string;
  mode: "manual" | "automatic";
  summary: AiAuditDaySummary;
}) {
  const number = (value: number) => value.toLocaleString("ru-RU");
  return (
    <section
      className="air-day-summary"
      aria-label={mode === "automatic" ? "Статистика автопроверок" : "Статистика ручных проверок"}
    >
      <div className="air-day-heading">
        <strong>
          {mode === "automatic" ? "Автопроверки" : "Ручные проверки"} ·{" "}
          {day.split("-").reverse().join(".")}
        </strong>
        <small>Сутки по Москве · новая статистика с 00:00</small>
      </div>
      <div className="air-stats">
        <span>
          <strong>{number(summary.products)}</strong>
          <span>Продуктов проверено</span>
        </span>
        <span>
          <strong>{number(summary.matched)}</strong>
          <span>Без изменений</span>
        </span>
        <span>
          <strong>{number(summary.changed)}</strong>
          <span>С изменениями</span>
        </span>
        <span>
          <strong>{number(summary.attention)}</strong>
          <span>Требуют внимания</span>
        </span>
        <span>
          <strong>{number(summary.applied)}</strong>
          <span>Ставок применено</span>
        </span>
      </div>
      <p className="air-muted">
        Проверок продуктов: {number(summary.checks)} · Токены: {number(summary.inputTokens)} вход /{" "}
        {number(summary.outputTokens)} выход (по данным API). Результат продукта — по последней
        проверке за день; расход и применение ставок — за все сутки.
      </p>
    </section>
  );
}
