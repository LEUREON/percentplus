"use client";

import type { AuditLogPage, AuditLogSummary } from "@bank-scanner/contracts/audit";
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiRequest } from "../lib/api";
import { CrmSelect } from "./crm-select";

const ACTION_LABELS: Record<string, { label: string; color: string; bg: string }> = {
  // Product Editor Drafts & Products
  "catalog.editor_draft.created": { label: "Создал черновик", color: "#166534", bg: "#dcfce7" },
  "catalog.editor_draft.updated": { label: "Обновил черновик", color: "#1e40af", bg: "#dbeafe" },
  "catalog.editor_draft.published": { label: "Опубликовал вклад", color: "#6d28d9", bg: "#ede9fe" },
  "catalog.editor_draft.draft": { label: "Вернул в черновик", color: "#475569", bg: "#f1f5f9" },
  "catalog.editor_draft.archived": { label: "Перенес в корзину", color: "#b45309", bg: "#fef3c7" },
  "catalog.editor_draft.permanently_deleted": { label: "Удалил из базы", color: "#b91c1c", bg: "#fee2e2" },
  "catalog.product.permanently_deleted": { label: "Удалил из базы", color: "#b91c1c", bg: "#fee2e2" },

  // Catalog Banks
  "catalog.bank.created": { label: "Добавил банк", color: "#166534", bg: "#dcfce7" },
  "catalog.bank.updated": { label: "Обновил банк", color: "#1e40af", bg: "#dbeafe" },
  "catalog.bank.archived": { label: "Архивировал банк", color: "#b45309", bg: "#fef3c7" },
  "catalog.bank.restored": { label: "Восстановил банк", color: "#0f766e", bg: "#ccfbf1" },
  "catalog.bank.deleted": { label: "Удалил банк", color: "#b91c1c", bg: "#fee2e2" },

  // Catalog Products
  "catalog.product.created": { label: "Создал продукт", color: "#166534", bg: "#dcfce7" },
  "catalog.product.updated": { label: "Обновил продукт", color: "#1e40af", bg: "#dbeafe" },
  "catalog.product.archived": { label: "Архивировал продукт", color: "#b45309", bg: "#fef3c7" },
  "catalog.product.deleted": { label: "Удалил продукт", color: "#b91c1c", bg: "#fee2e2" },

  // Catalog Offers & Versions
  "catalog.offer.created": { label: "Создал вклад", color: "#166534", bg: "#dcfce7" },
  "catalog.offer.updated": { label: "Обновил вклад", color: "#1e40af", bg: "#dbeafe" },
  "catalog.offer.archived": { label: "Архивировал вклад", color: "#b45309", bg: "#fef3c7" },
  "catalog.version.created": { label: "Создал версию", color: "#166534", bg: "#dcfce7" },
  "catalog.version.updated": { label: "Обновил версию", color: "#1e40af", bg: "#dbeafe" },
  "catalog.version.published": { label: "Опубликовал версию", color: "#6d28d9", bg: "#ede9fe" },
  "catalog.version.archived": { label: "Архивировал версию", color: "#b45309", bg: "#fef3c7" },
  "catalog.version.superseded": { label: "Заменил версию", color: "#1e40af", bg: "#dbeafe" },

  // Rate Bands
  "catalog.rate_band.created": { label: "Добавил ставку", color: "#166534", bg: "#dcfce7" },
  "catalog.rate_band.updated": { label: "Обновил ставку", color: "#1e40af", bg: "#dbeafe" },
  "catalog.rate_band.deleted": { label: "Удалил ставку", color: "#b91c1c", bg: "#fee2e2" },

  // Identity & Users
  "identity.user.created": { label: "Создал сотрудника", color: "#166534", bg: "#dcfce7" },
  "identity.user.updated": { label: "Обновил сотрудника", color: "#1e40af", bg: "#dbeafe" },
  "identity.user.archived": { label: "Заблокировал", color: "#b91c1c", bg: "#fee2e2" },
  "identity.user.deleted": { label: "Удалил сотрудника", color: "#b91c1c", bg: "#fee2e2" },
  "identity.user.role_added": { label: "Назначил роль", color: "#1e40af", bg: "#dbeafe" },
  "identity.user.role_removed": { label: "Снял роль", color: "#b91c1c", bg: "#fee2e2" },
  "identity.profile.updated": { label: "Обновил профиль", color: "#1e40af", bg: "#dbeafe" },
  "identity.password.updated": { label: "Сменил пароль", color: "#1e40af", bg: "#dbeafe" },

  // Auth
  "auth.login.succeeded": { label: "Успешный вход", color: "#166534", bg: "#dcfce7" },
  "auth.login.failed": { label: "Ошибка входа", color: "#b91c1c", bg: "#fee2e2" },
  "auth.logout": { label: "Выход из системы", color: "#475569", bg: "#f1f5f9" },

  // Consultations
  "consultation.request.created": { label: "Создал заявку", color: "#166534", bg: "#dcfce7" },
  "consultation.request.assigned": { label: "Взял в работу", color: "#1e40af", bg: "#dbeafe" },
  "consultation.request.closed": { label: "Закрыл заявку", color: "#475569", bg: "#f1f5f9" },
  "consultation.request.status_changed": { label: "Изменил статус", color: "#1e40af", bg: "#dbeafe" },
  "consultation.comment.created": { label: "Комментарий", color: "#0f766e", bg: "#ccfbf1" },
  "consultation.contact.revealed": { label: "Открыл контакты", color: "#6d28d9", bg: "#ede9fe" },
  "consultation.request.anonymized": { label: "Обезличил заявку", color: "#475569", bg: "#f1f5f9" },
  "consultation.request.updated": { label: "Обновил заявку", color: "#1e40af", bg: "#dbeafe" },
  "consultation.request.deleted": { label: "Удалил заявку", color: "#b91c1c", bg: "#fee2e2" },

  // Content & Files & Settings
  "content.bank_logo.uploaded": { label: "Загрузил логотип", color: "#1e40af", bg: "#dbeafe" },
  "content.site_settings.updated": { label: "Обновил настройки", color: "#1e40af", bg: "#dbeafe" },

  // Reviews & Complaints
  "bank_review.submitted": { label: "Новый отзыв", color: "#166534", bg: "#dcfce7" },
  "bank_review.updated": { label: "Обновил отзыв", color: "#1e40af", bg: "#dbeafe" },
  "bank_review.archived": { label: "Скрыл отзыв", color: "#b45309", bg: "#fef3c7" },
  "bank_review.customer_updated": { label: "Клиент обновил", color: "#1e40af", bg: "#dbeafe" },
  "bank_review.customer_archived": { label: "Клиент удалил", color: "#b91c1c", bg: "#fee2e2" },
  "bank_complaint.submitted": { label: "Подал жалобу", color: "#b91c1c", bg: "#fee2e2" },
  "deposit_offer_data_issue.submitted": { label: "Сообщил об ошибке", color: "#b45309", bg: "#fef3c7" },

  // Customers
  "customer.registered": { label: "Регистрация клиента", color: "#166534", bg: "#dcfce7" },
  "customer.login.succeeded": { label: "Вход клиента", color: "#166534", bg: "#dcfce7" },
  "customer.logout": { label: "Выход клиента", color: "#475569", bg: "#f1f5f9" },
  "customer.profile.updated": { label: "Профиль клиента", color: "#1e40af", bg: "#dbeafe" },
  "customer.password.updated": { label: "Пароль клиента", color: "#1e40af", bg: "#dbeafe" },
  "customer.avatar.updated": { label: "Аватар клиента", color: "#1e40af", bg: "#dbeafe" },
  "customer.avatar.deleted": { label: "Удалил аватар", color: "#b91c1c", bg: "#fee2e2" },
};

