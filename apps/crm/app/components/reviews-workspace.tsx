import type { CrmBankReviewListItem, CrmBankReviewPage } from "@bank-scanner/contracts/crm-reviews";
import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../lib/api";

function formatDate(dateStr: string) {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit"
  }).format(new Date(dateStr));
}

function StatusBadge({ status }: { status: string }) {
  if (status === 'published') return <span style={{ background: '#dcfce7', color: '#166534', padding: '2px 8px', borderRadius: '4px', fontSize: '12px' }}>Опубликован</span>;
  if (status === 'rejected') return <span style={{ background: '#fee2e2', color: '#991b1b', padding: '2px 8px', borderRadius: '4px', fontSize: '12px' }}>Отклонен</span>;
  return <span style={{ background: '#fef08a', color: '#854d0e', padding: '2px 8px', borderRadius: '4px', fontSize: '12px' }}>На модерации</span>;
}

export function ReviewsWorkspace({ csrfToken }: { csrfToken: string }) {
  const [items, setItems] = useState<CrmBankReviewListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>("");

  const load = useCallback(async (cursor?: string) => {
    try {
      const qs = new URLSearchParams();
      if (cursor) qs.set("cursor", cursor);
      if (filterStatus) qs.set("status", filterStatus);
      const res = await apiRequest<CrmBankReviewPage>(`/crm/reviews?${qs.toString()}`);
      if (cursor) setItems(prev => [...prev, ...res.items]);
      else setItems(res.items);
      setNextCursor(res.nextCursor);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [filterStatus]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const handleUpdateStatus = async (publicId: string, status: "published" | "rejected") => {
    if (!confirm(`Вы уверены, что хотите ${status === 'published' ? 'опубликовать' : 'отклонить'} этот отзыв?`)) return;
    try {
      await apiRequest(`/crm/reviews/${publicId}`, {
        method: "PATCH",
        body: JSON.stringify({ status })
      }, csrfToken);
      setItems(prev => prev.map(i => i.publicId === publicId ? { ...i, status } : i));
    } catch (e) {
      alert("Ошибка при обновлении статуса");
    }
  };

  return (
    <div className="crm-content" style={{ padding: "32px 40px", background: "#f9fafb", minHeight: "100vh" }}>
      <div style={{ background: '#fff', borderRadius: '24px', padding: '24px 32px', boxShadow: '0 4px 20px rgba(0,0,0,0.03)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <h1 style={{ fontSize: '28px', fontWeight: 700, margin: 0 }}>Отзывы</h1>
        <select 
          value={filterStatus} 
          onChange={e => setFilterStatus(e.target.value)}
          style={{ padding: '8px 16px', borderRadius: '8px', border: '1px solid #ddd' }}
        >
          <option value="">Все статусы</option>
          <option value="pending">На модерации</option>
          <option value="published">Опубликованы</option>
          <option value="rejected">Отклонены</option>
        </select>
      </div>

      {loading && items.length === 0 ? <div style={{ padding: '24px' }}>Загрузка...</div> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {items.map(review => (
            <div key={review.publicId} style={{ background: '#fff', borderRadius: '16px', padding: '24px', boxShadow: '0 2px 10px rgba(0,0,0,0.05)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ fontSize: '18px', fontWeight: 600, color: '#111' }}>{review.title}</div>
                  <div style={{ fontSize: '14px', color: '#666', marginTop: '4px' }}>
                    {review.bankName} • Рейтинг: {review.rating}/5
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px' }}>
                  <StatusBadge status={review.status} />
                  <div style={{ fontSize: '13px', color: '#999' }}>{formatDate(review.createdAt)}</div>
                </div>
              </div>
              
              <div style={{ padding: '16px', background: '#f8fafc', borderRadius: '12px', fontSize: '15px', lineHeight: '1.5', color: '#333' }}>
                {review.body}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '8px' }}>
                <div style={{ display: 'flex', gap: '16px', fontSize: '14px', color: '#666' }}>
                  <span>Автор: <strong>{review.customer.displayName}</strong> ({review.customer.email})</span>
                  <span>👍 {review.likes} 👎 {review.dislikes}</span>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {review.status !== 'published' && (
                    <button onClick={() => handleUpdateStatus(review.publicId, 'published')} style={{ padding: '6px 12px', background: '#16a34a', color: '#fff', borderRadius: '6px', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: 500 }}>
                      Опубликовать
                    </button>
                  )}
                  {review.status !== 'rejected' && (
                    <button onClick={() => handleUpdateStatus(review.publicId, 'rejected')} style={{ padding: '6px 12px', background: '#dc2626', color: '#fff', borderRadius: '6px', border: 'none', cursor: 'pointer', fontSize: '13px', fontWeight: 500 }}>
                      Отклонить (Удалить)
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
          {items.length === 0 && <div style={{ padding: '24px', textAlign: 'center', color: '#666' }}>Нет отзывов</div>}
          {nextCursor && (
            <button onClick={() => load(nextCursor)} disabled={loading} style={{ padding: '12px', background: '#f1f5f9', border: 'none', borderRadius: '8px', cursor: 'pointer', color: '#334155', fontWeight: 600 }}>
              {loading ? 'Загрузка...' : 'Показать еще'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
