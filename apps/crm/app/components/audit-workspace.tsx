import type { AuditLogPage, AuditLogSummary } from "@bank-scanner/contracts/audit";
import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../lib/api";


const ACTION_LABELS: Record<string, { label: string, color: string, bg: string }> = {
  // Identity & Auth
  "identity.user.created": { label: "Создал пользователя", color: "#166534", bg: "#dcfce7" },
  "identity.user.updated": { label: "Обновил пользователя", color: "#1e40af", bg: "#dbeafe" },
  "identity.user.archived": { label: "Отключил пользователя", color: "#991b1b", bg: "#fee2e2" },
  "identity.user.deleted": { label: "Удалил пользователя", color: "#991b1b", bg: "#fee2e2" },
  "identity.user.role_added": { label: "Добавил роль", color: "#1e40af", bg: "#dbeafe" },
  "identity.user.role_removed": { label: "Удалил роль", color: "#991b1b", bg: "#fee2e2" },
  "auth.login.succeeded": { label: "Успешный вход", color: "#166534", bg: "#dcfce7" },
  "auth.login.failed": { label: "Неудачный вход", color: "#991b1b", bg: "#fee2e2" },
  "auth.logout": { label: "Выход", color: "#475569", bg: "#f1f5f9" },
  "identity.profile.updated": { label: "Обновил профиль", color: "#1e40af", bg: "#dbeafe" },
  "identity.password.updated": { label: "Сменил пароль", color: "#1e40af", bg: "#dbeafe" },

  // Catalog
  "catalog.bank.created": { label: "Добавил банк", color: "#166534", bg: "#dcfce7" },
  "catalog.bank.updated": { label: "Обновил банк", color: "#1e40af", bg: "#dbeafe" },
  "catalog.bank.archived": { label: "Архивировал банк", color: "#92400e", bg: "#fef3c7" },
  "catalog.bank.restored": { label: "Восстановил банк", color: "#166534", bg: "#dcfce7" },
  "catalog.bank.deleted": { label: "Удалил банк", color: "#991b1b", bg: "#fee2e2" },
  
  "catalog.product.created": { label: "Создал продукт", color: "#166534", bg: "#dcfce7" },
  "catalog.product.updated": { label: "Обновил продукт", color: "#1e40af", bg: "#dbeafe" },
  "catalog.product.archived": { label: "Архивировал продукт", color: "#92400e", bg: "#fef3c7" },
  "catalog.product.deleted": { label: "Удалил продукт", color: "#991b1b", bg: "#fee2e2" },

  "catalog.offer.created": { label: "Создал вклад", color: "#166534", bg: "#dcfce7" },
  "catalog.offer.updated": { label: "Обновил вклад", color: "#1e40af", bg: "#dbeafe" },
  "catalog.offer.archived": { label: "Архивировал вклад", color: "#92400e", bg: "#fef3c7" },

  "catalog.version.created": { label: "Создал черновик вклада", color: "#166534", bg: "#dcfce7" },
  "catalog.version.updated": { label: "Обновил черновик", color: "#1e40af", bg: "#dbeafe" },
  "catalog.version.published": { label: "Опубликовал вклад", color: "#5b21b6", bg: "#ede9fe" },
  "catalog.version.archived": { label: "Архивировал версию", color: "#92400e", bg: "#fef3c7" },
  "catalog.version.superseded": { label: "Обновил активную версию", color: "#1e40af", bg: "#dbeafe" },
  
  "catalog.rate_band.created": { label: "Добавил ставку", color: "#166534", bg: "#dcfce7" },
  "catalog.rate_band.updated": { label: "Обновил ставку", color: "#1e40af", bg: "#dbeafe" },
  "catalog.rate_band.deleted": { label: "Удалил ставку", color: "#991b1b", bg: "#fee2e2" },

  // Content & Files
  "content.bank_logo.uploaded": { label: "Загрузил логотип", color: "#1e40af", bg: "#dbeafe" },
  "content.site_settings.updated": { label: "Обновил настройки сайта", color: "#1e40af", bg: "#dbeafe" },

  // Consultations
  "consultation.request.created": { label: "Создал заявку", color: "#166534", bg: "#dcfce7" },
  "consultation.request.assigned": { label: "Взял заявку в работу", color: "#1e40af", bg: "#dbeafe" },
  "consultation.comment.created": { label: "Оставил комментарий", color: "#0f766e", bg: "#ccfbf1" },
  "consultation.contact.revealed": { label: "Открыл контакты клиента", color: "#5b21b6", bg: "#ede9fe" },
  "consultation.request.anonymized": { label: "Анонимизировал заявку", color: "#475569", bg: "#f1f5f9" },
  "consultation.request.updated": { label: "Обновил заявку", color: "#1e40af", bg: "#dbeafe" },
  "consultation.request.deleted": { label: "Удалил заявку", color: "#991b1b", bg: "#fee2e2" },

  // Customers
  "customer.registered": { label: "Зарегистрировался", color: "#166534", bg: "#dcfce7" },
  "customer.login.succeeded": { label: "Вход клиента", color: "#166534", bg: "#dcfce7" },
  "customer.logout": { label: "Выход клиента", color: "#475569", bg: "#f1f5f9" },
  "customer.profile.updated": { label: "Обновил профиль", color: "#1e40af", bg: "#dbeafe" },
  "customer.password.updated": { label: "Изменил пароль", color: "#1e40af", bg: "#dbeafe" },
  "customer.avatar.updated": { label: "Обновил аватар", color: "#1e40af", bg: "#dbeafe" },
  "customer.avatar.deleted": { label: "Удалил аватар", color: "#991b1b", bg: "#fee2e2" },

  // Reviews & Issues
  "bank_review.submitted": { label: "Оставил отзыв", color: "#166534", bg: "#dcfce7" },
  "bank_complaint.submitted": { label: "Подал жалобу", color: "#991b1b", bg: "#fee2e2" },
  "deposit_offer_data_issue.submitted": { label: "Сообщил об ошибке", color: "#92400e", bg: "#fef3c7" },
};

