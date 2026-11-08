"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CrmAuthenticatedUser } from "@bank-scanner/contracts/auth";
import type {
  AutomationSettings,
  AutomationRun,
  AutomationTask,
  AutomationStatus
} from "@bank-scanner/contracts/catalog-automation";
import { apiRequest, ApiRequestError, ApiTransportError } from "../lib/api";
import { downloadAuditReport } from "../lib/ai-rate-report";
import { isProductCardId } from "../lib/product-card-url";
import { CatalogAutomationProposal } from "./catalog-automation-proposal";
import "./catalog-automation-workspace.css";

const ROOT = "/crm/catalog-automation";
type BrowserFailure = {
  at: string;
  operation: "status" | "action" | "report" | "download";
  reason: string;
  status?: number;
  requestId?: string;
};
const stateLabels: Record<string, string> = {
  queued: "В очереди",
  running: "Выполняется",
  retry: "Повторная попытка",
  completed: "Завершено",
  attention: "Требует внимания",
  paused: "Приостановлено"
};

function sourceLink(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function AutomationSettingsDialog({
  status,
  csrfToken,
  reserveOnly,
  onClose,
  onSaved
}: {
  status: AutomationStatus;
  csrfToken: string;
  reserveOnly: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState(status.settings);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const patch = (value: Partial<AutomationSettings>) =>
    setForm((old) => {
      const next = { ...old, ...value };
      if ((value.discoverProducts || value.updateConditions) && next.maxModelCallsPerDay < 8)
        next.maxModelCallsPerDay = 8;
      return next;
    });
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const settings = reserveOnly
        ? {
            revision: form.revision,
            documentFallbackEnabled: form.documentFallbackEnabled,
            documentFallbackModel: form.documentFallbackModel
          }
        : form;
      await apiRequest(
        `${ROOT}/settings`,
        { method: "PATCH", body: JSON.stringify(settings) },
        csrfToken
      );
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сохранить настройки");
    } finally {
      setBusy(false);
    }
  };
  return (
    <dialog
      ref={dialog}
      className="air-dialog automation-settings"
      onCancel={onClose}
      aria-labelledby="automation-settings-title"
    >
      <form onSubmit={save}>
        <header>
          <div>
            <h2 id="automation-settings-title">
              {reserveOnly ? "Настройки резервной модели" : "Настройки автономного каталога"}
            </h2>
            <p>
              {reserveOnly
                ? "Подключение дополнительной модели для чтения сложных документов."
                : "Ежедневный поиск, обновления и допустимые действия для ваших банков."}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={busy}>
            Закрыть
          </button>
        </header>
        <fieldset hidden={reserveOnly} disabled={busy || reserveOnly}>
          <legend>Режим работы</legend>
          <label className="automation-checkbox">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(event) => patch({ enabled: event.target.checked })}
            />
            Выполнять ежедневные проверки
          </label>
          <label>
            Применение результатов
            <select
              value={form.mode}
              onChange={(event) =>
                patch({ mode: event.target.value as AutomationSettings["mode"] })
              }
            >
              <option value="review">Подготовить результаты для проверки</option>
              <option value="automatic">Применять подтверждённые изменения автоматически</option>
            </select>
          </label>
          <p>
            В режиме проверки предложения и подготовленные карточки доступны в CRM. Автоматический
            режим публикует изменения, прошедшие проверку источников.
          </p>
          <div className="automation-form-grid">
            <label>
              Время ежедневной проверки
              <input
                required
                type="time"
                value={form.timeOfDay}
                onChange={(event) => patch({ timeOfDay: event.target.value })}
              />
            </label>
            <label>
              Часовой пояс
              <input
                required
                value={form.timezone}
                onChange={(event) => patch({ timezone: event.target.value })}
                placeholder="Europe/Moscow"
              />
            </label>
          </div>
        </fieldset>
        <fieldset hidden={reserveOnly} disabled={busy || reserveOnly}>
          <legend>Действия системы</legend>
          {(
            [
              ["discoverProducts", "Находить и добавлять новые вклады и счета"],
              ["updateRates", "Проверять и обновлять ставки"],
              ["updateConditions", "Проверять и обновлять условия продукта"],
              ["archiveProducts", "Архивировать закрытые для открытия продукты"]
            ] as const
          ).map(([key, label]) => (
            <label className="automation-checkbox" key={key}>
              <input
                type="checkbox"
                checked={form[key]}
                disabled={key === "updateConditions" && !form.updateRates}
                onChange={(event) =>
                  patch({
                    [key]: event.target.checked,
                    ...(key === "updateRates" && !event.target.checked
                      ? { updateConditions: false }
                      : {})
                  })
                }
              />
              {label}
            </label>
          ))}
          <p>
            Условия проверяются вместе со ставками. Архивирование сохраняет историю карточки и
            основание закрытия в отчёте.
          </p>
        </fieldset>
        <fieldset disabled={busy}>
          <legend>Резервная модель для документов</legend>
          <label className="automation-checkbox">
            <input
              type="checkbox"
              checked={form.documentFallbackEnabled}
              onChange={(event) => patch({ documentFallbackEnabled: event.target.checked })}
            />
            Подключать резервную модель для сложных документов
          </label>
          <label>
            ID резервной модели
            <input
              required
              disabled={!form.documentFallbackEnabled}
              maxLength={200}
              pattern="[a-zA-Z0-9][a-zA-Z0-9._\\-]{0,199}"
              value={form.documentFallbackModel}
              onChange={(event) => patch({ documentFallbackModel: event.target.value })}
            />
          </label>
          <p>
            Рекомендуем Gemini 3.1 Pro. Резерв использует тот же шлюз и учитывается в дневном
            лимите. Фрагменты неразборчивых сканов сохраняются в отчёте для сверки с оригиналом.
          </p>
        </fieldset>
        <fieldset hidden={reserveOnly} disabled={busy || reserveOnly}>
          <legend>Банки для автоматизации</legend>
          <p>
            В списке активные банки из вашего каталога. Новые добавленные банки включаются
            автоматически при наличии официального сайта.
          </p>
          <div className="automation-bank-list">
            {status.banks.map((bank) => (
              <label className="automation-checkbox" key={bank.publicId}>
                <input
                  type="checkbox"
                  checked={!form.excludedBankIds.includes(bank.publicId)}
                  onChange={(event) =>
                    patch({
                      excludedBankIds: event.target.checked
                        ? form.excludedBankIds.filter((id) => id !== bank.publicId)
                        : [...form.excludedBankIds, bank.publicId]
                    })
                  }
                />
                <span>
                  {bank.name}
                  <small>{bank.websiteUrl || "Укажите официальный сайт в карточке банка"}</small>
                </span>
              </label>
            ))}
            {!status.banks.length && <p>Добавьте активный банк в разделе «Банки».</p>}
          </div>
        </fieldset>
        <fieldset hidden={reserveOnly} disabled={busy || reserveOnly}>
          <legend>Расходы и повторные попытки</legend>
          <div className="automation-form-grid">
            <label>
              Заданий в день
              <input
                required
                type="number"
                min="1"
                max="2000"
                value={form.maxTasksPerDay}
                onChange={(event) => patch({ maxTasksPerDay: Number(event.target.value) })}
              />
            </label>
            <label>
              Обращений к ИИ в день
              <input
                required
                type="number"
                min={form.discoverProducts || form.updateConditions ? 8 : 1}
                max="10000"
                value={form.maxModelCallsPerDay}
                onChange={(event) => patch({ maxModelCallsPerDay: Number(event.target.value) })}
              />
            </label>
            <label>
              Продуктов за одну порцию
              <input
                required
                type="number"
                min="1"
                max="500"
                value={form.maxProductsPerBank}
                onChange={(event) => patch({ maxProductsPerBank: Number(event.target.value) })}
              />
            </label>
            <label>
              Попыток на задание
              <input
                required
                type="number"
                min="1"
                max="5"
                value={form.maxAttempts}
                onChange={(event) => patch({ maxAttempts: Number(event.target.value) })}
              />
            </label>
          </div>
          {(form.discoverProducts || form.updateConditions) && (
            <p>
              Для поиска и полной сверки нужно минимум 8 запросов в день, чтобы закончить один
              продукт.
            </p>
          )}
          <p>
            Модель и ключ задаются в настройках проверки ставок. Система повторяет неудачные задания
            с паузой и фиксирует результат каждой попытки.
          </p>
        </fieldset>
        {error && (
          <p role="alert" className="air-error">
            {error}
          </p>
        )}
        <footer>
          <button type="submit" className="air-primary" disabled={busy}>
            {busy ? "Сохранение…" : "Сохранить настройки"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}

export function CatalogAutomationWorkspace({
  csrfToken,
  currentUser
}: {
  csrfToken: string;
  currentUser?: CrmAuthenticatedUser;
}) {
  const [status, setStatus] = useState<AutomationStatus | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [settingsView, setSettingsView] = useState<"general" | "reserve" | null>(() =>
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("aiSettings") === "reserve"
      ? "reserve"
      : null
  );
  const [selectedRunId, setSelectedRunId] = useState("");
  const [report, setReport] = useState<{ run: AutomationRun; tasks: AutomationTask[] } | null>(
    null
  );
  const [reportError, setReportError] = useState("");
  const [reportRefresh, setReportRefresh] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportingDiagnostics, setExportingDiagnostics] = useState(false);
  const failures = useRef<BrowserFailure[]>([]);
  const recordFailure = useCallback((operation: BrowserFailure["operation"], failure: unknown) => {
    if (failure instanceof ApiTransportError && failure.kind === "cancelled") return;
    const entry: BrowserFailure = {
      at: new Date().toISOString(),
      operation,
      reason: failure instanceof ApiTransportError ? failure.kind :
        failure instanceof ApiRequestError ? "http_error" : "unexpected"
    };
    if (failure instanceof ApiRequestError) entry.status = failure.status;
    if ((failure instanceof ApiRequestError || failure instanceof ApiTransportError) && failure.requestId)
      entry.requestId = failure.requestId;
    failures.current = [...failures.current.slice(-39), entry];
  }, []);
  const pendingAction = useRef(false);
  const canManage = [
    "site.settings.manage",
    "catalog.offer.write",
    "catalog.product.write",
    "catalog.version.publish"
  ].every((permission) => currentUser?.permissions.includes(permission));
  const canPause = currentUser?.permissions.includes("site.settings.manage") ?? false;
  const closeSettings = () => {
    setSettingsView(null);
    const url = new URL(window.location.href);
    if (url.searchParams.get("aiSettings") === "reserve") {
      url.searchParams.delete("aiSettings");
      window.history.replaceState(null, "", url);
    }
  };
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await apiRequest<AutomationStatus>(`${ROOT}/status`, {
        signal: signal ?? null
      });
      if (!signal?.aborted) {
        setStatus(result);
        setError("");
      }
    } catch (err) {
      if (signal?.aborted || (err instanceof ApiTransportError && err.kind === "cancelled")) return;
      recordFailure("status", err);
      setError(err instanceof Error ? err.message : "Не удалось загрузить автономный каталог");
    }
  }, [recordFailure]);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (!document.hidden) await load(controller.signal);
      if (!controller.signal.aborted) timer = setTimeout(() => void poll(), 10000);
    };
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [load]);
  const act = async (path: string, success: string) => {
    if (pendingAction.current) return;
    pendingAction.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{ runId?: string }>(
        `${ROOT}/${path}`,
        { method: "POST" },
        csrfToken
      );
      if (result?.runId) setSelectedRunId(result.runId);
      setNotice(success);
      await load();
    } catch (err) {
      recordFailure("action", err);
      setError(err instanceof Error ? err.message : "Действие не выполнено");
    } finally {
      pendingAction.current = false;
      setBusy(false);
    }
  };
  const formatTime = (value: string) =>
    new Date(value).toLocaleString("ru-RU", {
      timeZone: status?.settings.timezone ?? "Europe/Moscow",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  const selectedRun = status?.runs.find((run) => run.id === selectedRunId) ?? status?.runs[0];
  const reportRunId = selectedRun?.id;
  const reportVersion = selectedRun
    ? `${selectedRun.status}-${selectedRun.total}-${selectedRun.completed}-${selectedRun.failed}`
    : "";
  useEffect(() => {
    if (!reportRunId) return;
    const controller = new AbortController();
    void apiRequest<{ run: AutomationRun; tasks: AutomationTask[] }>(
      `${ROOT}/runs/${reportRunId}/report`,
      { signal: controller.signal }
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        setReport(result);
        setReportError("");
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          recordFailure("report", err);
          setReportError(err instanceof Error ? err.message : "Не удалось загрузить полный отчёт");
        }
      });
    return () => controller.abort();
  }, [reportRunId, reportVersion, reportRefresh, recordFailure]);
  const currentTasks = new Map(status?.tasks.map((task) => [task.id, task]));
  const tasks =
    report && report.run.id === reportRunId
      ? report.tasks.map((task) => {
          const current = currentTasks.get(task.id);
          if (!current) return task;
          const storedEvents = new Map(
            task.events.map((event) => [`${event.at}-${event.action}-${event.message}`, event])
          );
          return {
            ...task,
            ...current,
            events: current.events.map((event) => {
              const stored = storedEvents.get(`${event.at}-${event.action}-${event.message}`);
              return { ...event, details: { ...stored?.details, ...event.details } };
            })
          };
        })
      : (status?.tasks.filter((task) => task.runId === reportRunId) ?? []);
  const exportReport = async () => {
    if (!reportRunId || exporting) return;
    setExporting(true);
    setReportError("");
    try {
      const result = await apiRequest<{ run: AutomationRun; tasks: AutomationTask[] }>(
        `${ROOT}/runs/${reportRunId}/report`
      );
      downloadAuditReport(`catalog-automation-${reportRunId}.json`, result);
    } catch (err) {
      recordFailure("download", err);
      setReportError(err instanceof Error ? err.message : "Не удалось скачать полный отчёт");
    } finally {
      setExporting(false);
    }
  };
  const exportDiagnostics = async () => {
    if (exportingDiagnostics) return;
    setExportingDiagnostics(true);
    try {
      let server: unknown;
      if (reportRunId) {
        try {
          server = await apiRequest<unknown>(`${ROOT}/runs/${reportRunId}/diagnostics`, {}, undefined, 4000);
        } catch (err) {
          recordFailure("download", err);
        }
      }
      const generatedAt = new Date().toISOString();
      downloadAuditReport(`procentplus-logs-${reportRunId ?? generatedAt.slice(0, 10)}.json`, {
        schema: "procentplus-crm-diagnostics-v1",
        generatedAt,
        selectedRunId: reportRunId ?? null,
        server: server ?? null,
        scheduler: status ? {
          enabled: status.settings.enabled, mode: status.settings.mode,
          timeOfDay: status.settings.timeOfDay, timezone: status.settings.timezone,
          ...status.summary
        } : null,
        browserFailures: failures.current
      });
    } finally {
      setExportingDiagnostics(false);
    }
  };
  const includedBanks =
    status?.banks.filter((bank) => !status.settings.excludedBankIds.includes(bank.publicId)) ?? [];
  return (
    <section className="air-workspace automation-workspace" aria-label="Автономный каталог">
      <header className="air-header">
        <div>
          <h2>Автономный каталог</h2>
          <p>Поиск вкладов и счетов, ежедневная актуализация и отчёты по добавленным банкам.</p>
        </div>
        <div className="air-actions">
          <button
            disabled={busy}
            onClick={() => {
              void load();
              setReportRefresh((value) => value + 1);
            }}
          >
            Обновить отчёт
          </button>
          <button type="button" disabled={exportingDiagnostics} onClick={() => void exportDiagnostics()}>
            {exportingDiagnostics ? "Подготовка логов…" : "Скачать логи"}
          </button>
          {canManage && status && (
            <button disabled={busy} onClick={() => setSettingsView("general")}>
              Настройки автоматизации
            </button>
          )}
          {canManage && status && (
            <button disabled={busy} onClick={() => setSettingsView("reserve")}>
              Резервная модель
            </button>
          )}
          {canManage && status && (
            <button
              className="air-primary"
              disabled={busy}
              onClick={() =>
                void act("run", "Проверка поставлена в очередь. Отчёт обновляется автоматически.")
              }
            >
              Запустить сейчас
            </button>
          )}
          {canPause && status && (
            <button
              disabled={
                busy ||
                (!status.settings.enabled && !status.summary.running && !status.summary.queued)
              }
              onClick={() =>
                void act("pause", "Автоматизация приостановлена. Состояние заданий сохранено.")
              }
            >
              Приостановить
            </button>
          )}
        </div>
      </header>
      {error && (
        <div className="air-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="air-notice" role="status">
          {notice}
          <button onClick={() => setNotice("")}>Скрыть</button>
        </div>
      )}
      {!status && !error && <p role="status">Загрузка настроек и отчётов…</p>}
      {status && (
        <>
          <div className="automation-state">
            <div>
              <strong>
                {status.settings.enabled
                  ? "Ежедневные проверки включены"
                  : "Ежедневные проверки выключены"}
              </strong>
              <p>
                {status.settings.mode === "automatic"
                  ? "Подтверждённые изменения применяются автоматически"
                  : "Результаты подготавливаются для проверки в CRM"}
              </p>
            </div>
            <div>
              <strong>
                {status.summary.nextRunAt
                  ? formatTime(status.summary.nextRunAt)
                  : "Расписание выключено"}
              </strong>
              <p>Следующий запуск · {status.settings.timezone}</p>
            </div>
          </div>
          <div className="automation-stats" aria-label="Состояние автоматизации">
            <div>
              <strong>{includedBanks.length}</strong>
              <span>банков выбрано</span>
            </div>
            <div>
              <strong>{status.summary.queued}</strong>
              <span>заданий в очереди</span>
            </div>
            <div>
              <strong>{status.summary.running}</strong>
              <span>выполняется</span>
            </div>
            <div>
              <strong>{status.summary.attention}</strong>
              <span>требуют внимания</span>
            </div>
            <div>
              <strong>
                {status.summary.modelCallsToday}{" "}
                <small>/ {status.settings.maxModelCallsPerDay}</small>
              </strong>
              <span>обращений к ИИ сегодня</span>
            </div>
          </div>
          {includedBanks.some((bank) => !bank.websiteUrl) && (
            <p className="air-notice">
              Для поиска продуктов укажите официальный сайт в карточках банков{" "}
              {includedBanks
                .filter((bank) => !bank.websiteUrl)
                .map((bank) => bank.name)
                .join(", ")}
              .
            </p>
          )}
          <div className="automation-report-header">
            <div>
              <h3>Что сделала система</h3>
              <p>История запусков, источники и результаты повторных попыток.</p>
            </div>
            {status.runs.length > 0 && (
              <div className="air-actions">
                <select
                  aria-label="Выбрать запуск автономного каталога"
                  value={selectedRun?.id ?? ""}
                  onChange={(event) => setSelectedRunId(event.target.value)}
                >
                  {status.runs.map((run) => (
                    <option key={run.id} value={run.id}>
                      {formatTime(run.createdAt)} ·{" "}
                      {run.trigger === "schedule" ? "По расписанию" : "Ручной запуск"} ·{" "}
                      {stateLabels[run.status] ?? run.status}
                    </option>
                  ))}
                </select>
                <button disabled={exporting} onClick={() => void exportReport()}>
                  {exporting ? "Подготовка отчёта…" : "Скачать отчёт"}
                </button>
              </div>
            )}
          </div>
          {selectedRun && (
            <p className="automation-run-summary">
              {stateLabels[selectedRun.status] ?? selectedRun.status} · Завершено{" "}
              {selectedRun.completed} из {selectedRun.total} · Требуют внимания {selectedRun.failed}
            </p>
          )}
          {reportError && (
            <p className="air-error" role="alert">
              {reportError}
            </p>
          )}
          {selectedRun && report?.run.id !== selectedRun.id && !reportError && (
            <p role="status">Загрузка полного отчёта…</p>
          )}
          <div className="automation-tasks">
            {tasks.map((task) => (
              <details
                className="automation-task"
                key={task.id}
                open={task.status === "attention" || task.status === "running"}
              >
                <summary>
                  <span>
                    <strong>{task.bankName}</strong>
                    <small>
                      {task.kind === "discover"
                        ? "Поиск новых вкладов и счетов"
                        : "Актуализация продуктов"}
                    </small>
                  </span>
                  <span className={`automation-status is-${task.status}`}>
                    {stateLabels[task.status] ?? task.status}
                  </span>
                </summary>
                <div className="automation-task-body">
                  <p>
                    Попыток выполнено {task.attempts}
                    {task.status === "retry" && task.nextAttemptAt
                      ? ` · Следующая ${formatTime(task.nextAttemptAt)}`
                      : ""}
                  </p>
                  {task.lastError && <p className="air-error">{task.lastError}</p>}
                  <ol className="automation-events">
                    {task.events.map((event, index) => (
                      <li key={`${event.at}-${index}`} className={`is-${event.level}`}>
                        <time dateTime={event.at}>{formatTime(event.at)}</time>
                        <div>
                          {event.productName && <strong>{event.productName}</strong>}
                          <p>{event.message}</p>
                          <CatalogAutomationProposal details={event.details} />
                          {sourceLink(event.sourceUrl) && (
                            <a
                              href={sourceLink(event.sourceUrl)}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              Открыть источник банка ↗
                            </a>
                          )}
                          {typeof event.details?.draftPublicId === "string" &&
                            isProductCardId(event.details.draftPublicId) && (
                              <a
                                className="automation-card-link"
                                href={`?card=${event.details.draftPublicId}#products`}
                              >
                                Открыть карточку в CRM
                              </a>
                            )}
                        </div>
                      </li>
                    ))}
                  </ol>
                  {!task.events.length && (
                    <p>
                      {task.status === "queued"
                        ? "Задание ожидает запуска."
                        : "Подробности появятся после обработки."}
                    </p>
                  )}
                  {canManage && task.status === "attention" && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        void act(
                          `tasks/${task.id}/retry`,
                          "Задание поставлено на повторную обработку."
                        )
                      }
                    >
                      Повторить задание
                    </button>
                  )}
                </div>
              </details>
            ))}
            {!status.runs.length && (
              <div className="air-empty">
                <h3>Запусков пока нет</h3>
                <p>
                  Выберите действия в настройках и запустите первую проверку. Отчёты будут
                  появляться здесь.
                </p>
              </div>
            )}
            {selectedRun && report?.run.id === selectedRun.id && !tasks.length && (
              <p className="air-empty">
                У этого запуска пока нет заданий. Проверьте выбранные действия и список банков.
              </p>
            )}
          </div>
        </>
      )}
      {settingsView === "reserve" && !canManage && (
        <p className="air-error" role="alert">
          Для изменения резервной модели нужны права на управление автоматизацией.
        </p>
      )}
      {canManage && settingsView && status && (
        <AutomationSettingsDialog
          status={status}
          csrfToken={csrfToken}
          reserveOnly={settingsView === "reserve"}
          onClose={closeSettings}
          onSaved={load}
        />
      )}
    </section>
  );
}