const ENTITY_LABELS: Record<string, string> = {
  "catalog.product_editor_draft": "Черновик вклада",
  "catalog.deposit_product": "Линейка вкладов",
  "catalog.deposit_offer": "Вклад",
  "catalog.deposit_offer_version": "Версия вклада",
  "catalog.interest_rate_band": "Ставка вклада",
  "catalog.bank": "Банк",
  "catalog.bank_review": "Отзыв о банке",
  "catalog.bank_complaint": "Жалоба на банк",
  "catalog.deposit_offer_data_issue": "Замечание по вкладу",
  "consultation.request": "Заявка на консультацию",
  "consultation.comment": "Комментарий к заявке",
  "identity.crm_user": "Сотрудник",
  "identity": "Аккаунт",
  "identity.customer_account": "Клиент",
  "content.bank_logo_file": "Логотип банка",
  "content.site_setting": "Настройки сайта",
  "content.customer_avatar_file": "Аватар клиента",
};

function getActionStyle(action: string): { label: string; color: string; bg: string } {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];

  const lower = action.toLowerCase();
  if (lower.includes("permanently_deleted") || lower.includes("permanent_delete")) {
    return { label: "Удалил из базы", color: "#b91c1c", bg: "#fee2e2" };
  }
  if (lower.endsWith(".deleted") || lower.includes("delete")) {
    return { label: "Удалил", color: "#b91c1c", bg: "#fee2e2" };
  }
  if (lower.endsWith(".created") || lower.includes("create")) {
    return { label: "Создал", color: "#166534", bg: "#dcfce7" };
  }
  if (lower.endsWith(".updated") || lower.includes("update")) {
    return { label: "Обновил", color: "#1e40af", bg: "#dbeafe" };
  }
  if (lower.endsWith(".published") || lower.includes("publish")) {
    return { label: "Опубликовал", color: "#6d28d9", bg: "#ede9fe" };
  }
  if (lower.endsWith(".archived") || lower.includes("archive")) {
    return { label: "В архив", color: "#b45309", bg: "#fef3c7" };
  }
  if (lower.endsWith(".restored") || lower.includes("restore")) {
    return { label: "Восстановил", color: "#0f766e", bg: "#ccfbf1" };
  }
  if (lower.endsWith(".assigned") || lower.includes("assign")) {
    return { label: "Взял в работу", color: "#1e40af", bg: "#dbeafe" };
  }
  if (lower.includes("login")) {
    return { label: "Вход", color: "#166534", bg: "#dcfce7" };
  }
  if (lower.includes("logout")) {
    return { label: "Выход", color: "#475569", bg: "#f1f5f9" };
  }

  const parts = action.split(".");
  const rawLast = parts[parts.length - 1] ?? action;
  const lastPart = rawLast.replace(/_/g, " ");
  const capitalized = lastPart.charAt(0).toUpperCase() + lastPart.slice(1);
  return { label: capitalized, color: "#475569", bg: "#f1f5f9" };
}

