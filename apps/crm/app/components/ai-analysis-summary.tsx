"use client";

import { useMemo, useState } from "react";
import {
  canApplyComparison,
  canApplySingleChange,
  canDismissComparison,
  canRemoveCondition
} from "../lib/ai-rate-application";
import type {
  AiAuditComparison,
  AiAuditProgress,
  AiAuditRunRecord,
  AiAuditVerdict,
  DepositAiConfig
} from "@bank-scanner/contracts/ai-rate-auditor";

const labels: Record<string, string> = {
  matched: "Изменений нет",
  mismatch: "Есть изменения",
  error: "Нужна проверка",
  running: "В процессе",
  queued: "В очереди",
  cancelled: "Отменено",
  interrupted: "Прервано",
  not_checked: "Не проверено",
  disabled: "Отключён",
  no_source: "Нужен источник",
  legacy: "Нужна полная проверка"
};
const format = (v: number | string | null, unit: string) =>
  v === null ? "Не подтверждено" : unit === "percent" ? `${v}%` : String(v);
const date = (v: string) =>
  new Date(v).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });

function describeContext(context: string): string {
  try {
    const c = JSON.parse(context) as Record<string, unknown>;
    const parts: string[] = [];
    if (c.currency) parts.push(String(c.currency));
    if (c.amountFrom != null) parts.push(`Сумма от ${c.amountFrom}`);
    if (c.amountTo != null) parts.push(`до ${c.amountTo}`);
    if (c.termFromDays != null) parts.push(`Срок от ${c.termFromDays} дней`);
    if (c.termToDays != null && c.termToDays !== c.termFromDays)
      parts.push(`до ${c.termToDays} дней`);
    if (c.openingChannel === "online") parts.push("Открытие онлайн");
    if (c.openingChannel === "branch") parts.push("Открытие в офисе");
    if (c.unit === "remainder") parts.push("После начальных периодов");
    else if (c.duration != null)
      parts.push(`Период: ${c.duration} ${c.unit === "days" ? "дней" : "месяцев"}`);
    if (c.description) parts.push(String(c.description));
    return parts.join(" · ") || "Общие условия продукта";
  } catch {
    return context;
  }
}