const ENTITY_LABELS: Record<string, string> = {
  "identity.crm_user": "Сотрудник",
  "identity": "Аккаунт",
  "catalog.bank": "Банк",
  "catalog.deposit_product": "Линейка вкладов",
  "catalog.deposit_offer": "Вклад",
  "catalog.deposit_offer_version": "Версия вклада",
  "catalog.interest_rate_band": "Ставка",
  "content.bank_logo_file": "Логотип банка",
  "content.site_setting": "Настройка сайта",
  "consultation.request": "Заявка",
  "consultation.comment": "Комментарий",
  "identity.customer_account": "Клиент",
  "content.customer_avatar_file": "Аватар клиента",
  "catalog.bank_complaint": "Жалоба",
  "catalog.deposit_offer_data_issue": "Ошибка в данных",
  "catalog.bank_review": "Отзыв",
};

function getActionStyle(action: string) {
  const match = ACTION_LABELS[action];
  if (match) return match;
  
  const parts = action.split(".");
  const lastPart = parts[parts.length - 1];
  
  let label = action;
  let bg = "#f1f5f9";
  let color = "#475569";
  
  if (lastPart === "created" || lastPart === "submitted") { label = "Создал"; bg = "#dcfce7"; color = "#166534"; }
  else if (lastPart === "updated") { label = "Обновил"; bg = "#dbeafe"; color = "#1e40af"; }
  else if (lastPart === "deleted") { label = "Удалил"; bg = "#fee2e2"; color = "#991b1b"; }
  else if (lastPart === "archived") { label = "Архивировал"; bg = "#fef3c7"; color = "#92400e"; }
  else if (lastPart === "published") { label = "Опубликовал"; bg = "#ede9fe"; color = "#5b21b6"; }
  
  return { label, color, bg };
}

function getEntityLabel(entityType: string) {
  return ENTITY_LABELS[entityType] || entityType;
}