function getEntityLabel(entityType: string): string {
  if (ENTITY_LABELS[entityType]) return ENTITY_LABELS[entityType];
  const parts = entityType.split(".");
  const rawLast = parts[parts.length - 1] ?? entityType;
  const last = rawLast.replace(/_/g, " ");
  return last.charAt(0).toUpperCase() + last.slice(1);
}

function getInitials(name: string | null): string {
  if (!name || !name.trim()) return "??";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.charAt(0) ?? "";
  const second = parts[1]?.charAt(0) ?? "";
  if (first && second) {
    return (first + second).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function matchesActionFilter(action: string, filter: string): boolean {
  if (filter === "all") return true;
  const lower = action.toLowerCase();
  if (filter === "create") {
    return lower.includes("created") || lower.includes("submitted");
  }
  if (filter === "update") {
    return lower.includes("updated") || lower.includes("superseded");
  }
  if (filter === "delete") {
    return lower.includes("delete") || lower.includes("deleted");
  }
  if (filter === "archive") {
    return lower.includes("archive") || lower.includes("archived") || lower.includes("draft");
  }
  if (filter === "publish") {
    return lower.includes("publish") || lower.includes("published");
  }
  if (filter === "auth") {
    return lower.includes("login") || lower.includes("logout") || lower.includes("auth");
  }
  return true;
}

function matchesSearchQuery(
  log: AuditLogSummary,
  actionLabel: string,
  entityLabel: string,
  query: string
): boolean {
  if (!query) return true;
  const q = query.toLowerCase().trim();
  return (
    (log.actorName?.toLowerCase().includes(q) ?? false) ||
    (log.actorEmail?.toLowerCase().includes(q) ?? false) ||
    (log.ipAddress?.toLowerCase().includes(q) ?? false) ||
    (log.entityId?.toLowerCase().includes(q) ?? false) ||
    log.action.toLowerCase().includes(q) ||
    actionLabel.toLowerCase().includes(q) ||
    log.entityType.toLowerCase().includes(q) ||
    entityLabel.toLowerCase().includes(q)
  );
}

export function AuditWorkspace({ csrfToken }: { csrfToken: string }) {
  const [logs, setLogs] = useState<AuditLogSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [actionFilter, setActionFilter] = useState("all");

  const fetchLogs = useCallback(
    async (cursor?: string) => {
      try {
        const qs = cursor ? `?cursor=${cursor}` : "";
        const res: AuditLogPage = await apiRequest(`/crm/audit-logs${qs}`, { method: "GET" }, csrfToken);
        if (cursor) {
          setLogs((prev) => [...prev, ...res.items]);
        } else {
          setLogs(res.items);
        }
        setNextCursor(res.nextCursor);
        setError(null);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [csrfToken]
  );

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  // Statistics
  const stats = useMemo(() => {
    const today = new Date().toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
    const actors = new Set<string>();
    let todayCount = 0;
    for (const log of logs) {
      if (log.actorEmail) actors.add(log.actorEmail);
      else if (log.actorName) actors.add(log.actorName);
      const d = new Date(log.createdAt).toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
      if (d === today) todayCount++;
    }
    return {
      total: logs.length,
      actorsCount: actors.size,
      todayCount
    };
  }, [logs]);

  // Filtered logs
  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      const actionStyle = getActionStyle(log.action);
      const entityLabel = getEntityLabel(log.entityType);
      if (!matchesActionFilter(log.action, actionFilter)) return false;
      if (!matchesSearchQuery(log, actionStyle.label, entityLabel, searchQuery)) return false;
      return true;
    });
  }, [logs, actionFilter, searchQuery]);

  // Group logs by date
  const groupedLogs = useMemo(() => {
    const grouped: Record<string, AuditLogSummary[]> = {};
    for (const log of filteredLogs) {
      const d = new Date(log.createdAt);
      const dateStr = d.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
      if (!grouped[dateStr]) grouped[dateStr] = [];
      grouped[dateStr].push(log);
    }
    return grouped;
  }, [filteredLogs]);

  return (
    <div
      className="crm-content audit-workspace"
      style={{
        padding: "32px 40px",
        background: "#f9fafb",
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        width: "100%",
        boxSizing: "border-box"
      }}
    >
      {/* ── HEADER & STATS CARD ── */}
      <div
        style={{
          background: "#fff",
          borderRadius: "24px",
          padding: "24px 32px",
          boxShadow: "0 4px 20px rgba(0,0,0,0.03)",
          display: "flex",
          flexDirection: "column",
          gap: "20px",
          marginBottom: "24px"
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "16px" }}>
          <div>
            <h1 style={{ fontSize: "28px", fontWeight: 700, color: "#111", margin: "0 0 8px 0", letterSpacing: "-0.02em" }}>
              Журнал действий
            </h1>
            <p style={{ margin: 0, color: "#6b7280", fontSize: "15px" }}>История активности сотрудников в CRM.</p>
          </div>
          <div style={{ display: "flex", gap: "16px", alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "14px", color: "#16a34a", fontWeight: 500 }}>
              <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#16a34a" }} />
              {stats.total} событий
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "14px", color: "#3b82f6", fontWeight: 500 }}>
              <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#3b82f6" }} />
              {stats.actorsCount} сотрудников
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "14px", color: "#f59e0b", fontWeight: 500 }}>
              <span style={{ width: "8px", height: "8px", borderRadius: "50%", background: "#f59e0b" }} />
              {stats.todayCount} сегодня
            </span>
          </div>
        </div>

        {/* ── SEARCH & FILTER CONTROLS ── */}
        <div style={{ display: "flex", gap: "14px", alignItems: "center", flexWrap: "wrap" }}>
          <label style={{ flexGrow: 1, position: "relative", minWidth: "280px" }}>
            <span
              aria-hidden="true"
              style={{
                position: "absolute",
                left: "16px",
                top: "50%",
                transform: "translateY(-50%)",
                color: "#9ca3af",
                fontSize: "18px"
              }}
            >
              ⌕
            </span>
            <input
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск по сотруднику, действию, объекту или IP..."
              type="search"
              value={searchQuery}
              style={{
                width: "100%",
                padding: "12px 16px 12px 44px",
                borderRadius: "12px",
                border: "1px solid #e5e7eb",
                fontSize: "14px",
                outline: "none",
                background: "#f9fafb",
                boxSizing: "border-box",
                transition: "all 0.2s"
              }}
              onFocus={(e) => {
                e.currentTarget.style.background = "#fff";
                e.currentTarget.style.borderColor = "#16a34a";
                e.currentTarget.style.boxShadow = "0 0 0 4px rgba(22, 163, 74, 0.1)";
              }}
              onBlur={(e) => {
                e.currentTarget.style.background = "#f9fafb";
                e.currentTarget.style.borderColor = "#e5e7eb";
                e.currentTarget.style.boxShadow = "none";
              }}
            />
          </label>

          <CrmSelect
            aria-label="Фильтр по типу действия"
            variant="filter"
            onChange={(e) => setActionFilter(e.target.value)}
            value={actionFilter}
            style={{ minWidth: "190px" }}
          >
            <option value="all">Все типы действий</option>
            <option value="create">Создание</option>
            <option value="update">Редактирование</option>
            <option value="delete">Удаление</option>
            <option value="archive">Архивация / Корзина</option>
            <option value="publish">Публикация</option>
            <option value="auth">Вход / Выход</option>
          </CrmSelect>

          {(searchQuery || actionFilter !== "all") && (
            <button
              onClick={() => {
                setSearchQuery("");
                setActionFilter("all");
              }}
              style={{
                padding: "10px 16px",
                borderRadius: "10px",
                border: "1px solid #e2e8f0",
                background: "#fff",
                color: "#64748b",
                fontSize: "13px",
                fontWeight: 500,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px"
              }}
              type="button"
            >
              ✕ Сбросить
            </button>
          )}
        </div>
      </div>

      {/* ── LOADING / ERROR / EMPTY STATES ── */}
      {loading && (
        <div style={{ background: "#fff", borderRadius: "16px", padding: "40px", textAlign: "center", color: "#64748b" }}>
          Загрузка журнала действий...
        </div>
      )}

      {error && (
        <div
          style={{
            background: "#fee2e2",
            border: "1px solid #fecaca",
            color: "#991b1b",
            borderRadius: "14px",
            padding: "16px 20px",
            marginBottom: "20px"
          }}
          role="alert"
        >
          Ошибка загрузки: {error}
        </div>
      )}

      {!loading && !error && Object.keys(groupedLogs).length === 0 && (
        <div
          style={{
            background: "#fff",
            borderRadius: "20px",
            padding: "60px 24px",
            textAlign: "center",
            boxShadow: "0 2px 12px rgba(0,0,0,0.02)"
          }}
        >
          <div style={{ fontSize: "36px", marginBottom: "12px" }}>📋</div>
          <div style={{ fontSize: "17px", fontWeight: 600, color: "#1e293b", marginBottom: "6px" }}>
            {logs.length === 0 ? "В журнале пока нет записей" : "Ничего не найдено по вашему запросу"}
          </div>
          <div style={{ fontSize: "14px", color: "#64748b" }}>
            {logs.length === 0
              ? "Действия сотрудников в CRM будут автоматически фиксироваться здесь."
              : "Попробуйте изменить поисковый запрос или сбросить фильтры."}
          </div>
          {(searchQuery || actionFilter !== "all") && (
            <button
              onClick={() => {
                setSearchQuery("");
                setActionFilter("all");
              }}
              style={{
                marginTop: "16px",
                padding: "8px 18px",
                borderRadius: "10px",
                border: "1px solid #cbd5e1",
                background: "#fff",
                color: "#166534",
                fontWeight: 600,
                fontSize: "14px",
                cursor: "pointer"
              }}
              type="button"
            >
              Сбросить фильтры
            </button>
          )}
        </div>
      )}

      {/* ── MAIN TABLE VIEW ── */}
      {!loading && !error && Object.keys(groupedLogs).length > 0 && (
        <div style={{ paddingBottom: "60px", width: "100%" }}>
          {Object.entries(groupedLogs).map(([dateStr, dayLogs]) => (
            <div key={dateStr} style={{ marginBottom: "28px" }}>
              {/* Date Header Separator */}
              <div style={{ display: "flex", alignItems: "center", gap: "12px", margin: "20px 0 14px 0" }}>
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                    background: "#f1f5f9",
                    padding: "6px 14px",
                    borderRadius: "10px",
                    color: "#334155",
                    fontWeight: 600,
                    fontSize: "13px"
                  }}
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                    <line x1="16" y1="2" x2="16" y2="6" />
                    <line x1="8" y1="2" x2="8" y2="6" />
                    <line x1="3" y1="10" x2="21" y2="10" />
                  </svg>
                  {dateStr}
                </div>
                <div style={{ flex: 1, height: "1px", background: "#e2e8f0" }} />
                <span style={{ fontSize: "12px", color: "#94a3b8", fontWeight: 500 }}>
                  {dayLogs.length}{" "}
                  {dayLogs.length === 1 ? "событие" : dayLogs.length >= 2 && dayLogs.length <= 4 ? "события" : "событий"}
                </span>
              </div>

              {/* Responsive Scrollable Container */}
              <div style={{ width: "100%", overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
                <div style={{ minWidth: "940px", display: "flex", flexDirection: "column", gap: "8px" }}>
                  {/* Table Column Header */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "95px minmax(220px, 1.3fr) minmax(180px, 1.1fr) minmax(220px, 1.4fr) 130px",
                      gap: "16px",
                      padding: "10px 20px",
                      color: "#94a3b8",
                      fontSize: "11px",
                      fontWeight: 700,
                      textTransform: "uppercase",
                      letterSpacing: "0.05em"
                    }}
                  >
                    <div>Время</div>
                    <div>Сотрудник</div>
                    <div>Действие</div>
                    <div>Объект</div>
                    <div style={{ textAlign: "right" }}>IP-адрес</div>
                  </div>

                  {/* Log Rows */}
                  {dayLogs.map((log) => {
                    const style = getActionStyle(log.action);
                    const entityLabel = getEntityLabel(log.entityType);
                    const initials = getInitials(log.actorName);
                    const timeStr = new Date(log.createdAt).toLocaleTimeString("ru-RU", {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit"
                    });

                    return (
                      <div
                        key={log.id}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "95px minmax(220px, 1.3fr) minmax(180px, 1.1fr) minmax(220px, 1.4fr) 130px",
                          gap: "16px",
                          alignItems: "center",
                          padding: "14px 20px",
                          background: "#fff",
                          borderRadius: "14px",
                          border: "1px solid #edf2f7",
                          boxShadow: "0 1px 4px rgba(0,0,0,0.02)",
                          transition: "all 0.15s ease"
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.borderColor = "#cbd5e1";
                          e.currentTarget.style.boxShadow = "0 4px 14px rgba(0,0,0,0.05)";
                          e.currentTarget.style.transform = "translateY(-1px)";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.borderColor = "#edf2f7";
                          e.currentTarget.style.boxShadow = "0 1px 4px rgba(0,0,0,0.02)";
                          e.currentTarget.style.transform = "none";
                        }}
                      >
                        {/* 1. Time */}
                        <div style={{ minWidth: 0 }}>
                          <span
                            style={{
                              fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                              fontSize: "12px",
                              fontWeight: 600,
                              color: "#475569",
                              background: "#f8fafc",
                              padding: "4px 8px",
                              borderRadius: "6px",
                              border: "1px solid #e2e8f0",
                              display: "inline-block"
                            }}
                          >
                            {timeStr}
                          </span>
                        </div>

                        {/* 2. Employee */}
                        <div style={{ minWidth: 0, display: "flex", alignItems: "center", gap: "12px" }}>
                          <div
                            style={{
                              width: "36px",
                              height: "36px",
                              borderRadius: "50%",
                              background: "#e0f2fe",
                              color: "#0284c7",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontWeight: 700,
                              fontSize: "12px",
                              flexShrink: 0
                            }}
                          >
                            {initials}
                          </div>
                          <div style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
                            <span
                              style={{
                                fontWeight: 600,
                                fontSize: "14px",
                                color: "#0f172a",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap"
                              }}
                              title={log.actorName ?? "Система"}
                            >
                              {log.actorName ?? "Система"}
                            </span>
                            <span
                              style={{
                                fontSize: "12px",
                                color: "#64748b",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap"
                              }}
                              title={log.actorEmail ?? "—"}
                            >
                              {log.actorEmail ?? "—"}
                            </span>
                          </div>
                        </div>

                        {/* 3. Action */}
                        <div style={{ minWidth: 0 }}>
                          <span
                            style={{
                              background: style.bg,
                              color: style.color,
                              padding: "5px 12px",
                              borderRadius: "8px",
                              fontSize: "13px",
                              fontWeight: 600,
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "6px",
                              maxWidth: "100%",
                              boxSizing: "border-box"
                            }}
                            title={log.action}
                          >
                            <span
                              style={{
                                width: "6px",
                                height: "6px",
                                borderRadius: "50%",
                                background: style.color,
                                flexShrink: 0
                              }}
                            />
                            <span
                              style={{
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap"
                              }}
                            >
                              {style.label}
                            </span>
                          </span>
                        </div>

                        {/* 4. Entity Object */}
                        <div style={{ minWidth: 0, display: "flex", alignItems: "center", gap: "8px" }}>
                          <span
                            style={{
                              fontSize: "14px",
                              fontWeight: 600,
                              color: "#1e293b",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap"
                            }}
                            title={log.entityType}
                          >
                            {entityLabel}
                          </span>
                          {log.entityId && (
                            <span
                              style={{
                                background: "#f1f5f9",
                                color: "#475569",
                                border: "1px solid #e2e8f0",
                                padding: "2px 7px",
                                borderRadius: "6px",
                                fontSize: "11px",
                                fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                                fontWeight: 600,
                                flexShrink: 0
                              }}
                            >
                              #{log.entityId}
                            </span>
                          )}
                        </div>

                        {/* 5. IP Address */}
                        <div style={{ minWidth: 0, textAlign: "right" }}>
                          <span
                            style={{
                              fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                              fontSize: "12px",
                              color: "#64748b",
                              background: "#f8fafc",
                              padding: "3px 8px",
                              borderRadius: "6px",
                              border: "1px solid #e2e8f0",
                              display: "inline-block"
                            }}
                          >
                            {log.ipAddress || "—"}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}

          {/* Load More Button */}
          {nextCursor && (
            <div style={{ textAlign: "center", marginTop: "28px" }}>
              <button
                onClick={() => {
                  setLoadingMore(true);
                  void fetchLogs(nextCursor);
                }}
                disabled={loadingMore}
                style={{
                  background: "#fff",
                  border: "1px solid #e2e8f0",
                  color: "#166534",
                  fontWeight: 600,
                  fontSize: "14px",
                  padding: "12px 28px",
                  borderRadius: "12px",
                  cursor: loadingMore ? "wait" : "pointer",
                  boxShadow: "0 2px 6px rgba(0,0,0,0.03)",
                  transition: "all 0.2s"
                }}
                type="button"
              >
                {loadingMore ? "Загрузка..." : "Загрузить ещё"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
