import type { CrmBankReviewListItem, CrmBankReviewPage, CrmReviewBank, UpdateCrmReviewRequest, UpdatedCrmReview } from "@bank-scanner/contracts/crm-reviews";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { apiRequest } from "../lib/api";
import { CrmSelect } from "./crm-select";
import styles from "./reviews-workspace.module.css";

const dateFormat = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit"
});
const ratingLabels = [
  ["openingRating", "Оформление"], ["productRating", "Условия продукта"],
  ["serviceRating", "Обслуживание"], ["digitalRating", "Онлайн-сервисы"],
  ["transparencyRating", "Прозрачность условий"]
] as const;

function ReviewEditor({ review, onSave, onCancel }: {
  review: CrmBankReviewListItem; onSave: (input: UpdateCrmReviewRequest) => Promise<void>; onCancel: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (key: string) => String(data.get(key) ?? "").trim();
    const title = text("title"), body = text("body"), pros = text("pros"), cons = text("cons");
    if (!title || !body || (pros && pros.length < 3) || (cons && cons.length < 3)) {
      setError("Заполните заголовок и текст. Плюсы и минусы — от 3 символов либо пустые.");
      return;
    }
    setSaving(true); setError(null);
    try {
      await onSave({
        title, body, ...(pros ? { pros } : {}), ...(cons ? { cons } : {}),
        openingRating: Number(data.get("openingRating")), productRating: Number(data.get("productRating")),
        serviceRating: Number(data.get("serviceRating")), digitalRating: Number(data.get("digitalRating")),
        transparencyRating: Number(data.get("transparencyRating")), updatedAt: review.updatedAt
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось сохранить отзыв.");
    } finally { setSaving(false); }
  }
  return <form className={styles.editor} aria-label="Редактирование отзыва" onSubmit={event => void submit(event)}>
    <p>Изменения сразу появятся на сайте. Автор и банк сохранятся, правки попадут в журнал.</p>
    <fieldset disabled={saving}>
      <label>Заголовок<input autoFocus name="title" defaultValue={review.title} required maxLength={40} /></label>
      <label>Текст отзыва<textarea aria-label="Текст отзыва" name="body" defaultValue={review.body} required maxLength={10000} rows={7} /></label>
      <div className={styles.editorColumns}>
        <label>Плюсы<textarea aria-label="Плюсы" name="pros" defaultValue={review.pros ?? ""} minLength={3} maxLength={1000} rows={3} /></label>
        <label>Минусы<textarea aria-label="Минусы" name="cons" defaultValue={review.cons ?? ""} minLength={3} maxLength={1000} rows={3} /></label>
      </div>
      <div className={styles.ratings}>{ratingLabels.map(([key, label]) => <label key={key}>{label}<select aria-label={label} name={key} defaultValue={review[key]}>{[1,2,3,4,5].map(value => <option key={value} value={value}>{value}/5</option>)}</select></label>)}</div>
    </fieldset>
    {error ? <p role="alert" className="page-message page-message--error">{error}</p> : null}
    <div className={styles.controls}>
      <button className={styles.saveButton} type="submit" disabled={saving}>{saving ? "Сохраняем…" : "Сохранить изменения"}</button>
      <button type="button" disabled={saving} onClick={() => { if (window.confirm("Отменить редактирование? Несохранённые изменения будут потеряны.")) onCancel(); }}>Отмена</button>
    </div>
  </form>;
}

export function ReviewsWorkspace({ csrfToken, canManage, onReviewsChanged }: {
  csrfToken: string; canManage: boolean; onReviewsChanged: () => void;
}) {
  const [items, setItems] = useState<CrmBankReviewListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");
  const [bankPublicId, setBankPublicId] = useState("");
  const [reviewBanks, setReviewBanks] = useState<CrmReviewBank[]>([]);
  const [bankError, setBankError] = useState(false);
  const [bankReload, setBankReload] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [retryCursor, setRetryCursor] = useState<string | undefined>();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async (cursor?: string) => {
    const id = ++requestId.current;
    setLoading(true);
    setLoadError(null);
    if (!cursor) { setItems([]); setNextCursor(null); }
    try {
      const qs = new URLSearchParams({ filter });
      if (bankPublicId) qs.set("bankPublicId", bankPublicId);
      if (cursor) qs.set("cursor", cursor);
      const res = await apiRequest<CrmBankReviewPage>(`/crm/reviews?${qs}`);
      if (id !== requestId.current) return;
      setItems(prev => cursor ? [...prev, ...res.items] : res.items);
      setNextCursor(res.nextCursor);
    } catch {
      if (id !== requestId.current) return;
      setRetryCursor(cursor);
      setLoadError("Не удалось загрузить отзывы. Попробуйте ещё раз.");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [filter, bankPublicId]);

  useEffect(() => {
    let active = true;
    void apiRequest<CrmReviewBank[]>("/crm/reviews/banks").then(result => {
      if (active) { setReviewBanks(result); setBankError(false); }
    }).catch(() => { if (active) setBankError(true); });
    return () => { active = false; };
  }, [bankReload]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => { window.clearTimeout(timer); requestId.current += 1; };
  }, [load]);

  async function openReview(review: CrmBankReviewListItem) {
    if (expanded.has(review.publicId)) {
      setExpanded(prev => { const next = new Set(prev); next.delete(review.publicId); return next; });
      return;
    }
    setExpanded(prev => new Set(prev).add(review.publicId));
    if (!review.isNew) return;
    setBusy(review.publicId);
    setActionError(null);
    try {
      await apiRequest(`/crm/reviews/${review.publicId}/read`, { method: "POST" }, csrfToken);
      setItems(prev => prev.map(item => item.publicId === review.publicId ? { ...item, isNew: false } : item));
      onReviewsChanged();
    } catch {
      setActionError("Не удалось отметить отзыв прочитанным. Закройте и откройте его ещё раз.");
    } finally { setBusy(null); }
  }

  async function deleteReview(review: CrmBankReviewListItem) {
    if (!window.confirm("Удалить отзыв «" + review.title + "»? Он исчезнет с сайта и больше не будет влиять на рейтинг банка.")) return;
    setBusy(review.publicId);
    setActionError(null);
    try {
      await apiRequest(`/crm/reviews/${review.publicId}`, { method: "DELETE" }, csrfToken);
      setItems(prev => prev.filter(item => item.publicId !== review.publicId));
      onReviewsChanged();
    } catch {
      setActionError("Не удалось удалить отзыв. Попробуйте ещё раз.");
    } finally { setBusy(null); }
  }

  async function saveReview(review: CrmBankReviewListItem, input: UpdateCrmReviewRequest) {
    setBusy(review.publicId);
    try {
      const saved = await apiRequest<UpdatedCrmReview>(`/crm/reviews/${review.publicId}`, {
        method: "PATCH", body: JSON.stringify(input)
      }, csrfToken);
      setItems(prev => prev.map(item => item.publicId === review.publicId ? { ...item, ...saved } : item));
      setExpanded(prev => new Set(prev).add(review.publicId));
      setEditing(null); setNotice("Изменения отзыва сохранены.");
    } finally { setBusy(null); }
  }

  return (
    <section className={styles.workspace} aria-label="Управление отзывами">
      <div className={styles.toolbar}>
        <div><h2>Отзывы клиентов</h2><p>Публикуются на сайте сразу. Новые отмечаются прочитанными при открытии.</p></div>
        <div className={styles.controls}>
          <CrmSelect
            aria-label="Банк"
            variant="default"
            value={bankPublicId}
            disabled={busy !== null || editing !== null}
            onChange={(e) => setBankPublicId(e.target.value)}
            style={{ minWidth: "180px" }}
          >
            <option value="">Все банки</option>
            {reviewBanks.map((bank) => (
              <option key={bank.publicId} value={bank.publicId}>
                {bank.name}
              </option>
            ))}
          </CrmSelect>
          <CrmSelect
            aria-label="Фильтр отзывов"
            variant="default"
            value={filter}
            disabled={busy !== null || editing !== null}
            onChange={(e) => setFilter(e.target.value)}
            style={{ minWidth: "160px" }}
          >
            <option value="all">Все отзывы</option>
            <option value="new">Непрочитанные</option>
          </CrmSelect>
          <button type="button" disabled={loading || busy !== null || editing !== null} onClick={() => { void load(); onReviewsChanged(); setBankReload(value => value + 1); }}>Обновить</button>
        </div>
      </div>
      {bankError ? <div className="page-message page-message--error" role="alert">Не удалось загрузить список банков. <button type="button" onClick={() => setBankReload(value => value + 1)}>Повторить загрузку банков</button></div> : null}
      {notice ? <p role="status">{notice}</p> : null}
      {loadError ? <div className="page-message page-message--error" role="alert">
        <span>{loadError}</span><button type="button" disabled={loading} onClick={() => void load(retryCursor)}>Повторить загрузку</button>
      </div> : null}
      {actionError ? <p className="page-message page-message--error" role="alert">{actionError}</p> : null}
      {loading && items.length === 0 ? <p role="status">Загрузка отзывов…</p> : null}
      <div className={styles.list}>
        {items.map(review => {
          const isOpen = expanded.has(review.publicId);
          return <article key={review.publicId} className={styles.card} aria-label={review.title}>
            <header className={styles.cardHeader}>
              <div><div className={styles.tags}>
                {review.isNew ? <span className={styles.newBadge}>Новый</span> : null}
                <span>{review.status === "published" ? "Опубликован" : "Не опубликован"}</span>
              </div><h3>{review.title}</h3><p>{review.bankName} · Оценка {review.rating}/5</p></div>
              <time dateTime={review.createdAt}>{dateFormat.format(new Date(review.createdAt))}</time>
            </header>
            {editing === review.publicId ? <ReviewEditor review={review} onSave={input => saveReview(review, input)} onCancel={() => setEditing(null)} /> : <p className={styles.body}>{isOpen || review.body.length <= 280 ? review.body : review.body.slice(0, 280) + "…"}</p>}
            {isOpen && editing !== review.publicId ? <div id={"review-" + review.publicId} className={styles.details}>
              <div><h4>Плюсы</h4><p>{review.pros || "Не указаны"}</p></div>
              <div><h4>Минусы</h4><p>{review.cons || "Не указаны"}</p></div>
              <dl className={styles.ratings}>{ratingLabels.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{review[key]}/5</dd></div>)}</dl>
            </div> : null}
            <footer className={styles.cardFooter}>
              <div><strong>{review.customer.displayName}</strong><p>{review.customer.email}</p><small>Полезно: {review.likes} · Не полезно: {review.dislikes}</small></div>
              <div className={styles.controls}>
                <button type="button" aria-expanded={isOpen} aria-controls={"review-" + review.publicId} disabled={busy !== null || loading || editing !== null} onClick={() => void openReview(review)}>{isOpen ? "Свернуть" : "Полный отзыв"}</button>
                {canManage ? <>
                  <button type="button" disabled={busy !== null || loading || editing !== null} onClick={() => { setEditing(review.publicId); setNotice(null); setActionError(null); }}>Редактировать</button>
                  <button className={styles.deleteButton} type="button" disabled={busy !== null || loading || editing !== null} onClick={() => void deleteReview(review)}>Удалить отзыв</button>
                </> : null}
              </div>
            </footer>
          </article>;
        })}
      </div>
      {!loading && !loadError && items.length === 0 ? <p className={styles.empty}>{filter === "new" ? "Непрочитанных отзывов нет" : "Отзывов пока нет"}</p> : null}
      {nextCursor && !loadError ? <button className={styles.more} type="button" disabled={loading || busy !== null || editing !== null} onClick={() => void load(nextCursor)}>{loading ? "Загрузка…" : "Показать ещё"}</button> : null}
    </section>
  );
}