export function AiVerdictDetails({
  verdict,
  onApply,
  onApplyCard,
  onConfirmCondition,
  onDismiss,
  onRemoveCondition,
  onPromptAndApply,
  applyingId
}: {
  verdict: AiAuditVerdict;
  onApply?: ((comparison: AiAuditComparison) => void) | undefined;
  onApplyCard?: (() => void) | undefined;
  onConfirmCondition?: ((changeId: string) => void) | undefined;
  onDismiss?: ((id: string, isCardChange?: boolean) => void) | undefined;
  onRemoveCondition?: ((targetId: string) => void) | undefined;
  onPromptAndApply?: ((comparison: AiAuditComparison) => void) | undefined;
  applyingId?: string | null | undefined;
}) {
  return (
    <div className="ai-verdict-details">
      {verdict.cardPlan && (
        <div className="ai-card-plan">
          <strong>Изменения всей карточки</strong>
          <p>
            Ставки, названия и условия применяются одной публикацией. Равнозначные формулировки
            сохраняются.
          </p>
          {verdict.cardPlan.changes.length > 0 && (
            <ul>
              {verdict.cardPlan.changes.map((c) => (
                <li key={c.id}>
                  <strong>{c.label}</strong>
                  {c.type === "text"
                    ? ` → ${c.value}`
                    : c.type === "add_condition"
                      ? `: ${c.description}`
                      : c.type === "add_rate"
                        ? `: ${c.conditionText}`
                        : ""}
                  <details>
                    <summary>Основание · {c.sourceId}</summary>
                    <blockquote>{c.sourceQuote}</blockquote>
                  </details>
                  {c.application || verdict.cardPlan?.application ? (
                    <p className="ai-applied-label">
                      ✓{" "}
                      {c.application?.appliedBy?.includes("отклонено")
                        ? "Отклонено"
                        : "Применено"}
                    </p>
                  ) : (
                    <div style={{ display: "flex", gap: "8px", marginTop: "6px", flexWrap: "wrap" }}>
                      {onConfirmCondition && (
                        <button
                          type="button"
                          className="ai-btn-primary"
                          disabled={!!applyingId}
                          onClick={() => onConfirmCondition(c.id)}
                        >
                          {c.type === "remove_condition"
                            ? "Подтвердить удаление"
                            : "Подтвердить и применить"}
                        </button>
                      )}
                      {onDismiss && (
                        <button
                          type="button"
                          className="ai-btn-secondary"
                          disabled={!!applyingId}
                          onClick={() => onDismiss(c.id, true)}
                        >
                          Отклонить
                        </button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {verdict.cardPlan.application ? (
            <p className="ai-applied-label">
              ✓{" "}
              {verdict.cardPlan.changes.some((c) => c.type === "archive")
                ? "Вклад перенесён в архив"
                : "Карточка обновлена"}{" "}
              {date(verdict.cardPlan.application.appliedAt)}
            </p>
          ) : onApplyCard &&
            (verdict.cardPlan.changes.length > 0 ||
              verdict.comparisons?.some(canApplySingleChange)) ? (
            <button
              type="button"
              className="ai-btn-primary"
              disabled={!!applyingId}
              onClick={onApplyCard}
            >
              {verdict.cardPlan.autoEligible
                ? "Применить изменения карточки"
                : "Подтвердить и применить карточку"}
            </button>
          ) : null}
          {!verdict.cardPlan.autoEligible && !verdict.cardPlan.application && (
            <p>Требуется ручная проверка. Вы можете подтвердить изменения карточки вручную кнопкой выше.</p>
          )}
          {verdict.cardPlan.warnings.map((w, i) => (
            <p key={i}>{w}</p>
          ))}
          {verdict.cardPlan.applyError && <p role="alert">{verdict.cardPlan.applyError}</p>}
        </div>
      )}
      {verdict.coverage && (
        <p className="ai-coverage">
          Проверено пунктов:{" "}
          <strong>
            {verdict.coverage.verified} / {verdict.coverage.total}
          </strong>{" "}
          · изменений: {verdict.coverage.changed} · не подтверждено: {verdict.coverage.unverified}
        </p>
      )}
      {!!verdict.comparisons?.length && (
        <div className="ai-comparison-list">
          {verdict.comparisons.map((c) => (
            <details key={c.id} className={`ai-comparison ${c.status}`}>
              <summary>
                <span>
                  <strong>{c.label}</strong>
                  <small>
                    {c.kind === "conditions"
                      ? "Условия и надбавки"
                      : c.kind === "base_rate"
                        ? "Базовая ставка"
                        : "Ставка с условиями"}
                  </small>
                </span>
                <span className="ai-before-after">
                  <span>
                    <small>Было в CRM</small>
                    {format(c.before, c.unit)}
                  </span>
                  <span aria-hidden="true">→</span>
                  <span>
                    <small>По источнику</small>
                    {format(c.after, c.unit)}
                  </span>
                </span>
                <span className={`ai-status-pill ${c.status}`}>
                  {c.status === "unverified" ? "Не подтверждено" : labels[c.status]}
                </span>
              </summary>
              <div className="ai-evidence">
                <p>{c.explanation}</p>
                {c.application ? (
                  <p className="ai-applied-label">
                    ✓{" "}
                    {c.application.appliedBy?.includes("отклонено")
                      ? "Отклонено (оставлено в базе)"
                      : c.application.appliedBy?.includes("удалено")
                        ? "Удалено из базы"
                        : "Применено"}{" "}
                    {date(c.application.appliedAt)}
                  </p>
                ) : (
                  <div style={{ display: "flex", gap: "8px", marginTop: "8px", flexWrap: "wrap", alignItems: "center" }}>
                    {c.after !== null && onApply && canApplySingleChange(c) && (
                      <button
                        type="button"
                        className="ai-btn-primary"
                        disabled={!!applyingId}
                        onClick={() => onApply(c)}
                      >
                        {applyingId === c.id
                          ? "Применяем…"
                          : c.unit === "percent"
                            ? "Применить ставку"
                            : "Применить значение"}
                      </button>
                    )}
                    {c.after === null && canRemoveCondition(c) && onRemoveCondition && (
                      <button
                        type="button"
                        className="ai-btn-secondary"
                        style={{ color: "#b91c1c", borderColor: "#fca5a5" }}
                        disabled={!!applyingId}
                        onClick={() => onRemoveCondition(c.id)}
                        title="Удалить это условие из базы данных и опубликовать"
                      >
                        {applyingId === c.id ? "Удаляем…" : "Удалить условие из базы"}
                      </button>
                    )}
                    {c.after === null && c.unit === "percent" && onPromptAndApply && (
                      <button
                        type="button"
                        className="ai-btn-primary"
                        disabled={!!applyingId}
                        onClick={() => onPromptAndApply(c)}
                      >
                        {applyingId === c.id ? "Применяем…" : "Задать ставку вручную"}
                      </button>
                    )}
                    {canDismissComparison(c) && onDismiss && (
                      <button
                        type="button"
                        className="ai-btn-secondary"
                        disabled={!!applyingId}
                        onClick={() => onDismiss(c.id, false)}
                        title="Оставить текущее значение в базе данных и снять предупреждение"
                      >
                        {applyingId === c.id ? "Отклоняем…" : "Отклонить (оставить в базе)"}
                      </button>
                    )}
                  </div>
                )}
                {c.sourceQuote && <blockquote>{c.sourceQuote}</blockquote>}
                {c.sourceId && <p>Источник {c.sourceId}</p>}
                <details>
                  <summary>Сопоставляемые параметры</summary>
                  <p>{describeContext(c.context)}</p>
                </details>
              </div>
            </details>
          ))}
        </div>
      )}
      {verdict.discoveries?.map((d, i) => (
        <div key={i} className="ai-discovery">
          <strong>Новое условие: {d.label}</strong>
          <p>{d.description}</p>
          <blockquote>{d.sourceQuote}</blockquote>
          <small>Источник {d.sourceId} · подтвердите добавление в карточку</small>
        </div>
      ))}
      {!!verdict.warnings?.length && (
        <ul className="ai-result-warnings">
          {verdict.warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      )}
      {!!verdict.sources?.length && (
        <details className="ai-source-list">
          <summary>Источники проверки ({verdict.sources.length})</summary>
          <ul>
            {verdict.sources.map((s) => (
              <li key={s.id}>
                <strong>
                  {s.id} · {s.status === "loaded" ? "Прочитан" : "Недоступен"}
                </strong>{" "}
                ·{" "}
                <a href={s.url} target="_blank" rel="noreferrer">
                  {s.title}
                </a>
                {s.error && <p>{s.error}</p>}
                <small>{s.url}</small>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function AiAnalysisSummary({
  deposits,
  progress,
  latestRun,
  checkingId,
  canWrite,
  busy,
  onCheck,
  onConfigure,
  onApply,
  onApplyCard,
  onConfirmCondition,
  onDismiss,
  onRemoveCondition,
  onPromptAndApply,
  onClearResult,
  applyingId
}: {
  deposits: DepositAiConfig[];
  progress: AiAuditProgress | null;
  latestRun?: AiAuditRunRecord | undefined;
  checkingId: string | null;
  canWrite: boolean;
  busy: boolean;
  onCheck: (deposit: DepositAiConfig) => void;
  onConfigure: (deposit: DepositAiConfig) => void;
  onApply?:
    | ((deposit: DepositAiConfig, verdict: AiAuditVerdict, comparison: AiAuditComparison) => void)
    | undefined;
  onApplyCard?: ((deposit: DepositAiConfig) => void) | undefined;
  onConfirmCondition?:
    ((deposit: DepositAiConfig, verdict: AiAuditVerdict, changeId: string) => void) | undefined;
  onDismiss?:
    ((deposit: DepositAiConfig, verdict: AiAuditVerdict, id: string, isCardChange?: boolean) => void) | undefined;
  onRemoveCondition?:
    ((deposit: DepositAiConfig, verdict: AiAuditVerdict, comparison: AiAuditComparison) => void) | undefined;
  onPromptAndApply?:
    ((deposit: DepositAiConfig, verdict: AiAuditVerdict, comparison: AiAuditComparison) => void) | undefined;
  onClearResult?: ((deposit: DepositAiConfig) => void) | undefined;
  applyingId?: string | null | undefined;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const rows = useMemo(() => {
    const run = progress ?? latestRun;
    const targets = new Map(run?.targets?.map((t) => [t.offerPublicId, t]));
    const items = new Map(run?.items?.map((i) => [i.offerPublicId, i]));
    return deposits.map((deposit) => {
      const target = targets.get(deposit.offerPublicId),
        item = items.get(deposit.offerPublicId);
      const active = target && target.state !== "completed";
      const verdict =
        active || checkingId === deposit.offerPublicId
          ? null
          : (item?.verdict ?? deposit.lastResult);
      const state =
        checkingId === deposit.offerPublicId
          ? "running"
          : active
            ? target.state
            : verdict
              ? verdict.status === "matched" && !verdict.comparisons
                ? "legacy"
                : verdict.status
              : !deposit.enabled
                ? "disabled"
                : !deposit.sourceUrl && !deposit.fileId && !/https?:\/\//.test(deposit.customPrompt)
                  ? "no_source"
                  : "not_checked";
      return { deposit, verdict, state, inRun: !!target };
    });
  }, [deposits, progress, latestRun, checkingId]);
  const banks = useMemo(() => {
    const grouped = new Map<string, typeof rows>();
    for (const row of rows) {
      if (
        query &&
        !`${row.deposit.bankName} ${row.deposit.productName}`
          .toLowerCase()
          .includes(query.toLowerCase())
      )
        continue;
      if (
        filter === "attention" &&
        !["mismatch", "error", "legacy", "no_source", "interrupted"].includes(row.state)
      )
        continue;
      if (filter === "running" && !["queued", "running"].includes(row.state)) continue;
      if (filter === "mismatch" && row.state !== "mismatch") continue;
      const group = grouped.get(row.deposit.bankName) ?? [];
      group.push(row);
      grouped.set(row.deposit.bankName, group);
    }
    return [...grouped];
  }, [rows, query, filter]);
  const totalBanks = new Set(rows.map((r) => r.deposit.bankName)).size;
  return (
    <section className="ai-bank-summary" aria-label="Сводка проверки банков">
      <div className="ai-overview-heading">
        <div>
          <h2>Банки и вклады</h2>
          <p>
            {progress
              ? "Текущий запуск · результаты обновляются автоматически"
              : "Последние результаты по каждому вкладу"}
            . Ставки и надбавки проверяются по отдельности.
          </p>
        </div>
        <span>
          {totalBanks} банков · {deposits.length} вкладов
        </span>
      </div>
      <div className="ai-overview-counts">
        <div>
          <strong>{rows.filter((r) => r.state === "matched").length}</strong>
          <span>Без изменений</span>
        </div>
        <div>
          <strong>{rows.filter((r) => r.state === "mismatch").length}</strong>
          <span>С изменениями</span>
        </div>
        <div>
          <strong>
            {rows.filter((r) => r.state === "running" || r.state === "queued").length}
          </strong>
          <span>В работе и очереди</span>
        </div>
        <div>
          <strong>
            {
              rows.filter((r) => ["error", "legacy", "no_source", "interrupted"].includes(r.state))
                .length
            }
          </strong>
          <span>Требуют внимания</span>
        </div>
      </div>
      <div className="ai-filters-row">
        <input
          className="ai-search-input"
          aria-label="Найти банк или вклад"
          placeholder="Найти банк или вклад"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          className="ai-search-input"
          aria-label="Фильтр сводки"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">Все вклады</option>
          <option value="mismatch">Есть изменения</option>
          <option value="attention">Требуют внимания</option>
          <option value="running">В работе и очереди</option>
        </select>
      </div>
      {banks.length === 0 && (
        <p className="ai-summary-empty">Вклады по выбранным условиям не найдены.</p>
      )}
      {banks.map(([bank, group]) => {
        const allBankRows = rows.filter((r) => r.deposit.bankName === bank);
        const completed = allBankRows.filter((r) => r.verdict).length;
        const changed = allBankRows.filter((r) => r.state === "mismatch").length;
        const running = allBankRows.some((r) => r.state === "running" || r.state === "queued");
        const allMatched = allBankRows.every((r) => r.state === "matched");
        const state = running ? "running" : changed ? "mismatch" : allMatched ? "matched" : "error";
        return (
          <details className="ai-bank-group" key={bank} open>
            <summary className="ai-bank-header">
              <strong>{bank}</strong>
              <span className={`ai-status-pill ${state}`}>
                {running
                  ? "В процессе"
                  : allMatched
                    ? "Проверен · изменений нет"
                    : changed
                      ? `Изменения в ${changed} вкладах`
                      : "Нужна проверка"}
              </span>
              <span>
                Завершено {completed} / {allBankRows.length}
              </span>
              <progress
                max={allBankRows.length}
                value={completed}
                aria-label={`Прогресс: ${bank}`}
              />
            </summary>
            <div className="ai-bank-products">
              {group.map(({ deposit, verdict, state, inRun }) => (
                <article className="ai-summary-product" key={deposit.offerPublicId}>
                  <div className="ai-product-line">
                    <div>
                      <h3>{deposit.productName}</h3>
                      <small>
                        {verdict
                          ? `${date(verdict.checkedAt)}${inRun ? " · текущий результат запуска" : " · последняя проверка"}`
                          : state === "queued"
                            ? "Ожидает свободного обработчика"
                            : state === "running"
                              ? "Читаем источники и сравниваем условия"
                              : "Настройте источник и запустите проверку"}
                      </small>
                    </div>
                    <span className={`ai-status-pill ${state}`}>{labels[state]}</span>
                    <div className="ai-summary-actions">
                      <button
                        type="button"
                        className="ai-btn-secondary"
                        disabled={!canWrite || busy}
                        onClick={() => onCheck(deposit)}
                      >
                        Проверить
                      </button>
                      <button
                        type="button"
                        className="ai-btn-secondary"
                        onClick={() => onConfigure(deposit)}
                      >
                        Промпт и источники
                      </button>
                      {verdict && onClearResult && (
                        <button
                          type="button"
                          className="ai-btn-secondary"
                          disabled={!canWrite || busy}
                          onClick={() => onClearResult(deposit)}
                          title="Очистить результат проверки и сбросить статус"
                        >
                          Очистить
                        </button>
                      )}
                    </div>
                  </div>
                  {verdict && (
                    <>
                      <p className="ai-product-result">{verdict.summary}</p>
                      {verdict.cardPlan?.application && (
                        <p className="ai-applied-label">
                          ✓ Изменения карточки применены{" "}
                          {date(verdict.cardPlan.application.appliedAt)}
                        </p>
                      )}
                      {verdict.cardPlan?.applyError && (
                        <p role="alert" className="ai-result-warnings">
                          Изменения не применены: {verdict.cardPlan.applyError}
                        </p>
                      )}
                      {verdict.cardPlan &&
                        !verdict.cardPlan.application &&
                        onApplyCard &&
                        (verdict.cardPlan.changes.length > 0 ||
                          verdict.comparisons?.some(canApplySingleChange)) && (
                          <button
                            type="button"
                            className="ai-btn-primary"
                            disabled={busy || !!applyingId}
                            onClick={() => onApplyCard(deposit)}
                          >
                            {verdict.cardPlan.autoEligible
                              ? "Применить изменения карточки"
                              : "Подтвердить и применить карточку"}
                          </button>
                        )}
                      {(() => {
                        const items = verdict.comparisons?.filter(
                          (c) => c.status === "mismatch" || c.status === "unverified"
                        );
                        if (!items || items.length === 0) return null;
                        return (
                          <details className="ai-product-detail" open>
                            <summary style={{ fontWeight: 600, color: "#26734d" }}>
                              Список изменений и несоответствий ({items.length})
                            </summary>
                            <div style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "8px" }}>
                              {items.map((c) => {
                                const receiptText = c.application
                                  ? c.application.appliedBy?.includes("отклонено")
                                    ? "Отклонено"
                                    : c.application.appliedBy?.includes("удалено")
                                      ? "Удалено из базы"
                                      : "Применено"
                                  : null;
                                return (
                                  <div
                                    key={c.id}
                                    className="ai-change-line"
                                    style={{
                                      margin: 0,
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "space-between",
                                      flexWrap: "wrap",
                                      gap: "8px"
                                    }}
                                  >
                                    <span>
                                      <strong>{c.label}:</strong> {format(c.before, c.unit)}{" "}
                                      <span aria-label="стало">→</span>{" "}
                                      <strong>{format(c.after, c.unit)}</strong>
                                      {c.status === "unverified" && (
                                        <span
                                          className="ai-status-pill unverified"
                                          style={{ marginLeft: "8px", fontSize: "11px", padding: "2px 6px" }}
                                        >
                                          Не подтверждено
                                        </span>
                                      )}
                                    </span>
                                    {receiptText ? (
                                      <span className="ai-applied-label">✓ {receiptText}</span>
                                    ) : (
                                      <div style={{ display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" }}>
                                        {c.after !== null && onApply && canApplySingleChange(c) ? (
                                          <button
                                            type="button"
                                            className="ai-btn-primary"
                                            disabled={busy || !!applyingId}
                                            aria-label={`Применить «${c.label}»`}
                                            onClick={() => onApply(deposit, verdict, c)}
                                          >
                                            {applyingId === c.id ? "Применяем…" : "Применить"}
                                          </button>
                                        ) : null}
                                        {c.after === null && canRemoveCondition(c) && onRemoveCondition ? (
                                          <button
                                            type="button"
                                            className="ai-btn-secondary"
                                            style={{ color: "#b91c1c", borderColor: "#fca5a5" }}
                                            disabled={busy || !!applyingId}
                                            aria-label={`Удалить из базы «${c.label}»`}
                                            onClick={() => onRemoveCondition(deposit, verdict, c)}
                                            title="Удалить это условие из базы данных и опубликовать"
                                          >
                                            {applyingId === c.id ? "Удаляем…" : "Удалить из базы"}
                                          </button>
                                        ) : null}
                                        {c.after === null && c.unit === "percent" && onPromptAndApply ? (
                                          <button
                                            type="button"
                                            className="ai-btn-primary"
                                            disabled={busy || !!applyingId}
                                            aria-label={`Задать ставку «${c.label}»`}
                                            onClick={() => onPromptAndApply(deposit, verdict, c)}
                                          >
                                            {applyingId === c.id ? "Применяем…" : "Задать ставку"}
                                          </button>
                                        ) : null}
                                        {onDismiss && canDismissComparison(c) ? (
                                          <button
                                            type="button"
                                            className="ai-btn-secondary"
                                            disabled={busy || !!applyingId}
                                            aria-label={`Отклонить «${c.label}»`}
                                            onClick={() => onDismiss(deposit, verdict, c.id, false)}
                                            title="Оставить текущее значение в базе данных"
                                          >
                                            {applyingId === c.id ? "Отклоняем…" : "Отклонить"}
                                          </button>
                                        ) : null}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </details>
                        );
                      })()}
                      <details className="ai-product-detail">
                        <summary>Все ставки, условия и доказательства</summary>
                        {!verdict.comparisons && verdict.status !== "error" && (
                          <p>
                            Предыдущая проверка сравнивала только максимальную ставку. Запустите
                            новую, чтобы проверить надбавки и условия.
                          </p>
                        )}
                        <AiVerdictDetails
                          verdict={verdict}
                          applyingId={applyingId}
                          onApply={
                            onApply && !busy
                              ? (c) => onApply(deposit, verdict, c)
                              : undefined
                          }
                          onApplyCard={
                            onApplyCard && !busy
                              ? () => onApplyCard(deposit)
                              : undefined
                          }
                          onConfirmCondition={
                            onConfirmCondition && !busy
                              ? (id) => onConfirmCondition(deposit, verdict, id)
                              : undefined
                          }
                          onDismiss={
                            onDismiss && !busy
                              ? (id, isCardChange) => onDismiss(deposit, verdict, id, isCardChange)
                              : undefined
                          }
                          onRemoveCondition={
                            onRemoveCondition && !busy
                              ? (targetId) => {
                                  const c = verdict.comparisons?.find((comp) => comp.id === targetId);
                                  if (c) onRemoveCondition(deposit, verdict, c);
                                }
                              : undefined
                          }
                          onPromptAndApply={
                            onPromptAndApply && !busy
                              ? (c) => onPromptAndApply(deposit, verdict, c)
                              : undefined
                          }
                        />
                      </details>
                    </>
                  )}
                </article>
              ))}
            </div>
          </details>
        );
      })}
      <p className="ai-summary-footnote">
        Изменения сравниваются с опубликованной карточкой CRM. Подтверждённые изменения новой
        проверки применяются ко всей карточке вместе. Старые отчёты поддерживают только числовые
        ставки — для условий запустите новую проверку.
      </p>
    </section>
  );
}
