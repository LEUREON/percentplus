import type { AuditLogPage, AuditLogSummary } from "@bank-scanner/contracts";
import { useEffect, useState } from "react";
import { apiRequest } from "../lib/api";

export function AuditWorkspace({ csrfToken }: { csrfToken: string }) {
  const [logs, setLogs] = useState<AuditLogSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest("/crm/audit-logs", { method: "GET" }, csrfToken)
      .then((res: AuditLogPage) => {
        setLogs(res.items);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, [csrfToken]);

  if (loading) return <div className="p-4">Загрузка...</div>;
  if (error) return <div className="p-4 text-red-500">Ошибка: {error}</div>;

  return (
    <div className="catalog-workspace">
      <div style={{ padding: 20 }}>
        <div className="employee-table">
          <div className="employee-table__head" style={{ gridTemplateColumns: '150px 200px 150px 150px minmax(200px, 1fr)' }}>
            <div className="employee-cell">Время</div>
            <div className="employee-cell">Сотрудник</div>
            <div className="employee-cell">Действие</div>
            <div className="employee-cell">Объект</div>
            <div className="employee-cell">IP-адрес</div>
          </div>
          <div>
            {logs.map((log) => (
              <div key={log.id} className="employee-row" style={{ gridTemplateColumns: '150px 200px 150px 150px minmax(200px, 1fr)' }}>
                <div className="employee-cell">
                  {new Date(log.createdAt).toLocaleString("ru-RU", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit"
                  })}
                </div>
                <div className="employee-cell">
                  <strong>{log.actorName}</strong>
                  <div style={{ fontSize: 11, color: '#64748b' }}>{log.actorEmail}</div>
                </div>
                <div className="employee-cell">{log.action}</div>
                <div className="employee-cell">
                  {log.entityType} {log.entityId && `#${log.entityId}`}
                </div>
                <div className="employee-cell" style={{ color: '#64748b' }}>{log.ipAddress}</div>
              </div>
            ))}
            {logs.length === 0 && <div className="p-4">Нет записей.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
