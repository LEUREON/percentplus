import type { AuditLogPage, AuditLogSummary } from "@bank-scanner/contracts/audit";
import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../lib/api";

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
                       <span style={{ 
                         background: '#f1f5f9', 
                         padding: '2px 6px', 
                         borderRadius: 4, 
                         fontSize: 12,
                         fontFamily: 'monospace'
                       }}>
                         {log.action}
                       </span>
                    </div>
                    <div className="employee-cell">
                      <strong style={{ fontSize: 13 }}>{log.entityType}</strong>
                      {log.entityId && <span style={{ color: '#64748b', fontSize: 12, marginLeft: 4 }}>#{log.entityId}</span>}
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
