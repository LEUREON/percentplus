"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import type { CrmAuthenticatedUser } from "@bank-scanner/contracts/auth";
import type {
  ConsultationAssigneeOption,
  ConsultationStatus,
  CrmConsultationDetail
} from "@bank-scanner/contracts/consultations";

import { apiRequest } from "../lib/api";
import { CrmSelect } from "./crm-select";

export type SimpleConsultationStatus =
  | "completed"
  | "declined"
  | "in_progress"
  | "in_revision"
  | "new";

export const simpleStatusLabels: Record<SimpleConsultationStatus, string> = {
  completed: "Выполнен",
  declined: "Отказ",
  in_progress: "В работе",
  in_revision: "На доработке",
  new: "Новый"
};

const closedStatuses = new Set<ConsultationStatus>(["completed", "declined", "spam"]);

export function simpleConsultationStatus(status: ConsultationStatus): SimpleConsultationStatus {
  if (status === "new") return "new";
  if (status === "completed") return "completed";
  if (status === "declined" || status === "spam") return "declined";
  if (status === "contacted") return "in_revision";
  return "in_progress";
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    month: "short",
    year: "numeric"
  }).format(new Date(value));
}

export function ConsultationWorkflow({
  assignees,
  csrfToken,
  currentUser,
  detail,
  onDeleted,
  onUpdated
}: {
  assignees: ConsultationAssigneeOption[];
  csrfToken: string;
  currentUser: CrmAuthenticatedUser;
  detail: CrmConsultationDetail;
  onDeleted: () => void;
  onUpdated: (detail: CrmConsultationDetail) => void;
}) {
  const [assigneePublicId, setAssigneePublicId] = useState(detail.assignedTo?.publicId ?? "");
  const [selectedStatus, setSelectedStatus] = useState<SimpleConsultationStatus>(() =>
    simpleConsultationStatus(detail.status)
  );
  const [comment, setComment] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const isAdministrator = currentUser.roles.includes("administrator");
  const canManage =
    currentUser.permissions.includes("consultations.manage") &&
    (isAdministrator || detail.assignedTo?.publicId === currentUser.publicId);
  const canAssign =
    currentUser.permissions.includes("consultations.manage") &&
    (isAdministrator || detail.assignedTo === null);
  const canEdit = canManage && detail.anonymizedAt === null;
  const comments = [...detail.comments].reverse();
  const hasProcessingChanges =
    selectedStatus !== simpleConsultationStatus(detail.status) ||
    assigneePublicId !== (detail.assignedTo?.publicId ?? "");

  // Map our simple UI status to the API status values
  function apiStatusFor(
    simple: SimpleConsultationStatus
  ): "assigned" | "completed" | "contacted" | "declined" | "new" {
    switch (simple) {
      case "completed":
        return "completed";
      case "declined":
        return "declined";
      case "in_revision":
        return "contacted";
      case "in_progress":
        return "assigned";
      default:
        return "new";
    }
  }

  async function updateStatus(
    request: CrmConsultationDetail,
    status: "assigned" | "completed" | "contacted" | "declined" | "new"
  ): Promise<CrmConsultationDetail> {
    const terminal = status === "completed" || status === "declined";
    return apiRequest<CrmConsultationDetail>(
      `/crm/consultation-requests/${request.publicId}/${terminal ? "close" : "status"}`,
      {
        body: JSON.stringify({ revision: request.revision, status }),
        method: terminal ? "POST" : "PATCH"
      },
      csrfToken
    );
  }

  async function saveProcessing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || !hasProcessingChanges) return;
    if (selectedStatus === "in_progress" && assigneePublicId.length === 0) {
      setError("Для статуса «В работе» выберите консультанта.");
      return;
    }

    setPending(true);
    setError(null);
    setFeedback(null);
    try {
      let updated = detail;
      const assigneeChanged = assigneePublicId !== (detail.assignedTo?.publicId ?? "");

      if (assigneeChanged && closedStatuses.has(updated.status)) {
        updated = await updateStatus(updated, "new");
      }

      if (assigneeChanged) {
        if (!canAssign || assigneePublicId.length === 0) {
          throw new Error("Выберите консультанта.");
        }
        updated = await apiRequest<CrmConsultationDetail>(
          `/crm/consultation-requests/${updated.publicId}/assign`,
          {
            body: JSON.stringify({ assigneePublicId, revision: updated.revision }),
            method: "POST"
          },
          csrfToken
        );
      }

      const targetApiStatus = apiStatusFor(selectedStatus);
      const currentSimple = simpleConsultationStatus(updated.status);
      if (currentSimple !== selectedStatus) {
        if (targetApiStatus === "assigned" && updated.assignedTo === null) {
          throw new Error("Для статуса «В работе» выберите консультанта.");
        }
        updated = await updateStatus(updated, targetApiStatus);
      } else if (selectedStatus === "new" && updated.status !== "new") {
        updated = await updateStatus(updated, "new");
      } else if (selectedStatus === "in_progress" && updated.status === "new") {
        updated = await updateStatus(updated, "assigned");
      }

      setFeedback("Изменения сохранены.");
      onUpdated(updated);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось сохранить обработку заявки.");
    } finally {
      setPending(false);
    }
  }

  async function addComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = comment.trim();
    if (!canEdit || body.length === 0) return;
    setPending(true);
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(
        `/crm/consultation-requests/${detail.publicId}/comments`,
        { body: JSON.stringify({ body }), method: "POST" },
        csrfToken
      );
      const updated = await apiRequest<CrmConsultationDetail>(
        `/crm/consultation-requests/${detail.publicId}`
      );
      setComment("");
      setFeedback("Комментарий добавлен.");
      onUpdated(updated);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось добавить комментарий.");
    } finally {
      setPending(false);
    }
  }

  async function archiveRequest() {
    if (!isAdministrator) return;
    if (!window.confirm("Перенести заявку в архив?")) return;
    setPending(true);
    setError(null);
    try {
      await apiRequest(
        `/crm/consultation-requests/${detail.publicId}/archive`,
        { body: JSON.stringify({ revision: detail.revision }), method: "POST" },
        csrfToken
      );
      onDeleted(); // Just close it or remove from active list
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось переместить в архив.");
    } finally {
      setPending(false);
    }
  }

  async function deleteRequest() {
    if (!isAdministrator) return;
    if (
      !window.confirm(
        "Удалить заявку безвозвратно? Это действие нельзя отменить."
      )
    )
      return;
    setPending(true);
    setError(null);
    try {
      await apiRequest(
        `/crm/consultation-requests/${detail.publicId}`,
        { body: JSON.stringify({ revision: detail.revision }), method: "DELETE" },
        csrfToken
      );
      onDeleted();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось удалить заявку.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <section className="workflow-section workflow-section--simple">
        <h3>Обработка</h3>
        <form className="simple-processing-form" onSubmit={saveProcessing}>
          <label>
            Статус
            <CrmSelect
              block
              disabled={!canEdit || pending}
              onChange={(event) =>
                setSelectedStatus(event.target.value as SimpleConsultationStatus)
              }
              value={selectedStatus}
            >
              <option value="new">Новый</option>
              <option value="in_progress">В работе</option>
              <option value="in_revision">На доработке</option>
              <option value="completed">Выполнен</option>
              <option value="declined">Отказ</option>
            </CrmSelect>
          </label>
          <label>
            Кто консультирует
            <CrmSelect
              block
              disabled={!canAssign || pending}
              onChange={(event) => setAssigneePublicId(event.target.value)}
              value={assigneePublicId}
            >
              <option value="">Не назначен</option>
              {assignees.map((assignee) => (
                <option key={assignee.publicId} value={assignee.publicId}>
                  {assignee.displayName}
                </option>
              ))}
            </CrmSelect>
          </label>
          <button
            className="primary-button"
            disabled={!canEdit || !hasProcessingChanges || pending}
            type="submit"
          >
            {pending ? "Сохраняем…" : "Сохранить"}
          </button>
        </form>
        {!canAssign && detail.assignedTo !== null ? (
          <small className="processing-note">Консультирует: {detail.assignedTo.displayName}</small>
        ) : null}

      </section>

      <section className="comments-section">
        <h3>Комментарии</h3>
        {canEdit ? (
          <form className="comment-form" onSubmit={addComment}>
            <label>
              Новый комментарий
              <textarea
                maxLength={4_000}
                onChange={(event) => setComment(event.target.value)}
                placeholder="Итог разговора или следующий шаг"
                required
                rows={3}
                value={comment}
              />
            </label>
            <button className="secondary-button" disabled={pending} type="submit">
              Добавить комментарий
            </button>
          </form>
        ) : null}

        <div className="comments-history">
          <h4>История комментариев</h4>
          {comments.length === 0 ? (
            <p className="comments-empty">Комментариев пока нет.</p>
          ) : (
            <div className="comment-list">
              {comments.map((item) => (
                <article key={item.publicId}>
                  <div>
                    <strong>{item.author?.displayName ?? "Удалённый сотрудник"}</strong>
                    <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>
                  </div>
                  <p>{item.body ?? "Комментарий обезличен"}</p>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>


      {isAdministrator ? (
        <section className="workflow-section" style={{ marginTop: '24px', paddingTop: '16px', borderTop: '1px solid #dce4df' }}>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            <button
              className="secondary-button"
              disabled={pending}
              onClick={() => void archiveRequest()}
              type="button"
            >
              В архив
            </button>
            <button
              className="secondary-button"
              style={{ color: '#a32430' }}
              disabled={pending}
              onClick={() => void deleteRequest()}
              type="button"
            >
              Удалить безвозвратно
            </button>
          </div>
        </section>
      ) : null}

      {feedback === null ? null : (
        <div className="inline-feedback" role="status">
          {feedback}
        </div>
      )}
      {error === null ? null : (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
    </>
  );
}

