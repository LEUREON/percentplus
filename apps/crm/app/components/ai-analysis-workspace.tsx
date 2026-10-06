"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CrmAuthenticatedUser } from "@bank-scanner/contracts/auth";
import type {
  AiAuditComparison,
  ApplyAiRateResponse,
  AiAuditorSettings,
  AiAuditProgress,
  AiAuditStatusResponse,
  AiAuditVerdict,
  DepositAiConfig,
  TestConnectionResponse
} from "@bank-scanner/contracts/ai-rate-auditor";
import { apiRequest, ApiRequestError, ApiTransportError } from "../lib/api";
import { pendingRateApplications } from "../lib/ai-rate-application";
import "./ai-analysis-workspace.css";
import { AiAnalysisSummary, AiVerdictDetails } from "./ai-analysis-summary";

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

export function AiAnalysisWorkspace({ csrfToken, currentUser }: AiAnalysisWorkspaceProps) {
  const canWrite = currentUser?.permissions.includes("catalog.offer.write") ?? false;
  const canManageSettings = currentUser?.permissions.includes("site.settings.manage") ?? false;
  const canApplyRates =
    !!currentUser?.permissions.includes("catalog.product.write") &&
    !!currentUser?.permissions.includes("catalog.version.publish");
  const [applyingRateId, setApplyingRateId] = useState<string | null>(null);
  const applyingRate = useRef(false);
  const [applyProgress, setApplyProgress] = useState<{ completed: number; total: number } | null>(
    null
  );
  const [status, setStatus] = useState<AiAuditStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [syncPending, setSyncPending] = useState(false);
  const startPending = useRef(false);
  const statusRevision = useRef(0);
  const observedRunId = useRef<string | null>(null);
  const [notice, updateNotice] = useState<string | null>(null);
  const [noticeWarning, setNoticeWarning] = useState(false);
  const setNotice = useCallback((message: string | null, warning = false) => {
    updateNotice(message);
    setNoticeWarning(warning);
  }, []);
  const [activeTab, setActiveTab] = useState<
    "summary" | "deposits" | "history" | "logs" | "settings"
  >("summary");

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "matched" | "mismatch" | "error" | "not_checked"
  >("all");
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

  const awaitingDrawerId = useRef<string | null>(null);
  const currentDrawerId = useRef<string | null>(null);

  // File upload input ref
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Single checking indicator on list
  const [checkingSingleId, setCheckingSingleId] = useState<string | null>(null);

  // Batch run state
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchStarting, setBatchStarting] = useState(false);
  const [batchProgress, setBatchProgress] = useState<AiAuditProgress | null>(null);

  // Settings form state
  const [settingsForm, setSettingsForm] = useState<AiAuditorSettings | null>(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [testConnLoading, setTestConnLoading] = useState(false);
  const [testConnResult, setTestConnResult] = useState<TestConnectionResponse | null>(null);

  // Expanded history row
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);

  // Only a persisted terminal report can finish a run in the UI.
  const loadStatus = useCallback(
    async (signal?: AbortSignal) => {
      const revision = ++statusRevision.current;
      try {
        const res = await apiRequest<AiAuditStatusResponse>(
          "/crm/ai-rate-auditor/status",
          { method: "GET", signal: signal ?? null },
          csrfToken
        );
        if (signal?.aborted || revision !== statusRevision.current) return null;
        setStatus(res);
        const active = res.history.find((run) => run.status === "running");
        if (active) {
          observedRunId.current = active.id;
          setBatchProgress({
            runId: active.id,
            total: active.total,
            completed: active.completed,
            matched: active.matchedCount,
            mismatched: active.mismatchCount,
            errors: active.errorCount,
            targets: active.targets ?? [],
            items: active.items
          });
        } else {
          const finished = res.history.find((run) => run.id === observedRunId.current);
          if (finished && finished.status !== "running") {
            setNotice(
              finished.status === "cancelled"
                ? "Проверка остановлена. Полученные результаты доступны в истории."
                : finished.status === "failed" || finished.errorCount > 0
                  ? `Проверка завершена с ошибками (${finished.errorCount}). Подробности — в истории.`
                  : "Проверка завершена. Результаты доступны в истории.",
              finished.status !== "completed" || finished.errorCount > 0
            );
            const item = finished.items.find((i) => i.offerPublicId === awaitingDrawerId.current);
            if (item && currentDrawerId.current === awaitingDrawerId.current)
              setDrawerVerdict(item.verdict);
            awaitingDrawerId.current = null;
            observedRunId.current = null;
          }
          setBatchProgress(null);
        }
        setConnectionError(null);
        setSyncPending(false);
        setSettingsForm((previous) => previous ?? res.settings);
        setBatchRunning(res.scheduleStatus.isRunning);
        return res;
      } catch (err) {
        if (!signal?.aborted && revision === statusRevision.current)
          setConnectionError(
            err instanceof Error ? err.message : "Не удалось загрузить данные ИИ анализа"
          );
        return null;
      } finally {
        if (!signal?.aborted && revision === statusRevision.current) setLoading(false);
      }
    },
    [csrfToken, setNotice]
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => void loadStatus(controller.signal), 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loadStatus]);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        if (!startPending.current) {
          const revision = statusRevision.current;
          const { activeRun } = await apiRequest<{ activeRun: AiAuditProgress | null }>(
            "/crm/ai-rate-auditor/run-progress",
            { method: "GET", signal: controller.signal },
            csrfToken
          );
          if (controller.signal.aborted) return;
          if (!startPending.current && revision === statusRevision.current) {
            if (activeRun) {
              observedRunId.current = activeRun.runId;
              setBatchRunning(true);
              setBatchProgress(activeRun);
              setConnectionError(null);
              setSyncPending(false);
            } else {
              // Also catches checks that completed between two progress requests.
              await loadStatus(controller.signal);
            }
          }
        }
      } catch {
        if (controller.signal.aborted) return;
        setConnectionError(
          "Связь с сервером потеряна. Обновляем состояние автоматически; результат проверки пока не подтверждён."
        );
      }
      if (!controller.signal.aborted)
        timer = setTimeout(() => void poll(), batchRunning || syncPending ? 1500 : 5000);
    };
    timer = setTimeout(() => void poll(), batchRunning || syncPending ? 0 : 5000);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [batchRunning, syncPending, csrfToken, loadStatus]);

  const auditBusy =
    batchRunning ||
    batchStarting ||
    !!checkingSingleId ||
    drawerSingleChecking ||
    syncPending ||
    !!applyingRateId;
  const pendingRates = useMemo(() => pendingRateApplications(status), [status]);

  const startAudit = async (path: string, payload: object, message: string, drawerId?: string) => {
    if (startPending.current || applyingRate.current) return;
    startPending.current = true;
    ++statusRevision.current; // Ignore reads initiated before this mutation.
    setError(null);
    setNotice(null);
    setConnectionError(null);
    try {
      const { runId } = await apiRequest<{ runId: string }>(
        path,
        { method: "POST", body: JSON.stringify(payload) },
        csrfToken,
        30000
      );
      observedRunId.current = runId;
      awaitingDrawerId.current = drawerId ?? null;
      setBatchRunning(true);
      const selectedId = "offerPublicId" in payload ? payload.offerPublicId : null;
      const targets = (status?.deposits ?? []).filter((d) =>
        selectedId
          ? d.offerPublicId === selectedId
          : d.enabled &&
            (d.sourceUrl || d.fileId || /https?:\/\//.test(d.customPrompt)) &&
            (!path.endsWith("retry-errors") || d.lastStatus === "error")
      );
      setBatchProgress({
        runId,
        total: targets.length,
        completed: 0,
        matched: 0,
        mismatched: 0,
        errors: 0,
        targets: targets.map((d) => ({
          offerPublicId: d.offerPublicId,
          bankName: d.bankName,
          productName: d.productName,
          state: "queued"
        })),
        items: []
      });
      setNotice(message);
      await loadStatus();
    } catch (err) {
      // A lost response does not prove the server rejected the job. Never retry this POST.
      if (err instanceof ApiTransportError) {
        setSyncPending(true);
        setConnectionError(
          `${err.message} Сверяем состояние с сервером; повторный запуск не отправляем.`
        );
        const res = await loadStatus();
        if (res && !res.scheduleStatus.isRunning)
          setError(
            "Ответ на запуск не получен. Проверьте последний отчёт в истории перед повторной проверкой."
          );
      } else {
        setError(err instanceof Error ? err.message : "Не удалось запустить проверку");
        await loadStatus();
      }
    } finally {
      startPending.current = false;
    }
  };

  const handleApplyRate = async (
    deposit: DepositAiConfig,
    verdict: AiAuditVerdict,
    comparison: AiAuditComparison,
    manualValue?: number | string
  ) => {
    if (applyingRate.current || auditBusy || !canApplyRates) return;
    const run = status?.history.find((r) =>
      r.items.some(
        (i) =>
          i.offerPublicId === deposit.offerPublicId && i.verdict.checkedAt === verdict.checkedAt
      )
    );
    if (!run) {
      setError("Отчёт не найден. Обновите страницу.");
      return;
    }
    applyingRate.current = true;
    setApplyingRateId(comparison.id);
    setError(null);
    setNotice(null);
    try {
      const result = await apiRequest<ApplyAiRateResponse>(
        "/crm/ai-rate-auditor/apply-rate",
        {
          method: "POST",
          body: JSON.stringify({
            runId: run.id,
            offerPublicId: deposit.offerPublicId,
            targetId: comparison.id,
            ...(manualValue !== undefined ? { value: manualValue } : {})
          })
        },
        csrfToken,
        30000
      );
      const appliedVal = manualValue !== undefined ? manualValue : comparison.after;
      setNotice(
        result.alreadyApplied
          ? "Эта ставка уже применена."
          : `Изменение «${comparison.label}» ${appliedVal !== null ? `${appliedVal}${comparison.unit === "percent" ? "%" : ""}` : ""} применено и опубликовано на сайте.`
      );
      const refreshed = await loadStatus();
      if (currentDrawerId.current === deposit.offerPublicId)
        setDrawerVerdict(
          refreshed?.deposits.find((d) => d.offerPublicId === deposit.offerPublicId)?.lastResult ??
            null
        );
    } catch (err) {
      const refreshed = await loadStatus();
      const applied = refreshed?.history
        .find((r) => r.id === run.id)
        ?.items.find((i) => i.offerPublicId === deposit.offerPublicId)
        ?.verdict.comparisons?.find((c) => c.id === comparison.id)?.application;
      if (applied) {
        setNotice("Изменение применено и опубликовано. Состояние подтверждено сервером.");
      } else {
        const msg = err instanceof Error ? err.message : "Не удалось применить изменение";
        setError(msg);
        alert(`Ошибка применения: ${msg}`);
      }
    } finally {
      applyingRate.current = false;
      setApplyingRateId(null);
    }
  };

  const handleRemoveCondition = async (
    deposit: DepositAiConfig,
    verdict: AiAuditVerdict,
    comparison: AiAuditComparison
  ) => {
    if (applyingRate.current || auditBusy || !canApplyRates) return;
    if (!confirm(`Удалить условие «${comparison.label}» из карточки вклада «${deposit.productName}» в базе данных?`)) return;
    const run = status?.history.find((r) =>
      r.items.some(
        (i) =>
          i.offerPublicId === deposit.offerPublicId && i.verdict.checkedAt === verdict.checkedAt
      )
    );
    if (!run) {
      setError("Отчёт не найден. Обновите страницу.");
      return;
    }
    applyingRate.current = true;
    setApplyingRateId(comparison.id);
    setError(null);
    setNotice(null);
    try {
      await apiRequest<{ removedAt: string }>(
        "/crm/ai-rate-auditor/remove-condition",
        {
          method: "POST",
          body: JSON.stringify({
            runId: run.id,
            offerPublicId: deposit.offerPublicId,
            targetId: comparison.id
          })
        },
        csrfToken,
        30000
      );
      setNotice(`Условие «${comparison.label}» удалено из базы и опубликовано.`);
      const refreshed = await loadStatus();
      if (currentDrawerId.current === deposit.offerPublicId)
        setDrawerVerdict(
          refreshed?.deposits.find((d) => d.offerPublicId === deposit.offerPublicId)?.lastResult ??
            null
        );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Не удалось удалить условие";
      setError(msg);
      alert(`Ошибка удаления условия: ${msg}`);
    } finally {
      applyingRate.current = false;
      setApplyingRateId(null);
    }
  };

  const handleDismissComparison = async (
    deposit: DepositAiConfig,
    verdict: AiAuditVerdict,
    id: string,
    isCardChange = false
  ) => {
    if (applyingRate.current || auditBusy || !canApplyRates) return;
    const run = status?.history.find((r) =>
      r.items.some(
        (i) =>
          i.offerPublicId === deposit.offerPublicId && i.verdict.checkedAt === verdict.checkedAt
      )
    );
    if (!run) {
      setError("Отчёт не найден. Обновите страницу.");
      return;
    }
    applyingRate.current = true;
    setApplyingRateId(id);
    setError(null);
    setNotice(null);
    try {
      await apiRequest<{ dismissedAt: string }>(
        "/crm/ai-rate-auditor/dismiss-comparison",
        {
          method: "POST",
          body: JSON.stringify({
            runId: run.id,
            offerPublicId: deposit.offerPublicId,
            ...(isCardChange ? { changeId: id } : { targetId: id })
          })
        },
        csrfToken,
        30000
      );
      setNotice("Предупреждение отклонено. Текущее значение оставлено в базе данных.");
      const refreshed = await loadStatus();
      if (currentDrawerId.current === deposit.offerPublicId)
        setDrawerVerdict(
          refreshed?.deposits.find((d) => d.offerPublicId === deposit.offerPublicId)?.lastResult ??
            null
        );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Не удалось отклонить пункт";
      setError(msg);
      alert(`Ошибка: ${msg}`);
    } finally {
      applyingRate.current = false;
      setApplyingRateId(null);
    }
  };

  const handlePromptAndApply = async (
    deposit: DepositAiConfig,
    verdict: AiAuditVerdict,
    comparison: AiAuditComparison
  ) => {
    const entered = prompt(
      `Введите числовую ставку (%) для «${comparison.label}» (было в CRM: ${comparison.before}%):`,
      comparison.before !== null ? String(comparison.before) : ""
    );
    if (entered === null) return;
    const rateNum = Number(entered.trim().replace(",", "."));
    if (!Number.isFinite(rateNum) || rateNum < 0 || rateNum > 100) {
      alert("Некорректная ставка. Введите число от 0 до 100.");
      return;
    }
    await handleApplyRate(deposit, verdict, comparison, rateNum);
  };


  const handleApplyAll = async (selected = pendingRates) => {
    if (applyingRate.current || auditBusy || !canApplyRates || !selected.length) return;
    // Freeze the exact set visible at the click; later audit results require another click.
    const queue = [...selected];
    applyingRate.current = true;
    setApplyingRateId("bulk");
    setApplyProgress({ completed: 0, total: queue.length });
    setError(null);
    setNotice(null);
    let applied = 0;
    let attempted = 0;
    const failures: string[] = [];
    try {
      for (const item of queue) {
        attempted++;
        try {
          await apiRequest<ApplyAiRateResponse>(
            item.targetId === "card" || item.targetId.startsWith("condition:")
              ? "/crm/ai-rate-auditor/apply-changes"
              : "/crm/ai-rate-auditor/apply-rate",
            {
              method: "POST",
              body: JSON.stringify({
                runId: item.runId,
                offerPublicId: item.offerPublicId,
                ...(item.targetId.startsWith("condition:")
                  ? { changeId: item.targetId.slice(10) }
                  : item.targetId === "card"
                    ? {}
                    : { targetId: item.targetId })
              })
            },
            csrfToken,
            30000
          );
          applied++;
        } catch (err) {
          // A lost response can hide a committed publication. Read its receipt, never retry blindly.
          const refreshed = await loadStatus();
          const savedVerdict = refreshed?.history
            .find((r) => r.id === item.runId)
            ?.items.find((i) => i.offerPublicId === item.offerPublicId)?.verdict;
          const receipt = item.targetId.startsWith("condition:")
            ? savedVerdict?.cardPlan?.changes.find((c) => c.id === item.targetId.slice(10))
                ?.application
            : item.targetId === "card"
              ? savedVerdict?.cardPlan?.application
              : savedVerdict?.comparisons?.find((c) => c.id === item.targetId)?.application;
          if (receipt) applied++;
          else {
            failures.push(
              `${item.label} — ${err instanceof Error ? err.message : "не удалось применить"}`
            );
            if (
              !refreshed ||
              !(err instanceof ApiRequestError) ||
              ![400, 404, 409].includes(err.status)
            )
              break;
          }
        }
        setApplyProgress({ completed: attempted, total: queue.length });
      }
    } finally {
      const refreshed = await loadStatus();
      if (refreshed && currentDrawerId.current)
        setDrawerVerdict(
          refreshed.deposits.find((d) => d.offerPublicId === currentDrawerId.current)?.lastResult ??
            null
        );
      const remaining = queue.length - attempted;
      setNotice(
        `Применено изменений: ${applied} из ${queue.length}.` +
          (failures.length ? ` Требуют внимания: ${failures.length}. ${failures.join("; ")}` : "") +
          (remaining
            ? ` Не обработано: ${remaining}. Обновите результаты перед повторным применением.`
            : ""),
        failures.length > 0 || remaining > 0
      );
      applyingRate.current = false;
      setApplyingRateId(null);
      setApplyProgress(null);
    }
  };

  const confirmCondition = (
    deposit: DepositAiConfig,
    verdict: AiAuditVerdict,
    changeId: string
  ) => {
    const run = status?.history.find((r) =>
      r.items.some(
        (i) =>
          i.offerPublicId === deposit.offerPublicId && i.verdict.checkedAt === verdict.checkedAt
      )
    );
    if (run)
      void handleApplyAll([
        {
          runId: run.id,
          offerPublicId: deposit.offerPublicId,
          targetId: `condition:${changeId}`,
          label: deposit.productName
        }
      ]);
  };

  const applyCard = (deposit: DepositAiConfig) => {
    const verdict = deposit.lastResult;
    if (!verdict) return;
    const run = status?.history.find((r) =>
      r.items.some(
        (i) =>
          i.offerPublicId === deposit.offerPublicId && i.verdict.checkedAt === verdict.checkedAt
      )
    );
    if (!run) {
      setError("Отчёт не найден. Запустите новую проверку.");
      return;
    }
    void handleApplyAll([
      {
        runId: run.id,
        offerPublicId: deposit.offerPublicId,
        targetId: "card",
        label: `${deposit.bankName} / ${deposit.productName}: вся карточка`
      }
    ]);
  };

  const handleClearResult = async (deposit: DepositAiConfig) => {
    if (!confirm(`Очистить результат проверки для «${deposit.productName}»?`)) return;
    try {
      await apiRequest(
        `/crm/ai-rate-auditor/deposits/${deposit.offerPublicId}/result`,
        { method: "DELETE" },
        csrfToken
      );
      setNotice(`Результат проверки для «${deposit.productName}» очищен.`);
      const refreshed = await loadStatus();
      if (currentDrawerId.current === deposit.offerPublicId) {
        setDrawerVerdict(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось очистить результат");
    }
  };

  const handleClearHistory = async () => {
    if (!confirm("Очистить историю всех запусков?")) return;
    try {
      await apiRequest(
        "/crm/ai-rate-auditor/history",
        { method: "DELETE" },
        csrfToken
      );
      setNotice("История запусков очищена.");
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось очистить историю");
    }
  };

  const handleClearAllResults = async () => {
    if (!confirm("Сбросить результаты проверок по всем вкладам и очистить историю?")) return;
    try {
      await apiRequest(
        "/crm/ai-rate-auditor/results",
        { method: "DELETE" },
        csrfToken
      );
      setNotice("Все результаты проверок сброшены.");
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сбросить результаты");
    }
  };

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
  }, [status, searchQuery, statusFilter, onlyMismatched]);

  // Open edit drawer for a deposit
  const handleOpenDrawer = (dep: DepositAiConfig) => {
    currentDrawerId.current = dep.offerPublicId;
    setEditingDeposit(dep);
    setDrawerPrompt(dep.customPrompt);
    setDrawerUrl(dep.sourceUrl);
    setDrawerFileId(dep.fileId ?? null);
    setDrawerFileName(dep.fileName ?? null);
    setDrawerEnabled(dep.enabled);
    const target = batchProgress?.targets?.find((t) => t.offerPublicId === dep.offerPublicId);
    const pending =
      checkingSingleId === dep.offerPublicId ||
      target?.state === "queued" ||
      target?.state === "running";
    setDrawerVerdict(pending ? null : (dep.lastResult ?? null));
  };

  // Close drawer
  const handleCloseDrawer = () => {
    if (drawerSaving || drawerUploading || drawerSingleChecking) return;
    currentDrawerId.current = null;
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
      currentDrawerId.current = null;
      setEditingDeposit(null);
      setDrawerVerdict(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка при сохранении");
    } finally {
      setDrawerSaving(false);
    }
  };

  // Upload document file directly to /crm/common-files
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10_485_760) {
      setError("Файл слишком большой. Максимальный размер 10 МБ.");
      return;
    }

    setDrawerUploading(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
        reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
        reader.readAsDataURL(file);
      });
      const res = await apiRequest<{ publicId: string }>(
        "/crm/ai-rate-auditor/documents",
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
      setError(err instanceof Error ? err.message : "Не удалось загрузить файл");
    } finally {
      setDrawerUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Quick single check from list
  const handleQuickCheck = async (dep: DepositAiConfig) => {
    if (!dep.sourceUrl && !dep.fileId && !/https?:\/\//.test(dep.customPrompt)) {
      setError("Сначала настройте URL источника или прикрепите файл для этого вклада.");
      handleOpenDrawer(dep);
      return;
    }

    setCheckingSingleId(dep.offerPublicId);
    try {
      await startAudit(
        "/crm/ai-rate-auditor/start-single",
        { offerPublicId: dep.offerPublicId },
        `Проверка «${dep.productName}» запущена. Прогресс — в сводке по банкам.`
      );
    } finally {
      setCheckingSingleId(null);
    }
  };

  // Single check from inside drawer
  const handleDrawerCheckNow = async () => {
    if (!editingDeposit) return;
    if (!drawerUrl && !drawerFileId && !/https?:\/\//.test(drawerPrompt)) {
      setError("Укажите ссылку на сайт банка или прикрепите файл тарифов");
      return;
    }

    setDrawerSingleChecking(true);
    try {
      setDrawerVerdict(null);
      await startAudit(
        "/crm/ai-rate-auditor/start-single",
        {
          offerPublicId: editingDeposit.offerPublicId,
          customPrompt: drawerPrompt,
          sourceUrl: drawerUrl,
          fileId: drawerFileId
        },
        "Проверка запущена. Можно закрыть карточку — результат сохранится в истории.",
        editingDeposit.offerPublicId
      );
    } finally {
      setDrawerSingleChecking(false);
    }
  };

  // Trigger Run All Batch
  const handleRunAll = async (onlyErrors = false) => {
    if (
      !status?.deposits.some(
        (d) => d.enabled && (d.sourceUrl || d.fileId || /https?:\/\//.test(d.customPrompt))
      )
    ) {
      setError("Нет активных вкладов с настроенными источниками. Настройте хотя бы один вклад.");
      return;
    }

    setBatchStarting(true);
    try {
      await startAudit(
        onlyErrors ? "/crm/ai-rate-auditor/retry-errors" : "/crm/ai-rate-auditor/run-all",
        {},
        "Проверка запущена в фоновом режиме"
      );
    } finally {
      setBatchStarting(false);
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
      setError(err instanceof Error ? err.message : "Ошибка при сохранении настроек");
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
      setError(err instanceof Error ? err.message : "Не удалось очистить логи");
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
            Проверка базовых ставок, надбавок и условий по страницам банков и тарифным документам
          </p>

          {activeTab !== "summary" && (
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
          )}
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
            disabled={auditBusy || !canWrite}
            onClick={() => void handleRunAll()}
            type="button"
          >
            {batchRunning ? "⏳ Проверка выполняется…" : "▶️ Проверить все вклады"}
          </button>
          <button
            className="ai-btn-secondary"
            disabled={auditBusy || !canWrite || !status?.stats.errors}
            onClick={() => void handleRunAll(true)}
            type="button"
          >
            Повторить ошибки
          </button>
          <button
            className="ai-btn-secondary"
            disabled={
              auditBusy ||
              !canWrite ||
              (!status?.stats.mismatched && !status?.stats.errors && !status?.history?.length)
            }
            onClick={() => void handleClearAllResults()}
            type="button"
            title="Очистить результаты проверок по всем вкладам и сбросить статусы"
          >
            🗑️ Сбросить результаты
          </button>
          {canApplyRates && (
            <button
              className="ai-btn-primary"
              disabled={auditBusy || !pendingRates.length || !!connectionError}
              onClick={() => void handleApplyAll()}
              type="button"
              title="Применить подтверждённые изменения карточек по последним проверкам всех вкладов"
            >
              {applyProgress
                ? `Применяем ${applyProgress.completed} из ${applyProgress.total}…`
                : `Применить все (${pendingRates.length})`}
            </button>
          )}
        </div>
      </div>
      {canApplyRates && (
        <p className="ai-apply-all-hint">
          {applyProgress && "Идёт применение. Не закрывайте страницу до завершения. "}
          «Применить все» обновляет ставки и условия по всем вкладам независимо от фильтра. Новые
          проверки поддерживают изменения всей карточки и перенос в архив. Неподтверждённые
          изменения остаются для ручной проверки.
        </p>
      )}

      {/* Notices */}
      {error && (
        <div className="page-message page-message--error" role="alert">
          {error}
          <button onClick={() => setError(null)} type="button">
            ×
          </button>
        </div>
      )}
      {connectionError && (
        <div className="page-message page-message--error" role="alert">
          {connectionError}
        </div>
      )}
      {notice && !connectionError && !error && (
        <div className={`page-message${noticeWarning ? " ai-notice-warning" : ""}`} role="status">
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
              🔍 Проверка: {batchProgress.completed} из {batchProgress.total} вкладов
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

      {batchRunning && (
        <button
          className="ai-btn-secondary"
          type="button"
          onClick={async () => {
            try {
              await apiRequest(
                "/crm/ai-rate-auditor/cancel",
                { method: "POST", body: "{}" },
                csrfToken
              );
              setNotice("Остановка запрошена. Текущие запросы завершатся, новые начаты не будут.");
            } catch (err) {
              setError(err instanceof Error ? err.message : "Не удалось остановить проверку");
            }
          }}
        >
          Остановить проверку
        </button>
      )}
      {/* Tabs */}
      <div className="ai-tabs">
        <button
          className={`ai-tab-btn${activeTab === "summary" ? " is-active" : ""}`}
          type="button"
          onClick={() => setActiveTab("summary")}
        >
          Сводка по банкам
        </button>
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

      {activeTab === "summary" && (
        <AiAnalysisSummary
          deposits={status?.deposits ?? []}
          progress={batchProgress}
          latestRun={status?.history[0]}
          checkingId={
            checkingSingleId ??
            (drawerSingleChecking ? (editingDeposit?.offerPublicId ?? null) : null)
          }
          canWrite={canWrite}
          busy={auditBusy}
          applyingId={applyingRateId}
          onApply={canApplyRates ? (d, v, c) => void handleApplyRate(d, v, c) : undefined}
          onApplyCard={canApplyRates ? applyCard : undefined}
          onConfirmCondition={canApplyRates ? confirmCondition : undefined}
          onDismiss={
            canApplyRates
              ? (d, v, id, isCard) => void handleDismissComparison(d, v, id, isCard)
              : undefined
          }
          onRemoveCondition={
            canApplyRates ? (d, v, c) => void handleRemoveCondition(d, v, c) : undefined
          }
          onPromptAndApply={
            canApplyRates ? (d, v, c) => void handlePromptAndApply(d, v, c) : undefined
          }
          onClearResult={canWrite ? (dep) => void handleClearResult(dep) : undefined}
          onCheck={(dep) => void handleQuickCheck(dep)}
          onConfigure={handleOpenDrawer}
        />
      )}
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

            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                fontSize: "14px",
                cursor: "pointer"
              }}
            >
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
                    <td
                      colSpan={7}
                      style={{ textAlign: "center", padding: "32px", color: "#6b7280" }}
                    >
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
                                ? dep.lastResult?.coverage
                                  ? `Изменений: ${dep.lastResult.coverage.changed}`
                                  : `Расхождение ставки`
                                : dep.lastStatus === "error"
                                  ? "❌ Ошибка проверки"
                                  : "⚪ Не проверено"}
                          </span>
                        </td>
                        <td style={{ maxWidth: "200px" }}>
                          {dep.fileName ? (
                            <span
                              style={{
                                fontSize: "12px",
                                color: "#2563eb",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px"
                              }}
                              title={dep.fileName}
                            >
                              📎 {dep.fileName.slice(0, 24)}...
                            </span>
                          ) : dep.sourceUrl ? (
                            <a
                              href={dep.sourceUrl}
                              rel="noreferrer"
                              style={{
                                fontSize: "12px",
                                color: "#16a34a",
                                textDecoration: "underline"
                              }}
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
                            <span style={{ color: "#9ca3af", fontSize: "12px" }}>
                              Базовый промпт
                            </span>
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
                              disabled={isChecking || auditBusy || !canWrite}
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
                            {dep.lastResult && canWrite && (
                              <button
                                className="ai-btn-secondary"
                                disabled={isChecking || auditBusy}
                                onClick={() => void handleClearResult(dep)}
                                style={{ padding: "6px 12px", fontSize: "12px" }}
                                title="Очистить результат проверки и сбросить статус этого вклада"
                                type="button"
                              >
                                🗑️ Очистить
                              </button>
                            )}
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
        <>
          <div
            className="ai-filters-row"
            style={{
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "16px"
            }}
          >
            <p style={{ margin: 0, fontSize: "13px", color: "#52665b" }}>
              История автоматически очищается каждый новый день, сохраняя только проверки за текущие сутки.
            </p>
            {status?.history && status.history.length > 0 && (
              <button
                className="ai-btn-secondary"
                disabled={auditBusy || !canWrite}
                onClick={() => void handleClearHistory()}
                type="button"
              >
                🗑️ Очистить историю
              </button>
            )}
          </div>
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
              {!status?.history || status.history.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    style={{ textAlign: "center", padding: "32px", color: "#6b7280" }}
                  >
                    История проверок пока пуста. Запустите проверку всех вкладов.
                  </td>
                </tr>
              ) : (
                status.history.map((run) => {
                  const isExpanded = expandedRunId === run.id;
                  return (
                    <Fragment key={run.id}>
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
                          <span style={{ color: "#15803d", fontWeight: 600 }}>
                            {run.matchedCount}
                          </span>
                        </td>
                        <td>
                          <span style={{ color: "#b45309", fontWeight: 600 }}>
                            {run.mismatchCount}
                          </span>
                        </td>
                        <td>
                          <span style={{ color: "#b91c1c", fontWeight: 600 }}>
                            {run.errorCount}
                          </span>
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
                              ? run.errorCount
                                ? "Завершено с ошибками"
                                : "Завершено"
                              : run.status === "running"
                                ? "Выполняется"
                                : run.status === "cancelled"
                                  ? "Остановлено"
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
                            <p>
                              Расход запуска:{" "}
                              {run.items
                                .reduce(
                                  (sum, item) => sum + (item.verdict.usage?.weightedTokens ?? 0),
                                  0
                                )
                                .toLocaleString("ru-RU")}{" "}
                              ед. (вход + выход × 4; по доступным данным шлюза)
                            </p>
                            <button
                              className="ai-btn-secondary"
                              type="button"
                              onClick={() => {
                                const url = URL.createObjectURL(
                                  new Blob([JSON.stringify(run, null, 2)], {
                                    type: "application/json"
                                  })
                                );
                                const link = document.createElement("a");
                                link.href = url;
                                link.download = `ai-audit-${run.id}.json`;
                                link.click();
                                setTimeout(() => URL.revokeObjectURL(url), 1000);
                              }}
                            >
                              Скачать отчёт JSON
                            </button>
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
                                  <div
                                    style={{
                                      display: "flex",
                                      justifyContent: "space-between",
                                      alignItems: "center"
                                    }}
                                  >
                                    <strong>
                                      {item.bankName} — {item.productName}
                                    </strong>
                                    <span className={`ai-status-pill ${item.verdict.status}`}>
                                      {item.verdict.status === "matched"
                                        ? "✅ Ставка совпадает"
                                        : item.verdict.status === "mismatch"
                                          ? item.verdict.coverage
                                            ? `Изменений: ${item.verdict.coverage.changed}`
                                            : "Расхождение ставки"
                                          : "❌ Ошибка"}
                                    </span>
                                  </div>
                                  <p style={{ margin: 0, fontSize: "13px", color: "#4b5563" }}>
                                    {item.verdict.summary}
                                    {item.verdict.usage && (
                                      <small style={{ display: "block" }}>
                                        Токены: вход {item.verdict.usage.inputTokens}, выход{" "}
                                        {item.verdict.usage.outputTokens}; расход{" "}
                                        {item.verdict.usage.weightedTokens} ед.
                                      </small>
                                    )}
                                    {item.verdict.warnings?.map((warning) => (
                                      <small key={warning} style={{ display: "block" }}>
                                        {warning}
                                      </small>
                                    ))}
                                  </p>
                                  <AiVerdictDetails
                                    verdict={item.verdict}
                                    applyingId={applyingRateId}
                                    onApply={
                                      canApplyRates &&
                                      !auditBusy &&
                                      status.deposits.some(
                                        (d) =>
                                          d.offerPublicId === item.offerPublicId &&
                                          d.lastResult?.checkedAt === item.verdict.checkedAt
                                      )
                                        ? (c) => {
                                            const deposit = status.deposits.find(
                                              (d) => d.offerPublicId === item.offerPublicId
                                            );
                                            if (deposit)
                                              void handleApplyRate(deposit, item.verdict, c);
                                          }
                                        : undefined
                                    }
                                    onDismiss={
                                      canApplyRates && !auditBusy
                                        ? (id, isCard) => {
                                            const deposit = status.deposits.find(
                                              (d) => d.offerPublicId === item.offerPublicId
                                            );
                                            if (deposit)
                                              void handleDismissComparison(
                                                deposit,
                                                item.verdict,
                                                id,
                                                isCard
                                              );
                                          }
                                        : undefined
                                    }
                                    onRemoveCondition={
                                      canApplyRates && !auditBusy
                                        ? (targetId) => {
                                            const deposit = status.deposits.find(
                                              (d) => d.offerPublicId === item.offerPublicId
                                            );
                                            const c = item.verdict.comparisons?.find(
                                              (comp) => comp.id === targetId
                                            );
                                            if (deposit && c)
                                              void handleRemoveCondition(
                                                deposit,
                                                item.verdict,
                                                c
                                              );
                                          }
                                        : undefined
                                    }
                                    onPromptAndApply={
                                      canApplyRates && !auditBusy
                                        ? (c) => {
                                            const deposit = status.deposits.find(
                                              (d) => d.offerPublicId === item.offerPublicId
                                            );
                                            if (deposit)
                                              void handlePromptAndApply(
                                                deposit,
                                                item.verdict,
                                                c
                                              );
                                          }
                                        : undefined
                                    }
                                  />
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
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </>
    )}

      {/* TAB 3: LOGS & CONSOLE */}
      {activeTab === "logs" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "14px", color: "#6b7280" }}>
              Записи журнала работы ИИ аудитора (последние {status?.recentLogs.length ?? 0}{" "}
              записей):
            </span>
            <button
              className="ai-btn-secondary"
              onClick={() => void handleClearLogs()}
              type="button"
            >
              🗑️ Очистить журнал
            </button>
          </div>

          <div className="ai-log-terminal">
            {!status?.recentLogs || status.recentLogs.length === 0 ? (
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
            {settingsForm.provider === "gemini" &&
              !settingsForm.baseUrl.startsWith("https://generativelanguage.googleapis.com") && (
                <p role="alert" className="page-message page-message--error">
                  Для стороннего адреса выбран официальный протокол. Выберите формат вашего шлюза и
                  введите ключ заново перед сохранением.
                </p>
              )}
            <p className="ai-card-desc">
              Настройка прямого доступа к Google Gemini API или стороннему шлюзу/прокси
            </p>

            <div>
              <label
                style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "6px" }}
              >
                Формат шлюза / Провайдер:
              </label>
              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    fontSize: "14px",
                    cursor: "pointer"
                  }}
                >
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

                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    fontSize: "14px",
                    cursor: "pointer"
                  }}
                >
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

                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    fontSize: "14px",
                    cursor: "pointer"
                  }}
                >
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
              <label
                style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "6px" }}
              >
                API Ключ:
              </label>
              <div style={{ display: "flex", gap: "8px" }}>
                <input
                  className="ai-search-input"
                  onChange={(e) => setSettingsForm({ ...settingsForm, apiKey: e.target.value })}
                  placeholder={
                    settingsForm.apiKeyConfigured
                      ? "Ключ сохранён. Оставьте пустым, чтобы сохранить его"
                      : "Введите ключ шлюза"
                  }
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

            <label style={{ fontSize: "13px" }}>
              <input
                type="checkbox"
                checked={settingsForm.clearApiKey ?? false}
                disabled={!canManageSettings}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, clearApiKey: e.target.checked, apiKey: "" })
                }
              />{" "}
              Удалить сохранённый ключ при сохранении
            </label>
            <div>
              <label
                style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "6px" }}
              >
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
              <label
                style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "6px" }}
              >
                Название модели:
              </label>
              <input
                className="ai-search-input"
                onChange={(e) => setSettingsForm({ ...settingsForm, model: e.target.value })}
                placeholder="gemini-3.8-flash"
                value={settingsForm.model}
              />
              <div className="ai-chip-group">
                <span
                  className="ai-chip"
                  onClick={() => setSettingsForm({ ...settingsForm, model: "gemini-3.8-flash" })}
                >
                  gemini-3.8-flash
                </span>
                <span
                  className="ai-chip"
                  onClick={() => setSettingsForm({ ...settingsForm, model: "gemini-3.7-flash" })}
                >
                  gemini-3.7-flash
                </span>
                <span
                  className="ai-chip"
                  onClick={() => setSettingsForm({ ...settingsForm, model: "gemini-3.6-flash" })}
                >
                  gemini-3.6-flash
                </span>
              </div>
            </div>

            <div
              style={{
                paddingTop: "12px",
                borderTop: "1px solid #e5e7eb",
                display: "flex",
                gap: "10px",
                alignItems: "center",
                flexWrap: "wrap"
              }}
            >
              <button
                className="ai-btn-secondary"
                disabled={testConnLoading || !canManageSettings}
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
            <h3>Автоматическое обновление карточек</h3>
            <label>
              <input
                type="checkbox"
                checked={settingsForm.autoApplyChanges ?? false}
                disabled={!canManageSettings || !canApplyRates}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, autoApplyChanges: e.target.checked })
                }
              />{" "}
              Применять подтверждённые изменения после проверки
            </label>
            <p className="ai-card-desc">
              Исправлять ставки, названия и условия; добавлять новые подтверждённые варианты.
              Переносить вклад в архив только при явном сообщении банка. Неопубликованные ручные
              правки и неполные проверки блокируют применение. Работает и при проверке по
              расписанию.
            </p>
          </div>
          <div className="ai-card">
            <h3>🕒 Автоматическая проверка по расписанию</h3>
            <p className="ai-card-desc">
              Проверки выполняются, пока сервер API работает. Результаты сохраняются в истории.
            </p>

            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                fontSize: "14px",
                fontWeight: 600,
                cursor: "pointer"
              }}
            >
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
              <label
                style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "6px" }}
              >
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
                <label
                  style={{
                    fontSize: "13px",
                    fontWeight: 600,
                    display: "block",
                    marginBottom: "6px"
                  }}
                >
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
                <label
                  style={{
                    fontSize: "13px",
                    fontWeight: 600,
                    display: "block",
                    marginBottom: "6px"
                  }}
                >
                  День месяца (1–31; если дня нет — последний день):
                </label>
                <input
                  className="ai-search-input"
                  max={31}
                  min={1}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      schedule: {
                        ...settingsForm.schedule,
                        dayOfMonth: parseInt(e.target.value, 10) || 1
                      }
                    })
                  }
                  style={{ maxWidth: "120px" }}
                  type="number"
                  value={settingsForm.schedule.dayOfMonth ?? 1}
                />
              </div>
            )}

            <div>
              <label
                style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "6px" }}
              >
                Время запуска (в выбранном часовом поясе):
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

            <div
              style={{
                background: "#f8fafc",
                padding: "12px 16px",
                borderRadius: "10px",
                fontSize: "13px",
                color: "#475569"
              }}
            >
              Следующий запуск:{" "}
              <strong>
                {status?.scheduleStatus.nextRunAt
                  ? new Date(status.scheduleStatus.nextRunAt).toLocaleString("ru-RU", {
                      timeZone: settingsForm.schedule.timezone ?? "Europe/Moscow"
                    })
                  : "Расписание выключено"}
              </strong>
            </div>

            <div>
              <label>
                Часовой пояс
                <input
                  className="ai-search-input"
                  aria-label="Часовой пояс"
                  value={settingsForm.schedule.timezone ?? "Europe/Moscow"}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      schedule: { ...settingsForm.schedule, timezone: e.target.value }
                    })
                  }
                />
              </label>
              <label>
                Начало периода{" "}
                <input
                  className="ai-search-input"
                  aria-label="Начало периода"
                  type="date"
                  value={settingsForm.schedule.startDate ?? ""}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      schedule: { ...settingsForm.schedule, startDate: e.target.value }
                    })
                  }
                />
              </label>
              <label>
                Конец периода{" "}
                <input
                  className="ai-search-input"
                  aria-label="Конец периода"
                  type="date"
                  value={settingsForm.schedule.endDate ?? ""}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      schedule: { ...settingsForm.schedule, endDate: e.target.value }
                    })
                  }
                />
              </label>
              <p className="ai-card-desc">
                Пустые даты — без ограничения. После простоя пропущенный запуск выполняется один раз
                в пределах текущего дня.
              </p>
            </div>
            <div>
              <label>
                Глубина анализа Gemini 3
                <select
                  className="ai-search-input"
                  aria-label="Глубина анализа"
                  value={settingsForm.thinkingLevel ?? "medium"}
                  onChange={(e) =>
                    setSettingsForm({
                      ...settingsForm,
                      thinkingLevel: e.target.value as "low" | "medium" | "high"
                    })
                  }
                >
                  <option value="low">Быстрый (low)</option>
                  <option value="medium">Сбалансированный (medium)</option>
                  <option value="high">Углублённый (high)</option>
                </select>
              </label>
              <p className="ai-card-desc">
                Для протокола Gemini. Через OpenAI-совместимый шлюз глубину определяет сам шлюз.
                Углублённый анализ может потребовать увеличения лимита ответа.
              </p>
              <label>
                Лимит токенов ответа
                <input
                  className="ai-search-input"
                  aria-label="Лимит токенов ответа"
                  type="number"
                  min={256}
                  max={32768}
                  value={settingsForm.maxOutputTokens ?? 8192}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, maxOutputTokens: Number(e.target.value) })
                  }
                />
              </label>
              <p className="ai-card-desc">
                До 32 768 токенов. Для подробного анализа нескольких документов может понадобиться
                16 384–32 768. Это верхний предел, а не фиксированный расход; выход учитывается ×4.
              </p>
              <label>
                Лимит текста документа (символов)
                <input
                  className="ai-search-input"
                  aria-label="Лимит текста документа"
                  type="number"
                  min={1000}
                  max={500000}
                  value={settingsForm.maxInputChars ?? 120000}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, maxInputChars: Number(e.target.value) })
                  }
                />
              </label>
              <label>
                Одновременных проверок
                <input
                  className="ai-search-input"
                  aria-label="Одновременных проверок"
                  type="number"
                  min={1}
                  max={4}
                  value={settingsForm.concurrency ?? 2}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, concurrency: Number(e.target.value) })
                  }
                />
              </label>
              <p className="ai-card-desc">
                Расход: вход × 1 + выход × 4, включая токены размышления, если шлюз их сообщает. Это
                условные единицы, не денежная цена. PDF и изображения учитываются шлюзом отдельно от
                лимита текста.
              </p>
            </div>
            <div>
              <label
                style={{ fontSize: "13px", fontWeight: 600, display: "block", marginBottom: "6px" }}
              >
                Базовый системный промпт (для всех вкладов):
              </label>
              <textarea
                className="ai-search-input"
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, defaultPrompt: e.target.value })
                }
                rows={3}
                value={settingsForm.defaultPrompt}
              />
            </div>

            <button
              className="ai-btn-primary"
              disabled={settingsSaving || !canManageSettings}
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
          <div
            className="ai-modal-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Настройка проверки вклада"
            onClick={(e) => e.stopPropagation()}
          >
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
              {(error || connectionError) && (
                <p role="alert" className="page-message page-message--error">
                  {error || connectionError}
                </p>
              )}
              <div
                style={{
                  display: "flex",
                  gap: "16px",
                  background: "#f9fafb",
                  padding: "12px 16px",
                  borderRadius: "12px"
                }}
              >
                <div>
                  <small style={{ color: "#6b7280", display: "block" }}>
                    Текущая ставка в каталоге:
                  </small>
                  <strong style={{ fontSize: "18px", color: "#111" }}>
                    {editingDeposit.currentRate !== null ? `${editingDeposit.currentRate}%` : "—"}
                  </strong>
                </div>
                {editingDeposit.minTermDays && (
                  <div>
                    <small style={{ color: "#6b7280", display: "block" }}>Срок:</small>
                    <strong style={{ fontSize: "16px", color: "#111" }}>
                      {editingDeposit.minTermDays}–
                      {editingDeposit.maxTermDays ?? editingDeposit.minTermDays} дн.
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
                <label
                  style={{
                    fontSize: "13px",
                    fontWeight: 600,
                    display: "block",
                    marginBottom: "6px"
                  }}
                >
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
                <label
                  style={{
                    fontSize: "13px",
                    fontWeight: 600,
                    display: "block",
                    marginBottom: "6px"
                  }}
                >
                  Файл тарифов: PDF, DOCX, XLSX, HTML, CSV, ODT, ODS, текст или изображение (до 10
                  МБ):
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
                      accept=".pdf,.docx,.xlsx,.html,.htm,.csv,.tsv,.txt,.md,.json,.xml,.odt,.ods,.png,.jpg,.jpeg,.webp"
                      onChange={(e) => void handleFileUpload(e)}
                      ref={fileInputRef}
                      style={{ display: "none" }}
                      type="file"
                    />
                    <button
                      className="ai-btn-secondary"
                      disabled={drawerUploading || !canWrite}
                      onClick={() => fileInputRef.current?.click()}
                      style={{ width: "100%", justifyContent: "center" }}
                      type="button"
                    >
                      {drawerUploading
                        ? "⏳ Загружаем файл…"
                        : "📤 Загрузить PDF / DOCX / XLSX тарифов"}
                    </button>
                  </div>
                )}
              </div>

              {/* Custom Prompt */}
              <div>
                <label
                  style={{
                    fontSize: "13px",
                    fontWeight: 600,
                    display: "block",
                    marginBottom: "6px"
                  }}
                >
                  Индивидуальный ИИ-промпт (Инструкция для нейросети):
                </label>
                <textarea
                  className="ai-search-input"
                  onChange={(e) => setDrawerPrompt(e.target.value)}
                  placeholder="Проверь базовую ставку и все надбавки, включая новые деньги. Сопоставь суммы, сроки и правила совместимости. Актуальные тарифы ищи на странице: https://…"
                  rows={6}
                  value={drawerPrompt}
                />
                <p style={{ fontSize: "12px", color: "#64748b" }}>
                  Можно вставить до четырёх ссылок прямо в промпт. На странице банка проверка ищет
                  актуальные тарифные документы заново при каждом запуске. Укажите название вклада,
                  сроки и нужные надбавки. Для полной проверки полезен лимит ответа от 8 192
                  токенов.
                </p>
                <div className="ai-chip-group">
                  <span
                    className="ai-chip"
                    onClick={() =>
                      insertPromptChip(
                        "Проверь базовую ставку и все надбавки отдельно, включая подписки."
                      )
                    }
                  >
                    + Все надбавки
                  </span>
                  <span
                    className="ai-chip"
                    onClick={() =>
                      insertPromptChip(
                        "Проверь надбавку за новые деньги: размер, период сравнения остатков и совместимость."
                      )
                    }
                  >
                    + Новые деньги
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
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  fontSize: "14px",
                  cursor: "pointer"
                }}
              >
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
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center"
                    }}
                  >
                    <strong style={{ fontSize: "14px" }}>
                      Результат проверки от{" "}
                      {new Date(drawerVerdict.checkedAt).toLocaleTimeString("ru-RU", {
                        hour: "2-digit",
                        minute: "2-digit"
                      })}
                    </strong>
                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                      <span className={`ai-status-pill ${drawerVerdict.status}`}>
                        {drawerVerdict.status === "matched"
                          ? "✅ Ставка совпадает"
                          : drawerVerdict.status === "mismatch"
                            ? drawerVerdict.coverage
                              ? `Изменений: ${drawerVerdict.coverage.changed}`
                              : "Расхождение ставки"
                            : "❌ Ошибка"}
                      </span>
                      {canWrite && editingDeposit && (
                        <button
                          type="button"
                          className="ai-btn-secondary"
                          style={{ padding: "4px 8px", fontSize: "11px" }}
                          disabled={auditBusy}
                          onClick={() => void handleClearResult(editingDeposit)}
                          title="Очистить результат проверки этого вклада"
                        >
                          🗑️ Очистить
                        </button>
                      )}
                    </div>
                  </div>

                  <p style={{ margin: 0, fontSize: "13px", color: "#374151" }}>
                    {drawerVerdict.summary}
                  </p>

                  <AiVerdictDetails
                    verdict={drawerVerdict}
                    onConfirmCondition={
                      canApplyRates && !auditBusy
                        ? (id) => confirmCondition(editingDeposit, drawerVerdict, id)
                        : undefined
                    }
                    applyingId={applyingRateId}
                    onApplyCard={
                      canApplyRates && !auditBusy ? () => applyCard(editingDeposit) : undefined
                    }
                    onApply={
                      canApplyRates && !auditBusy
                        ? (c) => void handleApplyRate(editingDeposit, drawerVerdict, c)
                        : undefined
                    }
                    onDismiss={
                      canApplyRates && !auditBusy
                        ? (id, isCard) =>
                            void handleDismissComparison(
                              editingDeposit,
                              drawerVerdict,
                              id,
                              isCard
                            )
                        : undefined
                    }
                    onRemoveCondition={
                      canApplyRates && !auditBusy
                        ? (targetId) => {
                            const c = drawerVerdict.comparisons?.find(
                              (comp) => comp.id === targetId
                            );
                            if (c)
                              void handleRemoveCondition(
                                editingDeposit,
                                drawerVerdict,
                                c
                              );
                          }
                        : undefined
                    }
                    onPromptAndApply={
                      canApplyRates && !auditBusy
                        ? (c) =>
                            void handlePromptAndApply(
                              editingDeposit,
                              drawerVerdict,
                              c
                            )
                        : undefined
                    }
                  />
                  {drawerVerdict.sourceQuote && (
                    <div
                      style={{
                        fontSize: "12px",
                        color: "#4b5563",
                        fontStyle: "italic",
                        background: "rgba(0,0,0,0.03)",
                        padding: "8px",
                        borderRadius: "6px"
                      }}
                    >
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
                disabled={drawerUploading || auditBusy || !canWrite}
                onClick={() => void handleDrawerCheckNow()}
                type="button"
              >
                {drawerSingleChecking ? "⏳ Проверяем…" : "⚡ Проверить сейчас"}
              </button>
              <button
                className="ai-btn-primary"
                disabled={drawerSaving || !canWrite}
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