export function AuditWorkspace({ csrfToken }: { csrfToken: string }) {
  const [logs, setLogs] = useState<AuditLogSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchLogs = useCallback(async (cursor?: string) => {
    try {
      const qs = cursor ? `?cursor=${cursor}` : "";
      const res: AuditLogPage = await apiRequest(`/crm/audit-logs${qs}`, { method: "GET" }, csrfToken);
      if (cursor) {
        setLogs(prev => [...prev, ...res.items]);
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
  }, [csrfToken]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  if (loading) return <div className="p-4">Загрузка...</div>;
  if (error) return <div className="p-4 text-red-500">Ошибка: {error}</div>;

  // Group logs by date
  const groupedLogs: Record<string, AuditLogSummary[]> = {};
  for (const log of logs) {
    const d = new Date(log.createdAt);
    const dateStr = d.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
    if (!groupedLogs[dateStr]) groupedLogs[dateStr] = [];
    groupedLogs[dateStr].push(log);
  }

  return (
    <div className="crm-content" style={{ padding: "32px 40px", background: "#f9fafb", minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <div style={{ background: '#fff', borderRadius: '24px', padding: '24px 32px', boxShadow: '0 4px 20px rgba(0,0,0,0.03)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <div>
          <h1 style={{ fontSize: '28px', fontWeight: 700, color: '#111', margin: '0 0 8px 0', letterSpacing: '-0.02em' }}>Журнал действий</h1>
          <p style={{ margin: 0, color: '#6b7280', fontSize: '15px' }}>История активности сотрудников в CRM.</p>
        </div>
      </div>
      
      <div style={{ paddingBottom: 60 }}>
        {Object.entries(groupedLogs).map(([dateStr, dayLogs]) => (
          <div key={dateStr} style={{ marginBottom: 30 }}>
            <h3 style={{ marginBottom: 15, paddingBottom: 5, borderBottom: '2px solid #e2e8f0', color: '#334155', fontWeight: 600, fontSize: 16 }}>
              {dateStr}
            </h3>
            <div className="employee-table">
              <div className="employee-table__head" style={{ gridTemplateColumns: '100px 200px 180px 150px minmax(200px, 1fr)' }}>
                <div className="employee-cell">Время</div>
                <div className="employee-cell">Сотрудник</div>
                <div className="employee-cell">Действие</div>
                <div className="employee-cell">Объект</div>
                <div className="employee-cell">IP-адрес</div>
              </div>
              <div>
                {dayLogs.map((log) => (
                  <div key={log.id} className="employee-row" style={{ gridTemplateColumns: '100px 200px 180px 150px minmax(200px, 1fr)' }}>
                    <div className="employee-cell">
                      {new Date(log.createdAt).toLocaleString("ru-RU", {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit"
                      })}
                    </div>
                    <div className="employee-cell">
                      <strong>{log.actorName}</strong>
                      <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>{log.actorEmail}</div>
                    </div>
                    <div className="employee-cell">
                       {(() => {
                         const style = getActionStyle(log.action);
                         return (
                           <span style={{ 
                             background: style.bg, 
                             color: style.color,
                             padding: '4px 8px', 
                             borderRadius: '6px', 
                             fontSize: '13px',
                             fontWeight: 500,
                             display: 'inline-block'
                           }} title={log.action}>
                             {style.label}
                           </span>
                         );
                       })()}
                    </div>
                    <div className="employee-cell">
                      <strong style={{ fontSize: '14px', color: '#111' }} title={log.entityType}>{getEntityLabel(log.entityType)}</strong>
                      {log.entityId && <span style={{ color: '#64748b', fontSize: '12px', marginLeft: 6 }}>ID: {log.entityId}</span>}
                    </div>
                    <div className="employee-cell" style={{ color: '#64748b', fontSize: 12 }}>{log.ipAddress}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}
        {logs.length === 0 && <div className="p-4">Нет записей.</div>}
        
        {nextCursor && (
          <div style={{ textAlign: 'center', marginTop: 20 }}>
            <button 
              className="button button--primary" 
              onClick={() => {
                setLoadingMore(true);
                void fetchLogs(nextCursor);
              }}
              disabled={loadingMore}
            >
              {loadingMore ? "Загрузка..." : "Загрузить еще"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
