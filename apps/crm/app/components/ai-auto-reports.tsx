"use client";
import { useState } from "react";
import {
  auditDayKey,
  auditDaySummary,
  type AiAuditRunItem,
  type AiAuditRunRecord
} from "@bank-scanner/contracts/ai-rate-auditor";
import { formatAuditTime as time, auditResultName } from "../lib/ai-rate-report";
import { AiAuditDailySummary } from "./ai-audit-daily-summary";

export function AiAutoReports({
  history,
  today,
  onOpenRun,
  onOpenProduct
}: {
  history: AiAuditRunRecord[];
  today: string;
  onOpenRun: (run: AiAuditRunRecord) => void;
  onOpenProduct: (run: AiAuditRunRecord, item: AiAuditRunItem) => void;
}) {
  const [selectedDay, setDay] = useState("");
  const [search, setSearch] = useState("");
  const day = selectedDay || today;
  const automatic = history.filter((run) => run.triggeredBy === "schedule");
  const datesByRun = new Map(
    automatic.map((run) => [
      run.id,
      new Set(
        [
          auditDayKey(run.startedAt),
          ...run.items.flatMap((item) => [
            auditDayKey(item.verdict.checkedAt),
            ...(item.verdict.comparisons ?? []).flatMap((comparison) =>
              comparison.application ? [auditDayKey(comparison.application.appliedAt)] : []
            )
          ])
        ].filter(Boolean)
      )
    ])
  );
  const days = [...new Set([today, ...[...datesByRun.values()].flatMap((dates) => [...dates])])]
    .filter(Boolean)
    .sort()
    .reverse();
  const runs = automatic.filter((run) => datesByRun.get(run.id)?.has(day));
  const latest = new Map<string, { run: AiAuditRunRecord; item: AiAuditRunItem }>();
  for (const run of runs)
    for (const item of run.items) {
      if (auditDayKey(item.verdict.checkedAt) !== day) continue;
      const previous = latest.get(item.offerPublicId);
      if (
        !previous ||
        Date.parse(item.verdict.checkedAt) > Date.parse(previous.item.verdict.checkedAt)
      )
        latest.set(item.offerPublicId, { run, item });
    }
  const groups = new Map<string, Array<{ run: AiAuditRunRecord; item: AiAuditRunItem }>>();
  for (const entry of latest.values()) {
    if (
      !`${entry.item.bankName} ${entry.item.productName}`
        .toLowerCase()
        .includes(search.toLowerCase())
    )
      continue;
    const key = entry.item.bankName;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return (
    <div className="air-auto-reports">
      <p className="air-notice">
        Автопроверка сверяет только ставки. Ручные проверки и их расход учитываются отдельно. Отчёты
        прошлых дней сохраняются.
      </p>
      <div className="air-toolbar">
        <label className="air-auto-day">
          Дата автоотчёта
          <select
            aria-label="Дата автоотчёта"
            value={day}
            onChange={(event) => setDay(event.target.value === today ? "" : event.target.value)}
          >
            {days.map((date) => (
              <option key={date} value={date}>
                {date.split("-").reverse().join(".")}
                {date === today ? " · Сегодня" : ""}
              </option>
            ))}
          </select>
        </label>
        <input
          aria-label="Поиск в автоотчётах"
          placeholder="Найти банк или продукт"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      <AiAuditDailySummary
        day={day}
        mode="automatic"
        summary={auditDaySummary(automatic, day, "automatic")}
      />
      <div className="air-auto-runs" aria-label="Автоматические запуски за день">
        {runs.map((run) => (
          <article key={run.id}>
            <div>
              <strong>{time(run.startedAt)}</strong>
              <p>
                {run.status === "running"
                  ? "Выполняется"
                  : run.status === "completed"
                    ? "Завершено"
                    : run.status === "cancelled"
                      ? "Остановлено"
                      : "Завершено с ошибками"}{" "}
                · Проверено {run.completed}/{run.total}
              </p>
            </div>
            <button onClick={() => onOpenRun(run)}>Отчёт запуска</button>
          </article>
        ))}
      </div>
      <div className="air-banks">
        {[...groups].map(([bank, entries]) => (
          <section className="air-bank" key={bank} aria-label={bank}>
            <div className="air-auto-bank-heading">
              <strong>{bank}</strong>
              <small>{entries.length} продуктов</small>
            </div>
            {entries.map(({ run, item }) => (
              <article className="air-product" key={item.offerPublicId}>
                <div className="air-product-heading">
                  <div>
                    <h3>{item.productName}</h3>
                    <small>{time(item.verdict.checkedAt)} · Только ставки</small>
                  </div>
                  <span className={`air-status is-${item.verdict.status}`}>
                    {auditResultName(item.verdict)}
                  </span>
                  <button onClick={() => onOpenProduct(run, item)}>Отчёт</button>
                </div>
                <p className="air-product-summary">{item.verdict.summary}</p>
              </article>
            ))}
          </section>
        ))}
        {!latest.size && (
          <p className="air-empty">За этот день готовых результатов автопроверки пока нет.</p>
        )}
        {!!latest.size && !groups.size && (
          <p className="air-empty">Нет продуктов по вашему запросу.</p>
        )}
      </div>
    </div>
  );
}
