"use client";

import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import type {
  BankReviewActivity,
  BankReviewSort,
  BankReviewsResponse,
  PublicBankReview,
  PublicBankReviewComment
} from "@bank-scanner/contracts/reviews";
import { PublicApiError, publicApiRequest } from "../../lib/customer-api";
import styles from "./bank-review-list.module.css";

const dateFormat = new Intl.DateTimeFormat("ru-RU", {
  day: "numeric",
  month: "long",
  year: "numeric"
});
const criteria = [
  ["productRating", "Продукты и ставки"],
  ["openingRating", "Оформление"],
  ["serviceRating", "Поддержка"],
  ["digitalRating", "Приложение"],
  ["transparencyRating", "Прозрачность"]
] as const;
type Reaction = "like" | "dislike";
type Target = { reviewId: string; commentId?: string; name: string };
function flattenComments(nodes: PublicBankReviewComment[]): PublicBankReviewComment[] {
  const result: PublicBankReviewComment[] = [];
  const stack = [...nodes].reverse();
  while (stack.length) {
    const comment = stack.pop()!;
    result.push(comment);
    for (const child of [...comment.replies].reverse()) {
      stack.push({
        ...child,
        replyTo: child.replyTo ?? {
          publicId: comment.publicId,
          displayName: comment.author.displayName
        }
      });
    }
  }
  return result.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}
export function ReviewAvatar({ author }: { author: PublicBankReview["author"] }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={styles.avatar}>
      {author.avatarUrl && !failed ? (
        <Image
          src={author.avatarUrl}
          alt={`Аватар ${author.displayName}`}
          width={44}
          height={44}
          unoptimized
          onError={() => setFailed(true)}
        />
      ) : (
        author.displayName.slice(0, 1).toUpperCase()
      )}
    </span>
  );
}

