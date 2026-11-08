"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CrmAuthenticatedUser } from "@bank-scanner/contracts/auth";
import type {
  AiAuditComparison,
  AiAuditRunRecord,
  AiAuditRunTarget,
  AiAuditStatusResponse,
  DepositAiConfig
} from "@bank-scanner/contracts/ai-rate-auditor";
import { apiRequest, ApiTransportError } from "../lib/api";
import { pendingRateApplications } from "../lib/ai-rate-application";
import {
  formatAuditTime as time,
  auditResultName as resultName,
  downloadAuditReport as download,
  conditionReviewNeedsAttention
} from "../lib/ai-rate-report";
import { RateReportDialog } from "./ai-rate-report-dialog";
import {
  auditDayKey,
  auditDaySummary,
  AI_AUDITOR_LIMITS
} from "@bank-scanner/contracts/ai-rate-auditor";
import { AiAuditDailySummary } from "./ai-audit-daily-summary";
import { AiAutoReports } from "./ai-auto-reports";
import { AiRateSettings } from "./ai-rate-settings";
import { CatalogAutomationWorkspace } from "./catalog-automation-workspace";
import "./ai-analysis-workspace.css";
const ROOT = "/crm/ai-rate-auditor";
function runningStage(target?: AiAuditRunTarget) {
  if (!target?.stage) return "Проверяется…";
  const elapsed = target.stageStartedAt
    ? Math.max(0, Math.floor((Date.now() - Date.parse(target.stageStartedAt)) / 1000))
    : 0;
  const limit = target.stageTimeoutMs ? ` / ${Math.ceil(target.stageTimeoutMs / 1000)} с` : " с";
  return `${target.stage === "sources" ? "Чтение источников" : "Ожидание модели"} · ${elapsed}${limit}`;
}
function runProducts(run: AiAuditRunRecord, deposits: DepositAiConfig[]): DepositAiConfig[] {
  return run.items.map((item) => ({
    ...(deposits.find((deposit) => deposit.offerPublicId === item.offerPublicId) ?? {
      offerPublicId: item.offerPublicId,
      productPublicId: "",
      slug: "",
      sourceUrl: "",
      enabled: false,
      customPrompt: "",
      currentRate: item.verdict.currentRate
    }),
    bankName: item.bankName,
    productName: item.productName,
    lastResult: item.verdict,
    lastVerifiedAt: item.verdict.checkedAt
  }));
}
function ProductSource({
  deposit,
  csrfToken,
  onClose,
  onSaved
}: {
  deposit: DepositAiConfig;
  csrfToken: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [sourceUrl, setUrl] = useState(
    deposit.sourceUrlOverride ?? (deposit.sourceUrlOrigin ? "" : deposit.sourceUrl)
  );
  const [customPrompt, setPrompt] = useState(deposit.customPrompt);
  const [enabled, setEnabled] = useState(deposit.enabled);
  const [file, setFile] = useState({ id: deposit.fileId ?? null, name: deposit.fileName ?? null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const upload = async (selected?: File) => {
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      if (selected.size > AI_AUDITOR_LIMITS.maxDocumentBytes)
        throw new Error("Максимальный размер файла — 25 МБ");
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
        reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
        reader.readAsDataURL(selected);
      });
      const result = await apiRequest<{ publicId: string }>(
        `${ROOT}/documents`,
        {
          method: "POST",
          body: JSON.stringify({
            dataBase64,
            fileName: selected.name,
            mimeType: selected.type || "application/octet-stream"
          })
        },
        csrfToken,
        120000
      );
      setFile({ id: result.publicId, name: selected.name });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить документ");
    } finally {
      setBusy(false);
    }
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await apiRequest(
        `${ROOT}/deposits/${deposit.offerPublicId}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            sourceUrl,
            customPrompt,
            enabled,
            fileId: file.id,
            fileName: file.name
          })
        },
        csrfToken
      );
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка сохранения");
    } finally {
      setBusy(false);
    }
  };
  return (
    <dialog ref={ref} className="air-dialog" onCancel={onClose} aria-labelledby="air-source-title">
      <form onSubmit={save}>
        <header>
          <div>
            <h2 id="air-source-title">Источник проверки</h2>
            <p>
              {deposit.bankName} · {deposit.productName}
            </p>
          </div>
          <button type="button" onClick={onClose}>
            Закрыть
          </button>
        </header>
        <fieldset disabled={busy}>
          <label className="air-check">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            Включить в автоматическую проверку
          </label>
          <label>
            Официальная страница или тариф банка
            <input
              type="url"
              value={sourceUrl}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={deposit.automaticSourceUrl || "Автоматически из кнопки продукта"}
            />
          </label>
          <p>
            Пустое поле использует ссылку из основной кнопки продукта. Если кнопок несколько —
            первую видимую на карточке, иначе первую заполненную.
            {deposit.sourceUrl && (
              <>
                {" "}
                Текущий источник:{" "}
                <a href={deposit.sourceUrl} target="_blank" rel="noreferrer">
                  {deposit.sourceUrl}
                </a>
                .
              </>
            )}
          </p>
          <label>
            Документ тарифа
            <input
              type="file"
              accept=".pdf,.docx,.txt,.html,.png,.jpg,.jpeg"
              onChange={(e) => void upload(e.target.files?.[0])}
            />
          </label>
          {file.id && (
            <p>
              {file.name}
              <button type="button" onClick={() => setFile({ id: null, name: null })}>
                Убрать документ
              </button>
            </p>
          )}
          <p>
            Прикреплённый документ используется вместо страницы банка и автоматически отвязывается
            после обработки. Файл остаётся в разделе «Файлы → Документы ИИ», где его можно удалить.
            Следующая проверка будет использовать ссылку на страницу банка.
          </p>
          <label>
            Дополнение для этого продукта (необязательно)
            <textarea
              rows={4}
              value={customPrompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Например: таблица ставок для вкладов, открытых онлайн"
            />
          </label>
          <p>
            Основной алгоритм работает без дополнений. Здесь можно уточнить поиск; это не заменяет
            правила проверки ставок.
          </p>
        </fieldset>
        {error && (
          <p role="alert" className="air-error">
            {error}
          </p>
        )}
        <footer>
          <button type="submit" className="air-primary" disabled={busy}>
            {busy ? "Подождите…" : "Сохранить источник"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
function RateAnalysisWorkspace({
  csrfToken,
  currentUser,
  initialSettingsOpen = false
}: {
  csrfToken: string;
  currentUser?: CrmAuthenticatedUser;
  initialSettingsOpen?: boolean;
}) {
  const canWrite = currentUser?.permissions.includes("catalog.offer.write") ?? false;
  const canManage = currentUser?.permissions.includes("site.settings.manage") ?? false;
  const canApply =
    !!currentUser?.permissions.includes("catalog.product.write") &&
    !!currentUser.permissions.includes("catalog.version.publish");
  const [status, setStatus] = useState<AiAuditStatusResponse | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const actionPending = useRef(false);
  const revision = useRef(0);
  const [tab, setTab] = useState<"report" | "automatic" | "history" | "console">("report");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [runId, setRun] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(initialSettingsOpen);
  const [source, setSource] = useState<DepositAiConfig | null>(null);
  const [report, setReport] = useState<{
    runId?: string | undefined;
    product?: DepositAiConfig;
  } | null>(null);
  const openReport = (selection: NonNullable<typeof report>) => {
    setNotice("");
    setReport(selection);
  };
  const [logLevel, setLogLevel] = useState("all");
  const load = useCallback(
    async (signal?: AbortSignal) => {
      const requestRevision = ++revision.current;
      try {
        const data = await apiRequest<AiAuditStatusResponse>(
          `${ROOT}/status`,
          { signal: signal ?? null },
          csrfToken
        );
        if (!signal?.aborted && requestRevision === revision.current) {
          setStatus(data);
          setError("");
        }
      } catch (err) {
        if (!signal?.aborted && requestRevision === revision.current)
          setError(err instanceof Error ? err.message : "Не удалось получить отчёт");
      }
    },
    [csrfToken]
  );
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (controller.signal.aborted) return;
      await load(controller.signal);
      if (!controller.signal.aborted) timer = setTimeout(() => void poll(), 5000);
    };
    queueMicrotask(() => void poll());
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [load]);
  const act = async (label: string, operation: () => Promise<unknown>) => {
    if (actionPending.current) return;
    actionPending.current = true;
    setBusy(label);
    setError("");
    setNotice("");
    try {
      const result = await operation();
      setNotice(
        typeof result === "string"
          ? result
          : label === "apply"
            ? "Подтверждённая ставка применена и опубликована."
            : label === "start"
              ? "Проверка запущена. Отчёт обновляется автоматически."
              : "Выполнено."
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : "Ошибка операции";
      setNotice(
        err instanceof ApiTransportError
          ? `${message} Сверяем состояние с сервером; запрос автоматически не повторяется.`
          : message
      );
    } finally {
      await load();
      setBusy(null);
      actionPending.current = false;
    }
  };
  const active = status?.history.find((r) => r.status === "running");
  const locked = !!busy || !!active;
  const selectedRun = status?.history.find((r) => r.id === runId);
  const today = status?.dailyStats?.date ?? auditDayKey();
  const manualResults = new Map<string, { verdict: NonNullable<DepositAiConfig["lastResult"]> }>();
  const automaticResults = new Set<string>();
  for (const run of status?.history ?? [])
    if (run.triggeredBy !== "schedule")
      for (const item of run.items) {
        const previous = manualResults.get(item.offerPublicId);
        if (
          !previous ||
          Date.parse(item.verdict.checkedAt) > Date.parse(previous.verdict.checkedAt)
        )
          manualResults.set(item.offerPublicId, item);
      }
    else
      for (const item of run.items)
        automaticResults.add(`${item.offerPublicId}:${item.verdict.checkedAt}`);
  const rows: DepositAiConfig[] = selectedRun
    ? runProducts(selectedRun, status?.deposits ?? [])
    : (status?.deposits ?? []).map((deposit) => {
        const manual = manualResults.get(deposit.offerPublicId)?.verdict;
        const knownAutomatic = automaticResults.has(
          `${deposit.offerPublicId}:${deposit.lastResult?.checkedAt}`
        );
        const verdict = manual ?? (knownAutomatic ? null : (deposit.lastResult ?? null));
        return { ...deposit, lastResult: verdict, lastVerifiedAt: verdict?.checkedAt ?? null };
      });
  const latestReport =
    selectedRun ??
    status?.history.find(
      (run) =>
        run.status !== "running" &&
        (tab === "automatic" ? run.triggeredBy === "schedule" : run.triggeredBy !== "schedule")
    );
  const reportRun = status?.history.find((run) => run.id === report?.runId);
  const reportProducts = reportRun
    ? runProducts(reportRun, status?.deposits ?? []).filter(
        (deposit) => !report?.product || deposit.offerPublicId === report.product.offerPublicId
      )
    : report?.product
      ? [report.product]
      : [];
  const filtered = rows.filter((d) => {
    if (!`${d.bankName} ${d.productName}`.toLowerCase().includes(search.toLowerCase()))
      return false;
    const result = d.lastResult;
    if (filter === "changed")
      return result?.comparisons?.some((c) => c.status === "mismatch" && !c.application);
    if (filter === "attention")
      return (
        result &&
        (result.error ||
          conditionReviewNeedsAttention(result) ||
          result.scope !== "rates_only" ||
          result.comparisons?.some((c) => c.status === "unverified" || c.applicationError))
      );
    if (filter === "applied") return result?.comparisons?.some((c) => c.application);
    if (filter === "matched")
      return (
        result?.status === "matched" &&
        result.scope === "rates_only" &&
        !conditionReviewNeedsAttention(result)
      );
    if (filter === "unchecked") return !result;
    return true;
  });
  const groups = new Map<string, DepositAiConfig[]>();
  for (const deposit of filtered)
    groups.set(deposit.bankPublicId ?? deposit.bankName, [
      ...(groups.get(deposit.bankPublicId ?? deposit.bankName) ?? []),
      deposit
    ]);
  const pending = pendingRateApplications(status).filter(
    (target) => status?.history.find((run) => run.id === target.runId)?.triggeredBy !== "schedule"
  );
  const startBank = (bankPublicId: string) =>
    void act("start", () =>
      apiRequest(
        `${ROOT}/start-bank`,
        { method: "POST", body: JSON.stringify({ bankPublicId }) },
        csrfToken,
        30000
      )
    );
  const start = (id?: string) =>
    void act("start", () =>
      apiRequest(
        `${ROOT}/${id ? "start-single" : "run-all"}`,
        { method: "POST", ...(id ? { body: JSON.stringify({ offerPublicId: id }) } : {}) },
        csrfToken,
        30000
      )
    );
  const findRun = (d: DepositAiConfig) =>
    status?.history.find((r) =>
      r.items.some((i) => i.offerPublicId === d.offerPublicId && i.verdict === d.lastResult)
    ) ??
    status?.history.find((r) =>
      r.items.some(
        (i) =>
          i.offerPublicId === d.offerPublicId &&
          i.verdict.checkedAt === d.lastResult?.checkedAt &&
          (tab !== "report" || r.triggeredBy !== "schedule")
      )
    );
  const apply = (d: DepositAiConfig, c: AiAuditComparison) => {
    const run = findRun(d);
    if (!run) {
      setNotice("Отчёт не найден. Запустите новую проверку.");
      return;
    }
    void act("apply", () =>
      apiRequest(
        `${ROOT}/apply-rate`,
        {
          method: "POST",
          body: JSON.stringify({ runId: run.id, offerPublicId: d.offerPublicId, targetId: c.id })
        },
        csrfToken,
        30000
      )
    );
  };
  const applyAll = () =>
    void act("apply", async () => {
      let applied = 0;
      const failures: string[] = [];
      for (const target of pending) {
        try {
          await apiRequest(
            `${ROOT}/apply-rate`,
            {
              method: "POST",
              body: JSON.stringify({
                runId: target.runId,
                offerPublicId: target.offerPublicId,
                targetId: target.targetId
              })
            },
            csrfToken,
            30000
          );
          applied++;
        } catch (error) {
          if (error instanceof ApiTransportError)
            throw new Error(
              `Подтверждено применение ставок: ${applied}. Очередь остановлена: ${error.message} Сначала обновите отчёт; запрос автоматически не повторяется.`
            );
          failures.push(
            `${target.label}: ${error instanceof Error ? error.message : "Ошибка применения"}`
          );
        }
      }
      return `Применено ставок: ${applied}. Не применено: ${failures.length}.${failures.length ? " " + failures.join("; ") : ""}`;
    });
  const logs = (selectedRun?.logs ?? status?.recentLogs ?? []).filter(
    (log) =>
      (logLevel === "all" || log.level === logLevel) &&
      (!search ||
        `${log.message} ${JSON.stringify(log.context ?? {})}`
          .toLowerCase()
          .includes(search.toLowerCase()))
  );
  const diagnostics = () =>
    download(`rate-audit-${selectedRun?.id ?? "diagnostics"}.json`, {
      exportedAt: new Date().toISOString(),
      module: "rates_only",
      connection: status
        ? { provider: status.settings.provider, model: status.settings.model }
        : null,
      schedule: status?.scheduleStatus,
      runs: selectedRun ? [selectedRun] : status?.history,
      logs
    });
  return (
    <section className="air-workspace" aria-label="ИИ Анализ ставок">
      <header className="air-header">
        <div>
          <h2>Проверка ставок и условий</h2>
          <p>
            Автоматически — только ставки. Вручную — ставки и все условия. Изменять можно только
            ставки.
          </p>
        </div>
        <div className="air-actions">
          {latestReport && (
            <button
              onClick={() =>
                openReport({
                  runId: latestReport.id
                })
              }
            >
              Отчёт о проверке
            </button>
          )}
          <button onClick={() => void load()} disabled={!!busy}>
            Обновить
          </button>
          {canManage && status && (
            <button onClick={() => setSettingsOpen(true)}>Настройки ИИ</button>
          )}
          {canWrite && (
            <button className="air-primary" disabled={locked || !status} onClick={() => start()}>
              Проверить всё вручную
            </button>
          )}
        </div>
      </header>
      {error && (
        <div role="alert" className="air-error">
          {error}
          <button onClick={() => void load()}>Повторить загрузку</button>
        </div>
      )}
      {notice && (
        <div role="status" className="air-notice">
          {notice}
          <button aria-label="Скрыть сообщение" onClick={() => setNotice("")}>
            Скрыть
          </button>
        </div>
      )}
      {!status && !error && <p>Загрузка отчётов…</p>}
      {active && (
        <div className="air-progress" role="status">
          <div>
            <strong>
              Проверено продуктов: {active.completed} из {active.total}
            </strong>
            <span>
              {active.targets
                ?.filter((t) => t.state === "running")
                .map((t) => `${t.productName}: ${runningStage(t)}`)
                .join(" · ") || "Подготовка проверки"}
            </span>
          </div>
          <progress value={active.completed} max={active.total} />
          {canWrite && (
            <button
              disabled={!!busy}
              onClick={() =>
                void act("cancel", () =>
                  apiRequest(`${ROOT}/cancel`, { method: "POST" }, csrfToken)
                )
              }
            >
              Остановить
            </button>
          )}
        </div>
      )}
      {tab !== "automatic" && (
        <AiAuditDailySummary
          day={today}
          mode="manual"
          summary={
            status?.dailyStats?.manual ?? auditDaySummary(status?.history ?? [], today, "manual")
          }
        />
      )}
      <nav className="air-tabs" aria-label="Разделы анализа">
        {(
          [
            ["report", "Ручные проверки"],
            ["automatic", "Автоотчёты"],
            ["history", "История проверок"],
            ["console", "Консоль"]
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => {
              setTab(id);
              setRun("");
              setSearch("");
              setFilter("all");
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      {(tab === "report" || tab === "console") && (
        <div className="air-toolbar air-manual-toolbar">
          <input
            aria-label="Поиск по банку и продукту"
            placeholder="Найти банк или продукт"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select aria-label="Выбор отчёта" value={runId} onChange={(e) => setRun(e.target.value)}>
            <option value="">Последние результаты</option>
            {status?.history
              .filter((run) => tab !== "report" || run.triggeredBy !== "schedule")
              .map((run) => (
                <option key={run.id} value={run.id}>
                  {time(run.startedAt)} ·{" "}
                  {run.triggeredBy === "schedule" ? "Автопроверка" : "Ручная проверка"} ·{" "}
                  {run.completed}/{run.total}
                </option>
              ))}
          </select>
          {tab === "report" ? (
            <>
              <select
                aria-label="Результат проверки"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="all">Все результаты</option>
                <option value="changed">Ставка изменилась</option>
                <option value="attention">Требует внимания</option>
                <option value="applied">Ставка обновлена</option>
                <option value="matched">Без изменений</option>
                <option value="unchecked">Не проверены</option>
              </select>
              {canApply && (
                <button disabled={locked || !pending.length || !!runId} onClick={applyAll}>
                  Применить подтверждённые ({pending.length})
                </button>
              )}
            </>
          ) : (
            <>
              <select
                aria-label="Уровень журнала"
                value={logLevel}
                onChange={(e) => setLogLevel(e.target.value)}
              >
                <option value="all">Все события</option>
                <option value="error">Ошибки</option>
                <option value="warn">Предупреждения</option>
                <option value="info">Информация</option>
              </select>
              <button onClick={diagnostics}>Скачать диагностику</button>
            </>
          )}
        </div>
      )}
      {tab === "report" && (
        <div className="air-banks">
          {[...groups].map(([bank, products]) => (
            <details key={bank} className="air-bank">
              <summary>
                <strong>{products[0]?.bankName ?? bank}</strong>
                <span>{products.length} продуктов</span>
                {canWrite && products[0]?.bankPublicId && (
                  <button
                    disabled={locked}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      startBank(products[0]!.bankPublicId!);
                    }}
                  >
                    Проверить банк
                  </button>
                )}
              </summary>
              <div className="air-products">
                {products.map((d) => {
                  const verdict = d.lastResult;
                  const checking = active?.targets?.find(
                    (t) => t.offerPublicId === d.offerPublicId
                  );
                  return (
                    <article className="air-product" key={d.offerPublicId}>
                      <div className="air-product-heading">
                        <div>
                          <h3>{d.productName}</h3>
                          <small>
                            {d.currencyCode ?? ""}
                            {d.enabled ? "" : " · Автопроверка выключена"} ·{" "}
                            {time(d.lastVerifiedAt)}
                          </small>
                        </div>
                        <span
                          className={`air-status is-${conditionReviewNeedsAttention(verdict) ? "unverified" : (verdict?.status ?? "unchecked")}`}
                        >
                          {checking && ["running", "queued"].includes(checking.state)
                            ? checking.state === "running"
                              ? runningStage(checking)
                              : "В очереди"
                            : resultName(verdict)}
                        </span>
                        <div className="air-actions">
                          {verdict && (
                            <button
                              onClick={() =>
                                openReport({ runId: selectedRun?.id ?? findRun(d)?.id, product: d })
                              }
                            >
                              Отчёт
                            </button>
                          )}
                          {canWrite && (
                            <>
                              <button
                                disabled={
                                  locked ||
                                  !status?.deposits.some(
                                    (config) => config.offerPublicId === d.offerPublicId
                                  )
                                }
                                onClick={() => start(d.offerPublicId)}
                              >
                                Проверить вклад
                              </button>
                              <button
                                disabled={
                                  locked ||
                                  !status?.deposits.some(
                                    (current) => current.offerPublicId === d.offerPublicId
                                  )
                                }
                                onClick={() =>
                                  setSource(
                                    status?.deposits.find(
                                      (current) => current.offerPublicId === d.offerPublicId
                                    ) ?? d
                                  )
                                }
                              >
                                Источник
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      {verdict ? (
                        <p className="air-product-summary">{verdict.summary}</p>
                      ) : (
                        <p className="air-muted">
                          Результатов пока нет. Укажите источник и запустите проверку.
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            </details>
          ))}
          {!filtered.length && status && (
            <p className="air-empty">Нет продуктов по выбранным фильтрам.</p>
          )}
        </div>
      )}
      {tab === "automatic" && status && (
        <AiAutoReports
          history={status.history}
          today={today}
          onOpenRun={(run) => openReport({ runId: run.id })}
          onOpenProduct={(run, item) => {
            const product = runProducts(run, status.deposits).find(
              (deposit) => deposit.offerPublicId === item.offerPublicId
            );
            if (product) openReport({ runId: run.id, product });
          }}
        />
      )}
      {tab === "history" && (
        <div className="air-history">
          {status?.history.map((run) => (
            <HistoryRow
              key={run.id}
              run={run}
              onOpen={() => {
                openReport({ runId: run.id });
              }}
              onExport={() => download(`rate-audit-${run.id}.json`, run)}
            />
          ))}
          {!status?.history.length && <p className="air-empty">Проверок пока не было.</p>}
        </div>
      )}
      {tab === "console" && (
        <div className="air-console" aria-label="Журнал диагностики">
          {logs.map((log, i) => (
            <details key={`${log.timestamp}-${i}`}>
              <summary>
                <time>{time(log.timestamp)}</time>
                <span className={`air-log-level is-${log.level}`}>{log.level.toUpperCase()}</span>
                <span>{log.message}</span>
              </summary>
              {log.context ? (
                <pre>{JSON.stringify(log.context, null, 2)}</pre>
              ) : (
                <p>Дополнительных данных нет.</p>
              )}
            </details>
          ))}
          {!logs.length && <p>Событий по выбранным фильтрам нет.</p>}
        </div>
      )}
      {status && (
        <footer className="air-footer">
          Следующая автопроверка:{" "}
          {status.scheduleStatus.nextRunAt ? time(status.scheduleStatus.nextRunAt) : "выключена"} ·
          Автоприменение ставок: {status.settings.autoApplyChanges ? "включено" : "выключено"} ·
          Время московское
        </footer>
      )}
      {canManage && settingsOpen && status && (
        <AiRateSettings
          initial={status.settings}
          csrfToken={csrfToken}
          canAutoApply={canApply}
          onClose={() => setSettingsOpen(false)}
          onSaved={load}
        />
      )}
      {report && (
        <RateReportDialog
          products={reportProducts}
          run={reportRun}
          busy={locked}
          canApply={canApply && !!reportRun}
          notice={notice}
          error={error}
          onApply={apply}
          onClose={() => setReport(null)}
        />
      )}
      {source && (
        <ProductSource
          deposit={source}
          csrfToken={csrfToken}
          onClose={() => setSource(null)}
          onSaved={load}
        />
      )}
    </section>
  );
}
function HistoryRow({
  run,
  onOpen,
  onExport
}: {
  run: AiAuditRunRecord;
  onOpen: () => void;
  onExport: () => void;
}) {
  const applied = run.items.reduce(
    (sum, item) => sum + (item.verdict.comparisons?.filter((c) => c.application).length ?? 0),
    0
  );
  const conditionIssues = run.items.filter((item) =>
    conditionReviewNeedsAttention(item.verdict)
  ).length;
  return (
    <article>
      <div>
        <strong>{time(run.startedAt)}</strong>
        <p>
          {run.triggeredBy === "schedule"
            ? "По расписанию · Только ставки"
            : run.triggeredBy === "manual_bank"
              ? `Банк: ${run.bankName ?? "выбранный"} · Ставки и условия`
              : run.triggeredBy === "manual_single"
                ? "Отдельный вклад · Ставки и условия"
                : "Все продукты · Ставки и условия"}{" "}
          ·{" "}
          {run.status === "completed"
            ? "Завершено"
            : run.status === "running"
              ? "Выполняется"
              : run.status === "cancelled"
                ? "Остановлено"
                : "Прервано"}
        </p>
        <small>
          Проверено {run.completed}/{run.total} · Изменились: {run.mismatchCount} · Ошибок/сомнений:{" "}
          {run.errorCount} · Применено ставок: {applied}
          {!!conditionIssues && ` · Условия требуют внимания: ${conditionIssues} продуктов`}
        </small>
      </div>
      <div className="air-actions">
        <button onClick={onOpen}>Открыть отчёт</button>
        <button onClick={onExport}>Скачать отчёт</button>
      </div>
    </article>
  );
}

export function AiAnalysisWorkspace(props: {
  csrfToken: string;
  currentUser?: CrmAuthenticatedUser;
}) {
  const [view, setView] = useState<"automation" | "rates" | "settings">("automation");
  const section = view === "automation" ? "automation" : "rates";
  const canManage = props.currentUser?.permissions.includes("site.settings.manage") ?? false;
  return (
    <>
      <nav className="automation-switcher" aria-label="Управление каталогом">
        <button
          aria-current={section === "automation" ? "page" : undefined}
          onClick={() => setView("automation")}
        >
          Автономный каталог
        </button>
        <button
          aria-current={section === "rates" ? "page" : undefined}
          onClick={() => setView("rates")}
        >
          Проверка ставок
        </button>
        {section === "automation" && canManage && (
          <button onClick={() => setView("settings")}>Настройки ИИ</button>
        )}
      </nav>
      {section === "automation" ? (
        <CatalogAutomationWorkspace {...props} />
      ) : (
        <RateAnalysisWorkspace {...props} initialSettingsOpen={view === "settings"} />
      )}
    </>
  );
}
