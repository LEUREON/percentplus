"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CrmAuthenticatedUser } from "@bank-scanner/contracts/auth";
import type {
  ConsultationAssigneeOption,
  ConsultationKind,
  ConsultationStatus,
  ConsultationTopic,
  CrmConsultationDetail,
  CrmConsultationListItem,
  CrmConsultationPage,
  RevealedConsultationContact
} from "@bank-scanner/contracts/consultations";

import { apiRequest } from "../lib/api";
import {
  ConsultationWorkflow,
  simpleConsultationStatus,
  simpleStatusLabels,
  type SimpleConsultationStatus
} from "./consultation-workflow";

type StatusFilter = "all" | SimpleConsultationStatus;
type KindFilter = "all" | ConsultationKind;

const topicLabels: Record<ConsultationTopic, string> = {
  claim_assistance: "Претензия или обращение",
  contract_review: "Проверка договора",
  deposit_selection: "Подбор вклада",
  investment_products: "Инвестиционные продукты",
  fees_and_charges: "Комиссии и списания",
  financial_plan: "Финансовый план",
  portfolio_review: "Разбор портфеля",
  savings_strategy: "Стратегия накоплений"
};

const kindLabels: Record<ConsultationKind, string> = {
  financial: "Финансовая консультация",
  financial_selection: "Финансовый подбор",
  legal: "Юридическая консультация"
};

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    month: "short",
    year: "numeric"
  }).format(new Date(value));
}

function formatMoney(value: string | null, currencyCode = "RUB"): string {
  if (value === null) return "Не указана";
  return new Intl.NumberFormat("ru-RU", {
    currency: currencyCode,
    maximumFractionDigits: 0,
    style: "currency"
  }).format(Number(value));
}

function contactTitle(item: CrmConsultationListItem): string {
  return item.contact.name ?? "Контакт обезличен";
}

function updateListItem(
  items: CrmConsultationListItem[],
  updated: CrmConsultationDetail
): CrmConsultationListItem[] {
  return items.map((item) => (item.publicId === updated.publicId ? updated : item));
}

function StatusBadge({ status }: { status: ConsultationStatus }) {
  const simpleStatus = simpleConsultationStatus(status);
  return (
    <span className={`request-status request-status--${simpleStatus}`}>
      {simpleStatusLabels[simpleStatus]}
    </span>
  );
}

function RequestRow({
  item,
  onOpen
}: {
  item: CrmConsultationListItem;
  onOpen: (publicId: string) => Promise<void>;
}) {
  return (
    <article className="request-row">
      <div className="request-cell request-cell--id" data-label="Номер">
        <strong>№ {item.requestNumber}</strong>
      </div>
      <div className="request-cell request-cell--contact" data-label="Клиент">
        <strong>{contactTitle(item)}</strong>
        <small>{item.contact.phone ?? item.contact.email ?? "Данные обезличены"}</small>

        {item.flags && item.flags.length > 0 && (
          <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', marginTop: '4px' }}>
            {item.flags.map(f => {
               const parts = f.split('|');
               const icon = parts[0];
               const text = parts.slice(1).join('|');
               return (
                 <span key={f} style={{ fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'var(--primary-100, #e8f5ec)', color: 'var(--primary-600, #00a843)', padding: '2px 6px', borderRadius: '4px', border: '1px solid var(--primary-600, #00a843)' }}>
                   <span>{icon}</span>
                   <span>{text}</span>
                 </span>
               );
            })}
          </div>
        )}

      </div>
      <div className="request-cell request-cell--topics" data-label="Тема">
        <strong className={`request-kind request-kind--${item.kind}`}>
          {kindLabels[item.kind]}
        </strong>
        {item.topics.map((topic) => (
          <span key={topic}>{topicLabels[topic]}</span>
        ))}
      </div>
      <div className="request-cell" data-label="Параметры">
        <strong>{formatMoney(item.desiredAmount)}</strong>
        <small>
          {item.desiredTermDays === null ? "Срок не указан" : `${item.desiredTermDays} дн.`}
        </small>
      </div>
      <div className="request-cell" data-label="Статус">
        <StatusBadge status={item.status} />
      </div>
      <div className="request-cell" data-label="Консультант">
        {item.assignedTo?.displayName ?? "Не назначен"}
      </div>
      <time className="request-cell" data-label="Создана" dateTime={item.createdAt}>
        {formatDate(item.createdAt)}
      </time>
      <div className="request-cell request-cell--action" data-label="Действие">
        <button
          className="secondary-button request-open"
          onClick={() => void onOpen(item.publicId)}
          type="button"
        >
          Открыть
        </button>
      </div>
    </article>
  );
}