export function BankReviewList({
  initialItems,
  bankSlug,
  sort = "newest",
  page = 1
}: {
  initialItems: PublicBankReview[];
  bankSlug: string;
  sort?: BankReviewSort;
  page?: number;
}) {
  const [items, setItems] = useState(initialItems);
  const [previousItems, setPreviousItems] = useState(initialItems);
  if (previousItems !== initialItems) {
    setPreviousItems(initialItems);
    setItems(initialItems);
  }
  const [activity, setActivity] = useState<BankReviewActivity>({
    reviews: {},
    comments: {},
    ownedCommentIds: []
  });
  const [visibleCounts, setVisibleCounts] = useState<Record<string, number>>({});
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [reply, setReply] = useState<Target | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const base = `/banks/${bankSlug}/reviews`;
  useEffect(() => {
    let active = true;
    void publicApiRequest<BankReviewActivity>(base + "/activity")
      .then((result) => {
        if (active) setActivity(result);
      })
      .catch(() => {
        /* Public reviews remain readable without a session. */
      });
    return () => {
      active = false;
    };
  }, [base]);

  async function refresh() {
    const [data, own] = await Promise.all([
      publicApiRequest<BankReviewsResponse>(
        `${base}?${new URLSearchParams({ sort, page: String(page) })}`
      ),
      publicApiRequest<BankReviewActivity>(base + "/activity")
    ]);
    setItems(data.items);
    setActivity(own);
  }
  function failure(reason: unknown) {
    if (reason instanceof PublicApiError && reason.status === 401) {
      setError("Войдите, чтобы оценить отзыв или написать ответ.");
    } else {
      setError(reason instanceof Error ? reason.message : "Не удалось выполнить действие.");
    }
  }
  async function react(target: Target, type: Reaction) {
    if (busy) return;
    const selected = target.commentId
      ? activity.comments[target.commentId]
      : activity.reviews[target.reviewId];
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const path = target.commentId
        ? `/comments/${target.commentId}/reactions`
        : `/${target.reviewId}/reactions`;
      await publicApiRequest(
        base + path,
        { method: "POST", body: JSON.stringify({ type: selected === type ? "none" : type }) },
        true
      );
      await refresh();
    } catch (reason) {
      failure(reason);
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reply || busy) return;
    const body = String(new FormData(event.currentTarget).get("body") ?? "").trim();
    if (!body) {
      setError("Напишите ответ.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await publicApiRequest(
        base + `/${reply.reviewId}/comments`,
        {
          method: "POST",
          body: JSON.stringify({ body, ...(reply.commentId ? { parentId: reply.commentId } : {}) })
        },
        true
      );
      setVisibleCounts((current) => ({ ...current, [reply.reviewId]: Number.MAX_SAFE_INTEGER }));
      setReply(null);
      setNotice("Ответ опубликован.");
      await refresh();
    } catch (reason) {
      failure(reason);
    } finally {
      setBusy(false);
    }
  }
  async function removeComment(commentId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await publicApiRequest(base + `/comments/${commentId}`, { method: "DELETE" }, true);
      setDeleteTarget(null);
      if (reply?.commentId === commentId) setReply(null);
      await refresh();
      setNotice("Ответ удалён.");
    } catch (reason) {
      failure(reason);
    } finally {
      setBusy(false);
    }
  }
  function actions(target: Target, likes: number, dislikes: number) {
    const selected = target.commentId
      ? activity.comments[target.commentId]
      : activity.reviews[target.reviewId];
    return (
      <div className={styles.actions}>
        <button
          type="button"
          aria-label="Лайк"
          aria-pressed={selected === "like"}
          disabled={busy}
          onClick={() => void react(target, "like")}
        >
          👍 <span>{likes}</span>
        </button>
        <button
          type="button"
          aria-label="Дизлайк"
          aria-pressed={selected === "dislike"}
          disabled={busy}
          onClick={() => void react(target, "dislike")}
        >
          👎 <span>{dislikes}</span>
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setReply(target);
            setError(null);
            setNotice(null);
          }}
        >
          Ответить
        </button>
        {target.commentId && activity.ownedCommentIds?.includes(target.commentId) ? (
          <button
            type="button"
            className={styles.deleteButton}
            disabled={busy}
            onClick={() => setDeleteTarget(target.commentId!)}
          >
            Удалить
          </button>
        ) : null}
      </div>
    );
  }
  function replyForm(target: Target) {
    if (!reply || reply.reviewId !== target.reviewId || reply.commentId !== target.commentId)
      return null;
    return (
      <form className={styles.replyForm} onSubmit={(event) => void submit(event)}>
        <label>
          Ответ для {target.name}
          <textarea
            autoFocus
            aria-label="Текст ответа"
            name="body"
            required
            maxLength={2000}
            rows={3}
            placeholder="Напишите ответ или задайте вопрос…"
            disabled={busy}
          />
        </label>
        <div className={styles.actions}>
          <button type="submit" disabled={busy}>
            {busy ? "Отправляем…" : "Опубликовать ответ"}
          </button>
          <button type="button" disabled={busy} onClick={() => setReply(null)}>
            Отмена
          </button>
        </div>
      </form>
    );
  }
  function discussion(nodes: PublicBankReviewComment[], reviewId: string) {
    const flat = flattenComments(nodes);
    const visible = visibleCounts[reviewId] ?? 0;
    if (!flat.length) return null;
    return (
      <section aria-label="Ответы на отзыв" className={styles.discussion}>
        <button
          type="button"
          className={styles.discussionToggle}
          aria-expanded={visible > 0}
          aria-controls={`answers-${reviewId}`}
          onClick={() => {
            setVisibleCounts((current) => ({ ...current, [reviewId]: visible ? 0 : 5 }));
            if (visible && reply?.reviewId === reviewId && reply.commentId) setReply(null);
          }}
        >
          {visible ? "Скрыть ответы" : `Показать ответы (${flat.length})`}
        </button>
        <div id={`answers-${reviewId}`} hidden={!visible}>
          {flat.slice(0, visible).map((comment) => {
            const target = {
              reviewId,
              commentId: comment.publicId,
              name: comment.author.displayName
            };
            return (
              <div
                key={comment.publicId}
                className={styles.comment}
                id={`comment-${comment.publicId}`}
                data-comment-id={comment.publicId}
                tabIndex={-1}
              >
                <header className={styles.author}>
                  <ReviewAvatar key={comment.author.avatarUrl} author={comment.author} />
                  <div>
                    <strong>{comment.author.displayName}</strong>
                    <time dateTime={comment.createdAt}>
                      {dateFormat.format(new Date(comment.createdAt))}
                    </time>
                  </div>
                </header>
                <p className={styles.body}>
                  {comment.replyTo ? (
                    comment.replyTo.publicId ? (
                      <a className={styles.mention} href={`#comment-${comment.replyTo.publicId}`}>
                        @{comment.replyTo.displayName}
                      </a>
                    ) : (
                      <span className={styles.mention}>{comment.replyTo.displayName}</span>
                    )
                  ) : null}
                  {comment.replyTo ? ", " : null}
                  {comment.body}
                </p>
                {actions(target, comment.likes, comment.dislikes)}
                {deleteTarget === comment.publicId ? (
                  <div role="alert" className={styles.deleteConfirmation}>
                    <p>Удалить этот ответ? Ответы других участников останутся.</p>
                    <div className={styles.actions}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void removeComment(comment.publicId)}
                      >
                        Да, удалить
                      </button>
                      <button type="button" disabled={busy} onClick={() => setDeleteTarget(null)}>
                        Отмена
                      </button>
                    </div>
                  </div>
                ) : null}
                {replyForm(target)}
              </div>
            );
          })}
          {visible < flat.length ? (
            <button
              type="button"
              className={styles.discussionToggle}
              onClick={() =>
                setVisibleCounts((current) => ({ ...current, [reviewId]: visible + 5 }))
              }
            >
              Показать ещё ({flat.length - visible})
            </button>
          ) : null}
        </div>
      </section>
    );
  }
  return (
    <div className="bank-review-list">
      {error ? (
        <div role="alert" className={styles.message}>
          {error}
        </div>
      ) : null}
      {notice ? (
        <p role="status" className={styles.message}>
          {notice}
        </p>
      ) : null}
      {items.map((review) => {
        const target = { reviewId: review.publicId, name: review.author.displayName };
        return (
          <article className="bank-review-card" key={review.publicId} aria-label={review.title}>
            <header className="bank-review-card__header">
              <div className={styles.author}>
                <ReviewAvatar key={review.author.avatarUrl} author={review.author} />
                <div>
                  <strong>{review.author.displayName}</strong>
                  <time dateTime={review.createdAt}>
                    {dateFormat.format(new Date(review.createdAt))}
                  </time>
                </div>
              </div>
              <span className={styles.rating} aria-label={`Оценка ${review.rating} из 5`}>
                ★ {review.rating}/5
              </span>
            </header>
            <h3>{review.title}</h3>
            <dl className="review-criteria">
              {criteria.map(([key, label]) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>{review[key]}/5</dd>
                </div>
              ))}
            </dl>
            {review.pros ? (
              <p className="review-comment review-comment--pros">
                <strong>Плюсы:</strong> {review.pros}
              </p>
            ) : null}
            {review.cons ? (
              <p className="review-comment review-comment--cons">
                <strong>Минусы:</strong> {review.cons}
              </p>
            ) : null}
            <p className={`${styles.body} ${styles.reviewBody}`}>{review.body}</p>
            {actions(target, review.likes, review.dislikes)}
            {replyForm(target)}
            {discussion(review.comments, review.publicId)}
          </article>
        );
      })}
    </div>
  );
}
