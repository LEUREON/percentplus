"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CrmAuthenticatedUser } from "@bank-scanner/contracts/auth";
import type {
  AiAuditorSettings,
  AiAuditStatusResponse,
  AiAuditVerdict,
  DepositAiConfig,
  TestConnectionResponse
} from "@bank-scanner/contracts/ai-rate-auditor";
import { apiRequest } from "../lib/api";
import "./ai-analysis-workspace.css";

interface AiAnalysisWorkspaceProps {
  csrfToken: string;
  currentUser?: CrmAuthenticatedUser;
}

const DAYS_OF_WEEK = [
  { id: 1, label: "Пн" },
  { id: 2, label: "Вт" },
  { id: 3, label: "Ср" },
  { id: 4, label: "Чт" },
  { id: 5, label: "Пт" },
  { id: 6, label: "Сб" },
  { id: 7, label: "Вс" }
];

export function AiAnalysisWorkspace({ csrfToken }: AiAnalysisWorkspaceProps) {
  const [status, setStatus] = useState<AiAuditStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"deposits" | "history" | "logs" | "settings">("deposits");

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "matched" | "mismatch" | "error" | "not_checked">("all");
  const [onlyMismatched, setOnlyMismatched] = useState(false);

  // Deposit drawer state
  const [editingDeposit, setEditingDeposit] = useState<DepositAiConfig | null>(null);
  const [drawerPrompt, setDrawerPrompt] = useState("");
  const [drawerUrl, setDrawerUrl] = useState("");
  const [drawerFileId, setDrawerFileId] = useState<string | null>(null);
  const [drawerFileName, setDrawerFileName] = useState<string | null>(null);
  const [drawerEnabled, setDrawerEnabled] = useState(true);
  const [drawerSaving, setDrawerSaving] = useState(false);
  const [drawerUploading, setDrawerUploading] = useState(false);
  const [drawerSingleChecking, setDrawerSingleChecking] = useState(false);
  const [drawerVerdict, setDrawerVerdict] = useState<AiAuditVerdict | null>(null);

  // File upload input ref
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Single checking indicator on list
  const [checkingSingleId, setCheckingSingleId] = useState<string | null>(null);

  // Batch run state
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{
    total: number;
    completed: number;
    matched: number;
    mismatched: number;
    errors: number;
    currentProduct?: string;
  } | null>(null);

  // Settings form state
  const [settingsForm, setSettingsForm] = useState<AiAuditorSettings | null>(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [testConnLoading, setTestConnLoading] = useState(false);
  const [testConnResult, setTestConnResult] = useState<TestConnectionResponse | null>(null);

  // Expanded history row
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);

  // Load status
  const loadStatus = useCallback(async () => {
    try {
      const res = await apiRequest<AiAuditStatusResponse>(
        "/crm/ai-rate-auditor/status",
        { method: "GET" },
        csrfToken
      );
      setStatus(res);
      setSettingsForm(res.settings);
      setBatchRunning(res.scheduleStatus.isRunning);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить данные ИИ анализа");
    } finally {
      setLoading(false);
    }
  }, [csrfToken]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  // Polling for active batch run
  useEffect(() => {
    if (!batchRunning) return;

    const interval = setInterval(async () => {
      try {
        const progressRes = await apiRequest<{
          activeRun: {
            runId: string;
            total: number;
            completed: number;
            matched: number;
            mismatched: number;
            errors: number;
            currentProduct?: string;
          } | null;
        }>("/crm/ai-rate-auditor/run-progress", { method: "GET" }, csrfToken);

        if (progressRes.activeRun) {
          setBatchProgress(progressRes.activeRun);
        } else {
          // Finished
          setBatchRunning(false);
          setBatchProgress(null);
          setNotice("Пакетная проверка успешно завершена!");
          void loadStatus();
        }
      } catch {
        // ignore polling errors
      }
    }, 1500);

    return () => clearInterval(interval);
  }, [batchRunning, csrfToken, loadStatus]);

  // Filtered deposits
  const filteredDeposits = useMemo(() => {
    if (!status?.deposits) return [];
    return status.deposits.filter((dep) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesName = dep.productName.toLowerCase().includes(q);
        const matchesBank = dep.bankName.toLowerCase().includes(q);
        if (!matchesName && !matchesBank) return false;
      }
      if (onlyMismatched && dep.lastStatus !== "mismatch") {
        return false;
      }
      if (statusFilter !== "all" && dep.lastStatus !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [status?.deposits, searchQuery, statusFilter, onlyMismatched]);

  // Open edit drawer for a deposit
  const handleOpenDrawer = (dep: DepositAiConfig) => {
    setEditingDeposit(dep);
    setDrawerPrompt(dep.customPrompt);
    setDrawerUrl(dep.sourceUrl);
    setDrawerFileId(dep.fileId ?? null);
    setDrawerFileName(dep.fileName ?? null);
    setDrawerEnabled(dep.enabled);
    setDrawerVerdict(dep.lastResult ?? null);
  };

  // Close drawer
  const handleCloseDrawer = () => {
    setEditingDeposit(null);
    setDrawerVerdict(null);
  };

  // Save drawer settings
  const handleSaveDrawer = async () => {
    if (!editingDeposit) return;
    setDrawerSaving(true);
    try {
      await apiRequest(
        `/crm/ai-rate-auditor/deposits/${editingDeposit.offerPublicId}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            customPrompt: drawerPrompt,
            sourceUrl: drawerUrl,
            fileId: drawerFileId,
            fileName: drawerFileName,
            enabled: drawerEnabled
          })
        },
        csrfToken
      );
      setNotice(`Параметры для "${editingDeposit.productName}" сохранены`);
      await loadStatus();
      handleCloseDrawer();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Ошибка при сохранении");
    } finally {
      setDrawerSaving(false);
    }
  };

  // Upload document file directly to /crm/common-files
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 20_000_000) {
      alert("Файл слишком большой. Максимальный размер 20 МБ.");
      return;
    }

    setDrawerUploading(true);
    try {
      const buffer = await file.arrayBuffer();
      const base64 = Buffer.from(buffer).toString("base64");
      const res = await apiRequest<{ publicId: string }>(
        "/crm/common-files",
        {
          method: "POST",
          body: JSON.stringify({
            dataBase64: base64,
            mimeType: file.type || "application/octet-stream",
            fileName: file.name
          })
        },
        csrfToken
      );

      setDrawerFileId(res.publicId);
      setDrawerFileName(file.name);
      setNotice(`Файл "${file.name}" успешно загружен и прикреплен`);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Не удалось загрузить файл");
    } finally {
      setDrawerUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Quick single check from list
  const handleQuickCheck = async (dep: DepositAiConfig) => {
    if (!dep.sourceUrl && !dep.fileId) {
      alert("Сначала настройте URL источника или прикрепите файл для этого вклада.");
      handleOpenDrawer(dep);
      return;
    }

    setCheckingSingleId(dep.offerPublicId);
    try {
      const verdict = await apiRequest<AiAuditVerdict>(
        "/crm/ai-rate-auditor/verify-single",
        {
          method: "POST",
          body: JSON.stringify({
            offerPublicId: dep.offerPublicId
          })
        },
        csrfToken,
        60000 // 60s timeout for AI call
      );

      setNotice(
        verdict.status === "matched"
          ? `✅ Ставка ${dep.productName} подтверждена (${verdict.detectedRate}%)`
          : verdict.status === "mismatch"
            ? `⚠️ Найдено расхождение для ${dep.productName}: в базе ${verdict.currentRate}%, найдено ${verdict.detectedRate}%`
            : `❌ Ошибка проверки для ${dep.productName}: ${verdict.summary}`
      );
      await loadStatus();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Ошибка при проверке");
    } finally {
      setCheckingSingleId(null);
    }
  };

  // Single check from inside drawer
  const handleDrawerCheckNow = async () => {
    if (!editingDeposit) return;
    if (!drawerUrl && !drawerFileId) {
      alert("Укажите ссылку на сайт банка или прикрепите файл тарифов");
      return;
    }

    setDrawerSingleChecking(true);
    try {
      const verdict = await apiRequest<AiAuditVerdict>(
        "/crm/ai-rate-auditor/verify-single",
        {
          method: "POST",
          body: JSON.stringify({
            offerPublicId: editingDeposit.offerPublicId,
            customPrompt: drawerPrompt,
            sourceUrl: drawerUrl,
            fileId: drawerFileId
          })
        },
        csrfToken,
        60000
      );
      setDrawerVerdict(verdict);
      await loadStatus();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Ошибка при проверке");
    } finally {
      setDrawerSingleChecking(false);
    }
  };

  // Trigger Run All Batch
  const handleRunAll = async () => {
    if (!status?.deposits.some((d) => d.enabled && (d.sourceUrl || d.fileId))) {
      alert("Нет активных вкладов с настроенными источниками. Настройте хотя бы один вклад.");
      return;
    }

    setBatchRunning(true);
    try {
      await apiRequest(
        "/crm/ai-rate-auditor/run-all",
        { method: "POST", body: "{}" },
        csrfToken
      );
      setNotice("Пакетная проверка запущена в фоновом режиме");
    } catch (err) {
      setBatchRunning(false);
      alert(err instanceof Error ? err.message : "Не удалось запустить пакетную проверку");
    }
  };

  // Test connection in settings
  const handleTestConnection = async () => {
    if (!settingsForm) return;
    setTestConnLoading(true);
    setTestConnResult(null);
    try {
      const res = await apiRequest<TestConnectionResponse>(
        "/crm/ai-rate-auditor/test-connection",
        {
          method: "POST",
          body: JSON.stringify({
            provider: settingsForm.provider,
            apiKey: settingsForm.apiKey,
            baseUrl: settingsForm.baseUrl,
            model: settingsForm.model
          })
        },
        csrfToken,
        25000
      );
      setTestConnResult(res);
    } catch (err) {
      setTestConnResult({
        success: false,
        message: "Сетевая ошибка при проверке подключения",
        latencyMs: 0,
        error: err instanceof Error ? err.message : String(err)
      });
    } finally {
      setTestConnLoading(false);
    }
  };

  // Save Settings
  const handleSaveSettings = async () => {
    if (!settingsForm) return;
    setSettingsSaving(true);
    try {
      const updated = await apiRequest<AiAuditorSettings>(
        "/crm/ai-rate-auditor/settings",
        {
          method: "PATCH",
          body: JSON.stringify(settingsForm)
        },
        csrfToken
      );
      setSettingsForm(updated);
      setNotice("Настройки подключения и расписания сохранены");
      await loadStatus();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Ошибка при сохранении настроек");
    } finally {
      setSettingsSaving(false);
    }
  };

  // Clear logs
  const handleClearLogs = async () => {
    if (!confirm("Очистить журнал логов?")) return;
    try {
      await apiRequest("/crm/ai-rate-auditor/logs", { method: "DELETE" }, csrfToken);
      setNotice("Журнал логов очищен");
      await loadStatus();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Не удалось очистить логи");
    }
  };

  // Prompt chips templates
  const insertPromptChip = (text: string) => {
    setDrawerPrompt((prev) => (prev ? `${prev}\n${text}` : text));
  };

  if (loading) {
    return (
      <div className="ai-analysis" style={{ justifyContent: "center", alignItems: "center" }}>
        <p style={{ color: "#6b7280" }}>Загрузка модуля ИИ анализа…</p>
      </div>
    );
  }

  return (
    <div className="ai-analysis">
      {/* Header Card */}
      <div className="ai-header-card">
        <div>
          <h2>🤖 ИИ Анализ ставок</h2>
          <p>
            Автоматическая сверка ставок с официальными сайтами банков, тарифными PDF, Word и Excel
            документами
          </p>

          <div className="ai-stats-bar">
            <span className="ai-stat-badge">
              <span className="ai-stat-dot" style={{ background: "#6b7280" }} />
              Всего вкладов: {status?.stats.totalConfigured ?? 0}
            </span>
            <span className="ai-stat-badge is-matched">
              <span className="ai-stat-dot" />
              Подтверждены: {status?.stats.matched ?? 0}
            </span>
            <span className="ai-stat-badge is-mismatch">
              <span className="ai-stat-dot" />
              Расхождения: {status?.stats.mismatched ?? 0}
            </span>
            <span className="ai-stat-badge is-error">
              <span className="ai-stat-dot" />
              Ошибки: {status?.stats.errors ?? 0}
            </span>
            <span className="ai-stat-badge">
              <span className="ai-stat-dot" style={{ background: "#9ca3af" }} />
              Не проверено: {status?.stats.notChecked ?? 0}
            </span>
          </div>
        </div>

        <div className="ai-actions-bar">
          <button
            className="ai-btn-secondary"
            onClick={() => setActiveTab("settings")}
            type="button"
          >
            ⚙️ Настройки и шлюз
          </button>
          <button
            className="ai-btn-primary"
            disabled={batchRunning}
            onClick={() => void handleRunAll()}
            type="button"
          >
            {batchRunning ? "⏳ Проверка выполняется…" : "▶️ Проверить все вклады"}
          </button>
        </div>
      </div>

      {/* Notices */}
      {error && (
        <div className="page-message page-message--error" role="alert">
          {error}
          <button onClick={() => setError(null)} type="button">
            ×
          </button>
        </div>
      )}
      {notice && (
        <div className="page-message" role="status">
          {notice}
          <button onClick={() => setNotice(null)} type="button">
            ×
          </button>
        </div>
      )}

      {/* Live Batch Progress Banner */}
      {batchRunning && batchProgress && (
        <div className="ai-progress-banner">
          <div className="ai-progress-header">
            <span>
              🔍 Пакетная проверка: {batchProgress.completed} из {batchProgress.total} вкладов
              {batchProgress.currentProduct ? ` (${batchProgress.currentProduct})` : ""}
            </span>
            <span>
              {Math.round((batchProgress.completed / Math.max(batchProgress.total, 1)) * 100)}%
            </span>
          </div>
          <div className="ai-progress-track">
            <div
              className="ai-progress-bar"
              style={{
                width: `${(batchProgress.completed / Math.max(batchProgress.total, 1)) * 100}%`
              }}
            />
          </div>
          <div style={{ fontSize: "12px", color: "#166534", display: "flex", gap: "16px" }}>
            <span>✅ Совпадает: {batchProgress.matched}</span>
            <span>⚠️ Расхождений: {batchProgress.mismatched}</span>
            <span>❌ Ошибок: {batchProgress.errors}</span>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="ai-tabs">
        <button
          className={`ai-tab-btn${activeTab === "deposits" ? " is-active" : ""}`}
          onClick={() => setActiveTab("deposits")}
          type="button"
        >
          Карточки вкладов и промпты ({status?.deposits.length ?? 0})
        </button>
        <button
          className={`ai-tab-btn${activeTab === "history" ? " is-active" : ""}`}
          onClick={() => setActiveTab("history")}
          type="button"
        >
          История запусков ({status?.history.length ?? 0})
        </button>
        <button
          className={`ai-tab-btn${activeTab === "logs" ? " is-active" : ""}`}
          onClick={() => setActiveTab("logs")}
          type="button"
        >
          Логи и консоль ({status?.recentLogs.length ?? 0})
        </button>
        <button
          className={`ai-tab-btn${activeTab === "settings" ? " is-active" : ""}`}
          onClick={() => setActiveTab("settings")}
          type="button"
        >
          Настройки подключения и расписание
        </button>
      </div>

      {/* TAB 1: DEPOSITS & PROMPTS */}
      {activeTab === "deposits" && (
        <>
          <div className="ai-filters-row">
            <input
              className="ai-search-input"
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="🔍 Поиск по банку или названию вклада…"
              value={searchQuery}
            />

            <select
              className="ai-search-input"
              onChange={(e) =>
                setStatusFilter(
                  e.target.value as "all" | "matched" | "mismatch" | "error" | "not_checked"
                )
              }
              style={{ maxWidth: "220px", flex: "none" }}
              value={statusFilter}
            >
              <option value="all">Все статусы</option>
              <option value="matched">✅ Подтверждена</option>
              <option value="mismatch">⚠️ Расхождение</option>
              <option value="error">❌ Ошибка</option>
              <option value="not_checked">⚪ Не проверено</option>
            </select>

            <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "14px", cursor: "pointer" }}>
              <input
                checked={onlyMismatched}
                onChange={(e) => setOnlyMismatched(e.target.checked)}
                type="checkbox"
              />
              <span>Только расхождения</span>
            </label>
          </div>

          <div className="ai-table-wrap">
            <table className="ai-table">
              <thead>
                <tr>
                  <th>Банк и вклад</th>
                  <th>Ставка в базе</th>
                  <th>Статус ИИ проверки</th>
                  <th>Источник</th>
                  <th>Индивидуальный промпт</th>
                  <th>Дата проверки</th>
                  <th style={{ textAlign: "right" }}>Действия</th>
                </tr>
              </thead>
              <tbody>
                {filteredDeposits.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", padding: "32px", color: "#6b7280" }}>
                      Вклады по заданным фильтрам не найдены.
                    </td>
                  </tr>
                ) : (
                  filteredDeposits.map((dep) => {
                    const isChecking = checkingSingleId === dep.offerPublicId;
                    return (
                      <tr key={dep.offerPublicId}>
                        <td>
                          <div className="ai-deposit-title">
                            <strong>{dep.bankName}</strong>
                            <small>{dep.productName}</small>
                          </div>
                        </td>
                        <td>
                          <strong>{dep.currentRate !== null ? `${dep.currentRate}%` : "—"}</strong>
                        </td>
                        <td>
                          <span className={`ai-status-pill ${dep.lastStatus ?? "not_checked"}`}>
                            {dep.lastStatus === "matched"
                              ? `✅ ${dep.lastResult?.detectedRate ?? dep.currentRate}% подтверждена`
                              : dep.lastStatus === "mismatch"
                                ? `⚠️ В базе ${dep.currentRate}%, найдено ${dep.lastResult?.detectedRate}% (${dep.lastResult?.difference && dep.lastResult.difference > 0 ? `+${dep.lastResult.difference}` : dep.lastResult?.difference}%)`
                                : dep.lastStatus === "error"
                                  ? "❌ Ошибка проверки"
                                  : "⚪ Не проверено"}
                          </span>
                        </td>
                        <td style={{ maxWidth: "200px" }}>
                          {dep.fileName ? (
                            <span style={{ fontSize: "12px", color: "#2563eb", display: "inline-flex", alignItems: "center", gap: "4px" }} title={dep.fileName}>
                              📎 {dep.fileName.slice(0, 24)}...
                            </span>
                          ) : dep.sourceUrl ? (
                            <a
                              href={dep.sourceUrl}
                              rel="noreferrer"
                              style={{ fontSize: "12px", color: "#16a34a", textDecoration: "underline" }}
                              target="_blank"
                              title={dep.sourceUrl}
                            >
                              🔗 {dep.sourceUrl.replace(/^https?:\/\//, "").slice(0, 25)}...
                            </a>
                          ) : (
                            <span style={{ color: "#9ca3af", fontSize: "12px" }}>Не указан</span>
                          )}
                        </td>
                        <td style={{ maxWidth: "220px" }}>
                          {dep.customPrompt ? (
                            <span
                              style={{
                                fontSize: "12px",
                                color: "#374151",
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                                overflow: "hidden"
                              }}
                              title={dep.customPrompt}
                            >
                              {dep.customPrompt}
                            </span>
                          ) : (
                            <span style={{ color: "#9ca3af", fontSize: "12px" }}>Базовый промпт</span>
                          )}
                        </td>
                        <td style={{ whiteSpace: "nowrap", fontSize: "12px", color: "#6b7280" }}>
                          {dep.lastVerifiedAt
                            ? new Date(dep.lastVerifiedAt).toLocaleString("ru-RU", {
                                day: "2-digit",
                                month: "2-digit",
                                hour: "2-digit",
                                minute: "2-digit"
                              })
                            : "—"}
                        </td>
                        <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                          <div style={{ display: "inline-flex", gap: "8px" }}>
                            <button
                              className="ai-btn-secondary"
                              disabled={isChecking || batchRunning}
                              onClick={() => void handleQuickCheck(dep)}
                              style={{ padding: "6px 12px", fontSize: "12px" }}
                              type="button"
                            >
                              {isChecking ? "⏳..." : "⚡ Проверить"}
                            </button>
                            <button
                              className="ai-btn-secondary"
                              onClick={() => handleOpenDrawer(dep)}
                              style={{ padding: "6px 12px", fontSize: "12px" }}
                              type="button"
                            >
                              ✏️ Настроить
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* TAB 2: RUN HISTORY */}
      {activeTab === "history" && (
        <div className="ai-table-wrap">
          <table className="ai-table">
            <thead>
              <tr>
                <th>Дата и время</th>
                <th>Тип запуска</th>
                <th>Проверено</th>
                <th>Совпадает</th>
                <th>Расхождения</th>
                <th>Ошибок</th>
                <th>Статус</th>
                <th style={{ textAlign: "right" }}>Детали</th>
              </tr>
            </thead>
            <tbody>
              {(!status?.history || status.history.length === 0) ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: "center", padding: "32px", color: "#6b7280" }}>
                    История проверок пока пуста. Запустите проверку всех вкладов.
                  </td>
                </tr>
              ) : (
                status.history.map((run) => {
                  const isExpanded = expandedRunId === run.id;
                  return (
                    <tbody key={run.id}>
                      <tr>
                        <td>
                          <strong>{new Date(run.startedAt).toLocaleString("ru-RU")}</strong>
                        </td>
                        <td>
                          {run.triggeredBy === "schedule"
                            ? "🕒 По расписанию"
                            : run.triggeredBy === "manual_batch"
                              ? "👤 Вручную (пакет)"
                              : "⚡ Одиночный"}
                        </td>
                        <td>
                          <strong>{run.total}</strong> вкладов
                        </td>
                        <td>
                          <span style={{ color: "#15803d", fontWeight: 600 }}>{run.matchedCount}</span>
                        </td>
                        <td>
                          <span style={{ color: "#b45309", fontWeight: 600 }}>{run.mismatchCount}</span>
                        </td>
                        <td>
                          <span style={{ color: "#b91c1c", fontWeight: 600 }}>{run.errorCount}</span>
                        </td>
                        <td>
                          <span
                            className={`ai-status-pill ${
                              run.status === "completed"
                                ? "matched"
                                : run.status === "running"
                                  ? "mismatch"
                                  : "error"
                            }`}
                          >
                            {run.status === "completed"
                              ? "Успешно"
                              : run.status === "running"
                                ? "Выполняется"
                                : "Ошибка"}
                          </span>
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <button
                            className="ai-btn-secondary"
                            onClick={() => setExpandedRunId(isExpanded ? null : run.id)}
                            style={{ padding: "4px 10px", fontSize: "12px" }}
                            type="button"
                          >
                            {isExpanded ? "Скрыть" : "Показать отчёт"}
                          </button>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr>
                          <td colSpan={8} style={{ background: "#f8fafc", padding: "16px 20px" }}>
                            <h4 style={{ margin: "0 0 12px 0", fontSize: "14px", color: "#111" }}>
                              Детализированный отчет проверки ({run.items.length} вкладов):
                            </h4>
                            <div style={{ display: "grid", gap: "10px" }}>
                              {run.items.map((item, idx) => (
                                <div
                                  key={idx}
                                  style={{
                                    background: "#fff",
                                    padding: "12px 16px",
                                    borderRadius: "10px",
                                    border: "1px solid #e2e8f0",
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: "6px"
                                  }}
                                >
                                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                    <strong>
                                      {item.bankName} — {item.productName}
                                    </strong>
                                    <span className={`ai-status-pill ${item.verdict.status}`}>
                                      {item.verdict.status === "matched"
                                        ? "✅ Ставка совпадает"
                                        : item.verdict.status === "mismatch"
                                          ? `⚠️ В базе ${item.verdict.currentRate}%, найдено ${item.verdict.detectedRate}%`
                                          : "❌ Ошибка"}
                                    </span>
                                  </div>
                                  <p style={{ margin: 0, fontSize: "13px", color: "#4b5563" }}>
                                    {item.verdict.summary}
                                  </p>
                                  {item.verdict.sourceQuote && (
                                    <blockquote
                                      style={{
                                        margin: "4px 0 0 0",
                                        padding: "6px 12px",
                                        background: "#f1f5f9",
                                        borderRadius: "6px",
                                        fontSize: "12px",
                                        color: "#334155",
                                        borderLeft: "3px solid #94a3b8"
                                      }}
                                    >
                                      Цитата: «{item.verdict.sourceQuote}»
                                    </blockquote>
                                  )}
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: LOGS & CONSOLE */}
      {activeTab === "logs" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "14px", color: "#6b7280" }}>
              Записи журнала работы ИИ аудитора (последние {status?.recentLogs.length ?? 0} записей):
            </span>
            <button className="ai-btn-secondary" onClick={() => void handleClearLogs()} type="button">
              🗑️ Очистить журнал
            </button>
          </div>

          <div className="ai-log-terminal">
            {(!status?.recentLogs || status.recentLogs.length === 0) ? (
              <p style={{ color: "#64748b", margin: 0 }}>Журнал пуст.</p>
            ) : (
              status.recentLogs.map((log, idx) => (
                <div className="ai-log-line" key={idx}>
                  <span className="ai-log-time">
                    {new Date(log.timestamp).toLocaleTimeString("ru-RU", {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit"
                    })}
                  </span>
                  <span className={`ai-log-badge ${log.level}`}>{log.level}</span>
                  <span className="ai-log-msg">{log.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: SETTINGS & SCHEDULE */}
      {activeTab === "settings" && settingsForm && (
        <div className="ai-settings-grid">
          {/* Connection Settings */}
          <div className="ai-card">
            <h3>🔑 Подключение к нейросети</h3>
            <p className="ai-card-desc">
              Настройка прямого доступа к Google Gemini API или стороннему шлюзу/прокси
            </p>

            <div>
              <label style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "6px" }}>
                Формат шлюза / Провайдер:
              </label>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", cursor: "pointer" }}>
                  <input
                    checked={settingsForm.provider === "gemini"}
                    name="provider"
                    onChange={() =>
                      setSettingsForm({
                        ...settingsForm,
                        provider: "gemini",
                        baseUrl: "https://generativelanguage.googleapis.com"
                      })
                    }
                    type="radio"
                  />
                  <span>
                    <strong>Google Gemini (Официальный API)</strong>
                  </span>
                </label>

                <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", cursor: "pointer" }}>
                  <input
                    checked={settingsForm.provider === "gemini_proxy"}
                    name="provider"
                    onChange={() =>
                      setSettingsForm({
                        ...settingsForm,
                        provider: "gemini_proxy",
                        baseUrl: "https://api.proxyapi.ru/google"
                      })
                    }
                    type="radio"
                  />
                  <span>
                    <strong>Сторонний шлюз / Прокси (Gemini формат)</strong>
                  </span>
                </label>

                <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", cursor: "pointer" }}>
                  <input
                    checked={settingsForm.provider === "openai_compatible"}
                    name="provider"
                    onChange={() =>
                      setSettingsForm({
                        ...settingsForm,
                        provider: "openai_compatible",
                        baseUrl: "https://api.proxyapi.ru/openai/v1"
                      })
                    }
                    type="radio"
                  />
                  <span>
                    <strong>OpenAI-совместимый шлюз (/v1/chat/completions)</strong>
                  </span>
                </label>
              </div>
            </div>

            <div>
              <label style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "6px" }}>
                API Ключ:
              </label>
              <div style={{ display: "flex", gap: "8px" }}>
                <input
                  className="ai-search-input"
                  onChange={(e) => setSettingsForm({ ...settingsForm, apiKey: e.target.value })}
                  placeholder="Вставьте ваш API ключ (например, AIzaSy...)"
                  type={showApiKey ? "text" : "password"}
                  value={settingsForm.apiKey}
                />
                <button
                  className="ai-btn-secondary"
                  onClick={() => setShowApiKey((v) => !v)}
                  style={{ padding: "8px 12px" }}
                  type="button"
                >
                  {showApiKey ? "Скрыть" : "Показать"}
                </button>
              </div>
            </div>

            <div>
              <label style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "6px" }}>
                Базовый URL шлюза (Endpoint):
              </label>
              <input
                className="ai-search-input"
                onChange={(e) => setSettingsForm({ ...settingsForm, baseUrl: e.target.value })}
                placeholder="https://generativelanguage.googleapis.com"
                value={settingsForm.baseUrl}
              />
              <div className="ai-chip-group">
                <span
                  className="ai-chip"
                  onClick={() =>
                    setSettingsForm({
                      ...settingsForm,
                      baseUrl: "https://generativelanguage.googleapis.com",
                      provider: "gemini"
                    })
                  }
                >
                  Google Official
                </span>
                <span
                  className="ai-chip"
                  onClick={() =>
                    setSettingsForm({
                      ...settingsForm,
                      baseUrl: "https://api.proxyapi.ru/google",
                      provider: "gemini_proxy"
                    })
                  }
                >
                  ProxyAPI (Gemini)
                </span>
                <span
                  className="ai-chip"
                  onClick={() =>
                    setSettingsForm({
                      ...settingsForm,
                      baseUrl: "https://api.proxyapi.ru/openai/v1",
                      provider: "openai_compatible"
                    })
                  }
                >
                  ProxyAPI (OpenAI v1)
                </span>
                <span
                  className="ai-chip"
                  onClick={() =>
                    setSettingsForm({
                      ...settingsForm,
                      baseUrl: "https://api.relaymodels.com/v1",
                      provider: "openai_compatible"
                    })
                  }
                >
                  RelayModels
                </span>
              </div>
            </div>

            <div>
              <label style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "6px" }}>
                Название модели:
              </label>
              <input
                className="ai-search-input"
                onChange={(e) => setSettingsForm({ ...settingsForm, model: e.target.value })}
                placeholder="gemini-2.0-flash"
                value={settingsForm.model}
              />
              <div className="ai-chip-group">
                <span
                  className="ai-chip"
                  onClick={() => setSettingsForm({ ...settingsForm, model: "gemini-2.0-flash" })}
                >
                  gemini-2.0-flash
                </span>
                <span
                  className="ai-chip"
                  onClick={() => setSettingsForm({ ...settingsForm, model: "gemini-1.5-flash" })}
                >
                  gemini-1.5-flash
                </span>
                <span
                  className="ai-chip"
                  onClick={() => setSettingsForm({ ...settingsForm, model: "gemini-1.5-pro" })}
                >
                  gemini-1.5-pro
                </span>
              </div>
            </div>

            <div style={{ paddingTop: "12px", borderTop: "1px solid #e5e7eb", display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
              <button
                className="ai-btn-secondary"
                disabled={testConnLoading}
                onClick={() => void handleTestConnection()}
                type="button"
              >
                {testConnLoading ? "⏳ Проверка связи…" : "🧪 Проверить подключение"}
              </button>

              {testConnResult && (
                <span
                  style={{
                    fontSize: "13px",
                    fontWeight: 600,
                    color: testConnResult.success ? "#15803d" : "#b91c1c"
                  }}
                >
                  {testConnResult.success
                    ? `✅ ${testConnResult.message} (${testConnResult.latencyMs}ms)`
                    : `❌ ${testConnResult.message}: ${testConnResult.error ?? ""}`}
                </span>
              )}
            </div>
          </div>

          {/* Schedule Settings */}
          <div className="ai-card">
            <h3>🕒 Автоматическая проверка по расписанию</h3>
            <p className="ai-card-desc">
              Фоновый робот будет автоматически сверять ставки и уведомлять о расхождениях
            </p>

            <label style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "14px", fontWeight: 600, cursor: "pointer" }}>
              <input
                checked={settingsForm.schedule.enabled}
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    schedule: { ...settingsForm.schedule, enabled: e.target.checked }
                  })
                }
                type="checkbox"
              />
              <span>Включить автоматическую проверку по расписанию</span>
            </label>

            <div>
              <label style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "6px" }}>
                Периодичность:
              </label>
              <select
                className="ai-search-input"
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    schedule: {
                      ...settingsForm.schedule,
                      frequency: e.target.value as "daily" | "weekly" | "monthly"
                    }
                  })
                }
                value={settingsForm.schedule.frequency}
              >
                <option value="daily">Каждый день</option>
                <option value="weekly">Раз в неделю (в выбранные дни)</option>
                <option value="monthly">Раз в месяц</option>
              </select>
            </div>

            {settingsForm.schedule.frequency === "weekly" && (
              <div>
                <label style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "6px" }}>
                  Дни недели для проверки:
                </label>
                <div style={{ display: "flex", gap: "8px" }}>
                  {DAYS_OF_WEEK.map((d) => {
                    const isSelected = settingsForm.schedule.daysOfWeek?.includes(d.id);
                    return (
                      <div
                        className={`ai-day-checkbox${isSelected ? " is-selected" : ""}`}
                        key={d.id}
                        onClick={() => {
                          const currentDays = settingsForm.schedule.daysOfWeek || [];
                          const updated = isSelected
                            ? currentDays.filter((x) => x !== d.id)
                            : [...currentDays, d.id];
                          setSettingsForm({
                            ...settingsForm,
                            schedule: { ...settingsForm.schedule, daysOfWeek: updated }
                          });
                        }}
                      >
                        {d.label}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {settingsForm.schedule.frequency === "monthly" && (
              <div>
                <label style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "6px" }}>
                  День месяца (1-28):
                </label>
                <input
                  className="ai-search-input"
                  max={28}
                  min={1}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      schedule: { ...settingsForm.schedule, dayOfMonth: parseInt(e.target.value, 10) || 1 }
                    })
                  }
                  style={{ maxWidth: "120px" }}
                  type="number"
                  value={settingsForm.schedule.dayOfMonth ?? 1}
                />
              </div>
            )}

            <div>
              <label style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "6px" }}>
                Время запуска (по МСК):
              </label>
              <input
                className="ai-search-input"
                onChange={(e) =>
                  setSettingsForm({
                    ...settingsForm,
                    schedule: { ...settingsForm.schedule, timeOfDay: e.target.value }
                  })
                }
                style={{ maxWidth: "140px" }}
                type="time"
                value={settingsForm.schedule.timeOfDay || "04:00"}
              />
            </div>

            <div style={{ background: "#f8fafc", padding: "12px 16px", borderRadius: "10px", fontSize: "13px", color: "#475569" }}>
              Следующий запуск:{" "}
              <strong>
                {status?.scheduleStatus.nextRunAt
                  ? new Date(status.scheduleStatus.nextRunAt).toLocaleString("ru-RU")
                  : "Расписание выключено"}
              </strong>
            </div>

            <div>
              <label style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "6px" }}>
                Базовый системный промпт (для всех вкладов):
              </label>
              <textarea
                className="ai-search-input"
                onChange={(e) => setSettingsForm({ ...settingsForm, defaultPrompt: e.target.value })}
                rows={3}
                value={settingsForm.defaultPrompt}
              />
            </div>

            <button
              className="ai-btn-primary"
              disabled={settingsSaving}
              onClick={() => void handleSaveSettings()}
              style={{ marginTop: "12px" }}
              type="button"
            >
              {settingsSaving ? "Сохраняем…" : "💾 Сохранить настройки"}
            </button>
          </div>
        </div>
      )}

      {/* DRAWER MODAL FOR EDITING DEPOSIT PROMPT & SOURCE */}
      {editingDeposit && (
        <div className="ai-modal-overlay" onClick={handleCloseDrawer}>
          <div className="ai-modal-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="ai-drawer-header">
              <div>
                <h3>Настройка проверки вклада</h3>
                <small style={{ color: "#6b7280" }}>
                  {editingDeposit.bankName} — {editingDeposit.productName}
                </small>
              </div>
              <button
                className="ai-btn-secondary"
                onClick={handleCloseDrawer}
                style={{ padding: "4px 10px" }}
                type="button"
              >
                ✕
              </button>
            </div>

            <div className="ai-drawer-body">
              <div style={{ display: "flex", gap: "16px", background: "#f9fafb", padding: "12px 16px", borderRadius: "12px" }}>
                <div>
                  <small style={{ color: "#6b7280", display: "block" }}>Текущая ставка в каталоге:</small>
                  <strong style={{ fontSize: "18px", color: "#111" }}>
                    {editingDeposit.currentRate !== null ? `${editingDeposit.currentRate}%` : "—"}
                  </strong>
                </div>
                {editingDeposit.minTermDays && (
                  <div>
                    <small style={{ color: "#6b7280", display: "block" }}>Срок:</small>
                    <strong style={{ fontSize: "16px", color: "#111" }}>
                      {editingDeposit.minTermDays}–{editingDeposit.maxTermDays ?? editingDeposit.minTermDays} дн.
                    </strong>
                  </div>
                )}
                {editingDeposit.minAmount && (
                  <div>
                    <small style={{ color: "#6b7280", display: "block" }}>Мин. сумма:</small>
                    <strong style={{ fontSize: "16px", color: "#111" }}>
                      {editingDeposit.minAmount} ₽
                    </strong>
                  </div>
                )}
              </div>

              {/* Source URL */}
              <div>
                <label style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "6px" }}>
                  Ссылка на страницу вклада или онлайн-тариф:
                </label>
                <input
                  className="ai-search-input"
                  onChange={(e) => setDrawerUrl(e.target.value)}
                  placeholder="https://sberbank.ru/ru/person/contributions/deposits/best_rate"
                  value={drawerUrl}
                />
              </div>

              {/* Document File Attachment */}
              <div>
                <label style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "6px" }}>
                  Файл официальных тарифов (PDF, Word .docx, Excel .xlsx, HTML):
                </label>
                {drawerFileName ? (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "10px 14px",
                      background: "#eff6ff",
                      borderRadius: "10px",
                      border: "1px solid #bfdbfe"
                    }}
                  >
                    <span style={{ fontSize: "14px", color: "#1d4ed8", fontWeight: 500 }}>
                      📎 {drawerFileName}
                    </span>
                    <button
                      className="ai-btn-secondary"
                      onClick={() => {
                        setDrawerFileId(null);
                        setDrawerFileName(null);
                      }}
                      style={{ padding: "4px 8px", fontSize: "12px" }}
                      type="button"
                    >
                      Удалить
                    </button>
                  </div>
                ) : (
                  <div>
                    <input
                      accept=".pdf,.docx,.xlsx,.xls,.html,.htm,.csv,.txt"
                      onChange={(e) => void handleFileUpload(e)}
                      ref={fileInputRef}
                      style={{ display: "none" }}
                      type="file"
                    />
                    <button
                      className="ai-btn-secondary"
                      disabled={drawerUploading}
                      onClick={() => fileInputRef.current?.click()}
                      style={{ width: "100%", justifyContent: "center" }}
                      type="button"
                    >
                      {drawerUploading ? "⏳ Загружаем файл…" : "📤 Загрузить PDF / DOCX / XLSX тарифов"}
                    </button>
                  </div>
                )}
              </div>

              {/* Custom Prompt */}
              <div>
                <label style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "6px" }}>
                  Индивидуальный ИИ-промпт (Инструкция для нейросети):
                </label>
                <textarea
                  className="ai-search-input"
                  onChange={(e) => setDrawerPrompt(e.target.value)}
                  placeholder="Например: Ищи базовую ставку для действующих клиентов БЕЗ подписки СберПрайм на срок 181 день (6 месяцев). Не учитывай промо-ставки для новых денег."
                  rows={4}
                  value={drawerPrompt}
                />
                <div className="ai-chip-group">
                  <span
                    className="ai-chip"
                    onClick={() => insertPromptChip("Ищи базовую ставку без платных подписок.")}
                  >
                    + Без подписок
                  </span>
                  <span
                    className="ai-chip"
                    onClick={() => insertPromptChip("Не учитывай ставку для 'новых денег', ищи для действующих.")}
                  >
                    + Не новые деньги
                  </span>
                  <span
                    className="ai-chip"
                    onClick={() => insertPromptChip("Срок строго 6 месяцев (181 день).")}
                  >
                    + Срок 6 месяцев
                  </span>
                  <span
                    className="ai-chip"
                    onClick={() => insertPromptChip("Срок 1 год (365 дней).")}
                  >
                    + Срок 1 год
                  </span>
                  <span
                    className="ai-chip"
                    onClick={() => insertPromptChip("Сумма размещения от 100 000 до 300 000 руб.")}
                  >
                    + Сумма 100-300 тыс.
                  </span>
                </div>
              </div>

              {/* Enable in Auto schedule */}
              <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", cursor: "pointer" }}>
                <input
                  checked={drawerEnabled}
                  onChange={(e) => setDrawerEnabled(e.target.checked)}
                  type="checkbox"
                />
                <span>Включить этот вклад в автоматическую проверку по расписанию</span>
              </label>

              {/* Latest Verdict Report in Drawer */}
              {drawerVerdict && (
                <div
                  style={{
                    background:
                      drawerVerdict.status === "matched"
                        ? "#f0fdf4"
                        : drawerVerdict.status === "mismatch"
                          ? "#fefce8"
                          : "#fef2f2",
                    border: `1px solid ${
                      drawerVerdict.status === "matched"
                        ? "#bbf7d0"
                        : drawerVerdict.status === "mismatch"
                          ? "#fef08a"
                          : "#fecaca"
                    }`,
                    borderRadius: "12px",
                    padding: "16px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px"
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong style={{ fontSize: "14px" }}>
                      Результат проверки от{" "}
                      {new Date(drawerVerdict.checkedAt).toLocaleTimeString("ru-RU", {
                        hour: "2-digit",
                        minute: "2-digit"
                      })}
                    </strong>
                    <span className={`ai-status-pill ${drawerVerdict.status}`}>
                      {drawerVerdict.status === "matched"
                        ? "✅ Ставка совпадает"
                        : drawerVerdict.status === "mismatch"
                          ? `⚠️ В базе ${drawerVerdict.currentRate}%, найдено ${drawerVerdict.detectedRate}%`
                          : "❌ Ошибка"}
                    </span>
                  </div>

                  <p style={{ margin: 0, fontSize: "13px", color: "#374151" }}>
                    {drawerVerdict.summary}
                  </p>

                  {drawerVerdict.sourceQuote && (
                    <div style={{ fontSize: "12px", color: "#4b5563", fontStyle: "italic", background: "rgba(0,0,0,0.03)", padding: "8px", borderRadius: "6px" }}>
                      «{drawerVerdict.sourceQuote}»
                    </div>
                  )}

                  {drawerVerdict.conditionsFound && (
                    <small style={{ color: "#6b7280" }}>
                      Условия: {drawerVerdict.conditionsFound}
                    </small>
                  )}
                  {drawerVerdict.recommendation && (
                    <small style={{ color: "#166534", fontWeight: 600 }}>
                      Совет: {drawerVerdict.recommendation}
                    </small>
                  )}
                </div>
              )}
            </div>

            <div className="ai-drawer-footer">
              <button
                className="ai-btn-secondary"
                disabled={drawerSingleChecking}
                onClick={() => void handleDrawerCheckNow()}
                type="button"
              >
                {drawerSingleChecking ? "⏳ Проверяем…" : "⚡ Проверить сейчас"}
              </button>
              <button
                className="ai-btn-primary"
                disabled={drawerSaving}
                onClick={() => void handleSaveDrawer()}
                type="button"
              >
                {drawerSaving ? "Сохраняем…" : "💾 Сохранить параметры"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