function RequestDrawer({
  assignees,
  csrfToken,
  currentUser,
  detail,
  onClose,
  onDeleted,
  onUpdated
}: {
  assignees: ConsultationAssigneeOption[];
  csrfToken: string;
  currentUser: CrmAuthenticatedUser;
  detail: CrmConsultationDetail;
  onClose: () => void;
  onDeleted: () => void;
  onUpdated: (detail: CrmConsultationDetail) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const displayedContact = detail.contact;

  


  return (
    <aside aria-label="Карточка заявки" className="employee-drawer consultation-drawer">
      <div className="consultation-drawer__layout">
        <div className="drawer-header">
          <div>
            <h2>№ {detail.requestNumber} — {kindLabels[detail.kind]}</h2>
            <p>Создана {formatDate(detail.createdAt)}</p>
          </div>
          <button aria-label="Закрыть" className="icon-button" onClick={onClose} type="button">
            ×
          </button>
        </div>

        <div className="drawer-body consultation-detail">
          
          <div className="consultation-detail__lead">
            <StatusBadge status={detail.status} />
            {detail.anonymizedAt === null ? null : <span>Данные обезличены</span>}
          </div>
          


          <section className="questionnaire-section">
            <div className="detail-section-heading">
              <h3>Анкета клиента</h3>

            </div>
            <dl className="detail-list">
              <div>
                <dt>Имя</dt>
                <dd>{displayedContact.name ?? "Не указано"}</dd>
              </div>
              <div>
                <dt>Телефон</dt>
                <dd>{displayedContact.phone ?? "Не указан"}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{displayedContact.email ?? "Не указан"}</dd>
              </div>
              <div>
                <dt>Предпочтительный канал</dt>
                <dd>{detail.preferredContactMethod === "phone" ? "Телефон" : "Email"}</dd>
              </div>
              <div>
                <dt>Удобное время для связи</dt>
                <dd>{detail.preferredContactTime ?? "Не указано"}</dd>
              </div>
              <div>
                <dt>Направление</dt>
                <dd>{kindLabels[detail.kind]}</dd>
              </div>
              <div className="detail-list__wide">
                <dt>С чем помочь</dt>
                <dd className="detail-topics">
                  {detail.topics.map((topic) => (
                    <span key={topic}>{topicLabels[topic]}</span>
                  ))}
                </dd>
              </div>
              <div>
                <dt>Сумма</dt>
                <dd>{formatMoney(detail.desiredAmount, detail.currencyCode ?? "RUB")}</dd>
              </div>
              <div>
                <dt>Срок</dt>
                <dd>
                  {detail.desiredTermDays === null ? "Не указан" : `${detail.desiredTermDays} дн.`}
                </dd>
              </div>
              <div>
                <dt>Регион</dt>
                <dd>{detail.regionCode ?? "Не указан"}</dd>
              </div>
              <div>
                <dt>Продукт из каталога</dt>
                <dd>{detail.offerPublicId ?? "Не выбран"}</dd>
              </div>
              <div className="detail-list__wide">
                <dt>Ответ клиента</dt>
                <dd className="questionnaire-answer">
                  {detail.visitorComment ?? "Дополнительный комментарий не указан"}
                </dd>
              </div>
            </dl>
          </section>

          <CustomFlagsEditor detail={detail} csrfToken={csrfToken} onUpdated={onUpdated} />

          <ConsultationWorkflow
            assignees={assignees}
            csrfToken={csrfToken}
            currentUser={currentUser}
            detail={detail}
            onDeleted={onDeleted}
            onUpdated={onUpdated}
          />

          {error === null ? null : (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}


function CustomFlagsEditor({
  detail,
  csrfToken,
  onUpdated
}: {
  detail: CrmConsultationDetail;
  csrfToken: string;
  onUpdated: (detail: CrmConsultationDetail) => void;
}) {
  const FLAG_ICONS = ["📞", "📎", "❓", "🔥", "⚠️", "⏳", "✅", "❌", "💬", "📅", "📝", "💸", "💳", "🏦", "👍", "👎", "⭐", "🎉"];
  const [selectedIcon, setSelectedIcon] = useState(FLAG_ICONS[0]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);

  async function addFlag(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    const newFlag = `${selectedIcon}|${text.trim()}`;
    const newFlags = [...(detail.flags || []), newFlag];
    
    setLoading(true);
    try {
      const updated = await apiRequest<CrmConsultationDetail>(
        `/crm/consultation-requests/${detail.publicId}/flags`,
        {
          body: JSON.stringify({ flags: newFlags, revision: detail.revision }),
          headers: { "x-csrf-token": csrfToken },
          method: "PATCH"
        }
      );
      onUpdated(updated);
      setText("");
    } catch (reason) {
      alert(reason instanceof Error ? reason.message : "Не удалось добавить пометку.");
    } finally {
      setLoading(false);
    }
  }

  async function removeFlag(flagToRemove: string) {
    const newFlags = (detail.flags || []).filter(f => f !== flagToRemove);
    setLoading(true);
    try {
      const updated = await apiRequest<CrmConsultationDetail>(
        `/crm/consultation-requests/${detail.publicId}/flags`,
        {
          body: JSON.stringify({ flags: newFlags, revision: detail.revision }),
          headers: { "x-csrf-token": csrfToken },
          method: "PATCH"
        }
      );
      onUpdated(updated);
    } catch (reason) {
      alert(reason instanceof Error ? reason.message : "Не удалось удалить пометку.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="flags-editor-section" style={{ marginTop: "32px" }}>
      <div className="detail-section-heading"><h3>Пометки</h3></div>
      
      {(detail.flags || []).length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginBottom: "20px" }}>
          {detail.flags.map(flag => {
            const parts = flag.split("|");
            const icon = parts[0];
            const content = parts.slice(1).join("|");
            return (
              <div key={flag} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "16px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <span style={{ fontSize: "18px" }}>{icon}</span>
                  <span style={{ fontSize: "14px", fontWeight: "500", color: "var(--foreground-color)" }}>{content}</span>
                </div>
                <button onClick={() => removeFlag(flag)} disabled={loading} style={{ background: "none", border: "none", color: "var(--color-danger, #ef4444)", cursor: "pointer", fontSize: "18px", fontWeight: "700" }}>×</button>
              </div>
            );
          })}
        </div>
      )}

      <form onSubmit={addFlag} style={{ display: "flex", gap: "8px", alignItems: "stretch" }}>
        <select 
          value={selectedIcon} 
          onChange={e => setSelectedIcon(e.target.value)}
          style={{ width: "52px", height: "40px", padding: "0", textAlign: "center", borderRadius: "6px", border: "1px solid var(--border-color, #d1d5db)", fontSize: "18px", background: "#fff", cursor: "pointer" }}
          disabled={loading}
        >
          {FLAG_ICONS.map(i => <option key={i} value={i}>{i}</option>)}
        </select>
        <input 
          type="text" 
          value={text} 
          onChange={e => setText(e.target.value)} 
          placeholder="Текст пометки..."
          style={{ flex: 1, padding: "0 12px", borderRadius: "6px", border: "1px solid var(--border-color, #d1d5db)", fontSize: "14px" }}
          disabled={loading}
        />
        <button type="submit" disabled={loading || !text.trim()} className="secondary-button" style={{ padding: "0 16px", borderRadius: "6px" }}>
          Добавить
        </button>
      </form>
    </section>
  );
}


export function ConsultationsWorkspace({
  csrfToken,
  currentUser
}: {
  csrfToken: string;
  currentUser: CrmAuthenticatedUser;
}) {
  const [status, setStatus] = useState<StatusFilter>("all");
  const [archivedMode, setArchivedMode] = useState(false);
  const [kind, setKind] = useState<KindFilter>("all");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<CrmConsultationListItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [assignees, setAssignees] = useState<ConsultationAssigneeOption[]>([]);
  const [detail, setDetail] = useState<CrmConsultationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const requestPath = useCallback((nextKind: KindFilter, isArchived: boolean, cursor?: string) => {
    const query = new URLSearchParams({ limit: "50" });
    if (nextKind !== "all") query.set("kind", nextKind);
    if (cursor !== undefined) query.set("cursor", cursor);
    query.set("archived", isArchived ? "true" : "false");
    return `/crm/consultation-requests?${query.toString()}`;
  }, []);

  useEffect(() => {
    let cancelled = false;
    
  const canManage = currentUser.permissions.includes("consultations.manage");
    void Promise.all([
      apiRequest<CrmConsultationPage>(requestPath("all", archivedMode)),
      canManage
        ? apiRequest<ConsultationAssigneeOption[]>("/crm/consultation-requests/assignees")
        : Promise.resolve([])
    ])
      .then(([page, options]) => {
        if (cancelled) return;
        setItems(page.items);
        setNextCursor(page.nextCursor);
        setAssignees(options);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : "Не удалось загрузить заявки.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentUser.permissions, requestPath, archivedMode]);

  function loadStatus(nextStatus: StatusFilter) {
    setStatus(nextStatus);
  }

  async function loadKind(nextKind: KindFilter) {
    setKind(nextKind);
    setLoading(true);
    setError(null);
    try {
      const page = await apiRequest<CrmConsultationPage>(requestPath(nextKind, archivedMode));
      setItems(page.items);
      setNextCursor(page.nextCursor);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось отфильтровать заявки.");
    } finally {
      setLoading(false);
    }
  }

  async function loadMore() {
    if (nextCursor === null) return;
    setLoading(true);
    try {
      const page = await apiRequest<CrmConsultationPage>(requestPath(kind, archivedMode, nextCursor));
      setItems((current) => [...current, ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Не удалось загрузить следующую страницу."
      );
    } finally {
      setLoading(false);
    }
  }

  async function openRequest(publicId: string) {
    try {
      const selected = await apiRequest<CrmConsultationDetail>(
        `/crm/consultation-requests/${publicId}`
      );
      setDetail(selected);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось открыть заявку.");
    }
  }

  function handleDeleted(publicId: string) {
    setItems((current) => current.filter((item) => item.publicId !== publicId));
    setDetail(null);
  }

  const visibleItems = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("ru-RU");
    return items.filter((item) => {
      if (status !== "all" && simpleConsultationStatus(item.status) !== status) return false;
      if (query.length === 0) return true;
      const searchable = [
        item.publicId,
        item.requestNumber,
        item.contact.name,
        item.contact.phone,
        item.contact.email,
        kindLabels[item.kind],
        ...item.topics.map((topic) => topicLabels[topic])
      ]
        .filter((value): value is string => value !== null)
        .join(" ")
        .toLocaleLowerCase("ru-RU");
      return searchable.includes(query);
    });
  }, [items, search, status]);

  const visibleSummary = useMemo(() => {
    const unassigned = visibleItems.filter((item) => item.assignedTo === null).length;
    return { unassigned };
  }, [visibleItems]);

  return (
    <>
      <div className="crm-content" style={{ padding: "32px 40px", background: "#f9fafb", minHeight: "100vh", display: "flex", flexDirection: "column" }}>
        
        <div style={{ background: '#fff', borderRadius: '24px', padding: '24px 32px', boxShadow: '0 4px 20px rgba(0,0,0,0.03)', display: 'flex', flexDirection: 'column', gap: '24px', marginBottom: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h1 style={{ fontSize: '28px', fontWeight: 700, color: '#111', margin: '0 0 8px 0', letterSpacing: '-0.02em' }}>Заявки</h1>
              <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '14px', color: '#16a34a', fontWeight: 500 }}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#16a34a' }} />
                  {visibleItems.length} всего
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '14px', color: '#f59e0b', fontWeight: 500 }}>
                  <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#f59e0b' }} />
                  {visibleSummary.unassigned} без консультанта
                </span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: '8px', background: '#f3f4f6', padding: '4px', borderRadius: '12px' }}>
              <button
                onClick={() => { setArchivedMode(false); setKind("all"); setStatus("all"); setSearch(""); }}
                style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: !archivedMode ? '#fff' : 'transparent', color: !archivedMode ? '#111' : '#6b7280', fontWeight: !archivedMode ? 600 : 500, boxShadow: !archivedMode ? '0 1px 3px rgba(0,0,0,0.1)' : 'none', cursor: 'pointer', transition: 'all 0.2s' }}
              >
                Активные
              </button>
              <button
                onClick={() => { setArchivedMode(true); setKind("all"); setStatus("all"); setSearch(""); }}
                style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: archivedMode ? '#fff' : 'transparent', color: archivedMode ? '#111' : '#6b7280', fontWeight: archivedMode ? 600 : 500, boxShadow: archivedMode ? '0 1px 3px rgba(0,0,0,0.1)' : 'none', cursor: 'pointer', transition: 'all 0.2s' }}
              >
                Архив
              </button>
            </div>

            <label style={{ flexGrow: 1, position: 'relative', minWidth: '300px' }}>
              <span aria-hidden="true" style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: '#9ca3af', fontSize: '20px' }}>⌕</span>
              <input
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Имя, телефон или номер заявки"
                type="search"
                value={search}
                style={{ width: '100%', padding: '14px 16px 14px 46px', borderRadius: '12px', border: '1px solid #e5e7eb', fontSize: '15px', outline: 'none', background: '#f9fafb', transition: 'all 0.2s' }}
                onFocus={(e) => { e.currentTarget.style.background = '#fff'; e.currentTarget.style.borderColor = '#16a34a'; e.currentTarget.style.boxShadow = '0 0 0 4px rgba(22, 163, 74, 0.1)'; }}
                onBlur={(e) => { e.currentTarget.style.background = '#f9fafb'; e.currentTarget.style.borderColor = '#e5e7eb'; e.currentTarget.style.boxShadow = 'none'; }}
              />
            </label>

            <select
              onChange={(event) => void loadKind(event.target.value as KindFilter)}
              value={kind}
              style={{ padding: '14px 16px', borderRadius: '12px', border: '1px solid #e5e7eb', fontSize: '15px', outline: 'none', background: '#f9fafb', cursor: 'pointer' }}
            >
              <option value="all">Все направления</option>
              <option value="financial_selection">Финансовый подбор</option>
              <option value="financial">Финансовые консультации</option>
              <option value="legal">Юридические консультации</option>
            </select>

            <select
              onChange={(event) => loadStatus(event.target.value as StatusFilter)}
              value={status}
              style={{ padding: '14px 16px', borderRadius: '12px', border: '1px solid #e5e7eb', fontSize: '15px', outline: 'none', background: '#f9fafb', cursor: 'pointer' }}
            >
              <option value="all">Все заявки</option>
              <option value="new">Новый</option>
              <option value="in_progress">В работе</option>
              <option value="in_revision">На доработке</option>
              <option value="completed">Выполнен</option>
              <option value="declined">Отказ</option>
            </select>
          </div>
        </div>

        {error === null ? null : (
          <div className="page-message page-message--error" role="alert">
            {error}
            <button aria-label="Закрыть" onClick={() => setError(null)} type="button">
              ×
            </button>
          </div>
        )}

        <section aria-busy={loading} className="request-table">
          <div aria-hidden="true" className="request-table__head">
            <span>Номер</span>
            <span>Клиент</span>
            <span>Тема</span>
            <span>Параметры</span>
            <span>Статус</span>
            <span>Консультант</span>
            <span>Создана</span>
            <span />
          </div>
          {loading && items.length === 0 ? (
            <div className="table-empty">Загружаем очередь…</div>
          ) : visibleItems.length === 0 ? (
            <div className="table-empty">Заявки по выбранным параметрам не найдены.</div>
          ) : (
            visibleItems.map((item) => (
              <RequestRow item={item} key={item.publicId} onOpen={openRequest} />
            ))
          )}
        </section>

        {nextCursor === null ? null : (
          <button
            className="secondary-button load-more"
            disabled={loading}
            onClick={() => void loadMore()}
          >
            Показать ещё
          </button>
        )}
      </div>

      {detail === null ? null : (
        <>
          <button
            aria-label="Закрыть карточку заявки"
            className="drawer-scrim"
            onClick={() => setDetail(null)}
            type="button"
          />
          <RequestDrawer
            assignees={assignees}
            csrfToken={csrfToken}
            currentUser={currentUser}
            detail={detail}
            key={`${detail.publicId}:${detail.revision}`}
            onClose={() => setDetail(null)}
            onDeleted={() => handleDeleted(detail.publicId)}
            onUpdated={(updated) => {
              setDetail(updated);
              setItems((current) => updateListItem(current, updated));
            }}
          />
        </>
      )}
    </>
  );
}
