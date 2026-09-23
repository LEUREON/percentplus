"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useState,
  useTransition,
  type CSSProperties,
  type FormEvent
} from "react";
import type { CustomerMeResponse } from "@bank-scanner/contracts/customer-auth";
import type { CustomerBankReview } from "@bank-scanner/contracts/reviews";

import { PublicApiError, publicApiRequest } from "../../lib/customer-api";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { ReviewAvatar } from "./bank-review-list";
import styles from "./bank-review-list.module.css";

type AuthState = "loading" | "anonymous" | "authenticated";

const reviewCriteria = [
  {
    key: "productRating",
    label: "Продукты и ставки",
    description: "Насколько вам подходят продукты банка, процентные ставки и тарифы?"
  },
  {
    key: "openingRating",
    label: "Оформление и операции",
    description:
      "Насколько просто оформить продукт и выполнить нужные операции? Всё ли доступно удобным для вас способом?"
  },
  {
    key: "serviceRating",
    label: "Сервис и поддержка",
    description:
      "Насколько удобно обслуживание? Как быстро отвечает поддержка и помогает ли решить вопрос?"
  },
  {
    key: "digitalRating",
    label: "Приложение и онлайн",
    description:
      "Насколько удобны приложение и личный кабинет? Хватает ли функций и стабильно ли они работают?"
  },
  {
    key: "transparencyRating",
    label: "Прозрачность условий",
    description:
      "Понятны ли ставки, комиссии и ограничения? Совпадают ли обещания банка с фактическими условиями?"
  }
] as const;

type ReviewRatingKey = (typeof reviewCriteria)[number]["key"];

function formatRating(value: number) {
  return new Intl.NumberFormat("ru-RU", {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2
  }).format(value);
}

function RatingStars({ rating }: { rating: number }) {
  const fill = `${Math.max(0, Math.min(5, rating)) * 20}%`;
  return (
    <span
      aria-label={`Оценка ${formatRating(rating)} из 5`}
      className="review-stars review-stars--fractional"
      style={{ "--rating-fill": fill } as CSSProperties}
    >
      ★★★★★
    </span>
  );
}

export function BankReviewPanel({ bankName, bankSlug }: { bankName: string; bankSlug: string }) {
  const router = useRouter();
  const [authState, setAuthState] = useState<AuthState>("loading");
  const [mine, setMine] = useState<CustomerBankReview | null>(null);
  const [profile, setProfile] = useState<CustomerMeResponse["user"] | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [categoryRatings, setCategoryRatings] = useState<Record<ReviewRatingKey, number>>({
    digitalRating: 0,
    openingRating: 0,
    productRating: 0,
    serviceRating: 0,
    transparencyRating: 0
  });
  const [error, setError] = useState<string | null>(null);
  const [titleLength, setTitleLength] = useState(0);
  const [isPending, startTransition] = useTransition();
  const overallRating = useMemo(() => {
    const values = Object.values(categoryRatings);
    const hasAnyZero = values.some((v) => v === 0);
    return hasAnyZero ? 0 : values.reduce((sum, value) => sum + value, 0) / reviewCriteria.length;
  }, [categoryRatings]);

  useEffect(() => {
    let active = true;
    void publicApiRequest<CustomerMeResponse>("/auth/me")
      .then(async (me) => {
        if (!active) return;
        setProfile(me.user);
        const review = await publicApiRequest<CustomerBankReview | null>(
          `/banks/${bankSlug}/reviews/mine`
        );
        if (active) {
          setMine(review);
          setAuthState("authenticated");
        }
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        if (requestError instanceof PublicApiError && requestError.status === 401) {
          setAuthState("anonymous");
        } else {
          setError("Не удалось проверить аккаунт.");
        }
      });
    return () => {
      active = false;
    };
  }, [bankSlug]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (Object.values(categoryRatings).some((r) => r === 0)) {
      setError("Пожалуйста, поставьте оценки по всем параметрам.");
      return;
    }
    const data = new FormData(event.currentTarget);
    setError(null);
    startTransition(async () => {
      try {
        const review = await publicApiRequest<CustomerBankReview>(
          `/banks/${bankSlug}/reviews${editing && mine ? `/${mine.publicId}` : ""}`,
          {
            body: JSON.stringify({
              body: String(data.get("body") ?? ""),
              ...(editing && mine ? { updatedAt: mine.updatedAt } : {}),
              cons: String(data.get("cons") ?? "") || undefined,
              ...categoryRatings,
              pros: String(data.get("pros") ?? "") || undefined,
              title: String(data.get("title") ?? "")
            }),
            method: editing ? "PATCH" : "POST"
          },
          true
        );
        setMine(review);
        setEditing(false);
        setNotice(editing ? "Изменения сохранены." : null);
        router.refresh();
      } catch (requestError) {
        if (requestError instanceof PublicApiError && requestError.status === 409) {
          setError(
            editing
              ? "Отзыв уже изменён. Обновите страницу перед редактированием."
              : "Вы уже оставили отзыв об этом банке."
          );
          return;
        }
        setError(
          requestError instanceof PublicApiError
            ? requestError.message
            : "Не удалось сохранить отзыв. Попробуйте ещё раз."
        );
      }
    });
  }

  function beginEdit() {
    if (!mine) return;
    setCategoryRatings({
      productRating: mine.productRating,
      openingRating: mine.openingRating,
      serviceRating: mine.serviceRating,
      digitalRating: mine.digitalRating,
      transparencyRating: mine.transparencyRating
    });
    setTitleLength(mine.title.length);
    setError(null);
    setNotice(null);
    setConfirmDelete(false);
    setEditing(true);
  }

  function deleteReview() {
    if (!mine || isPending) return;
    setError(null);
    startTransition(async () => {
      try {
        await publicApiRequest(
          `/banks/${bankSlug}/reviews/${mine.publicId}`,
          { method: "DELETE" },
          true
        );
        setMine(null);
        setConfirmDelete(false);
        setEditing(false);
        setTitleLength(0);
        setCategoryRatings({
          productRating: 0,
          openingRating: 0,
          serviceRating: 0,
          digitalRating: 0,
          transparencyRating: 0
        });
        setNotice("Ваш отзыв удалён с сайта.");
        router.refresh();
      } catch {
        setError("Не удалось удалить отзыв. Попробуйте ещё раз.");
      }
    });
  }

  if (authState === "loading") {
    return <div className="review-auth-state">Проверяем возможность оставить отзыв…</div>;
  }

  if (authState === "anonymous") {
    return (
      <div className="review-auth-state">
        <strong>Войдите, чтобы оставить отзыв</strong>
        <p>Регистрация помогает защитить рейтинг от повторных и анонимных публикаций.</p>
        <Button href={`/auth?returnTo=/banks/${bankSlug}`}>Войти или зарегистрироваться</Button>
      </div>
    );
  }

  if (mine !== null && !editing) {
    return (
      <article className={`bank-review-card ${styles.ownCard}`} aria-label="Ваш отзыв о банке">
        <header className="bank-review-card__header">
          <div className={styles.author}>
            {profile ? <ReviewAvatar key={profile.avatarUrl} author={profile} /> : null}
            <div>
              <strong>{profile?.displayName ?? "Вы"}</strong>
              <time dateTime={mine.createdAt}>
                {new Date(mine.createdAt).toLocaleDateString("ru-RU", {
                  day: "numeric",
                  month: "long",
                  year: "numeric"
                })}
              </time>
            </div>
          </div>
          <span className={styles.ownBadge}>Ваш отзыв</span>
        </header>
        <div className={styles.ownTitle}>
          <h3>{mine.title}</h3>
          <span className={styles.rating}>★ {formatRating(mine.rating)}/5</span>
        </div>
        {mine.status !== "published" ? (
          <p>{mine.status === "pending" ? "Пока не опубликован" : "Скрыт с сайта"}</p>
        ) : null}
        <dl className="review-criteria">
          {reviewCriteria.map((criterion) => (
            <div key={criterion.key}>
              <dt>{criterion.label}</dt>
              <dd>{mine[criterion.key]}/5</dd>
            </div>
          ))}
        </dl>
        {mine.pros === null ? null : (
          <p className="review-comment review-comment--pros">
            <strong>Плюсы:</strong> {mine.pros}
          </p>
        )}
        {mine.cons === null ? null : (
          <p className="review-comment review-comment--cons">
            <strong>Минусы:</strong> {mine.cons}
          </p>
        )}
        <p className={`${styles.body} ${styles.reviewBody}`}>{mine.body}</p>
        {mine.moderationNote === null ? null : <em>{mine.moderationNote}</em>}
        {notice ? <p role="status">{notice}</p> : null}
        {error ? <p role="alert">{error}</p> : null}
        <div className={styles.actions}>
          <button type="button" disabled={isPending} onClick={beginEdit}>
            Изменить отзыв
          </button>
          <button
            type="button"
            className={styles.deleteButton}
            disabled={isPending}
            onClick={() => {
              setConfirmDelete(true);
              setNotice(null);
            }}
          >
            Удалить отзыв
          </button>
        </div>
        {confirmDelete ? (
          <div role="alert" className={styles.deleteConfirmation}>
            <p>Удалить отзыв? Он и обсуждение под ним больше не будут отображаться на сайте.</p>
            <div className={styles.actions}>
              <button type="button" disabled={isPending} onClick={deleteReview}>
                {isPending ? "Удаляем…" : "Да, удалить отзыв"}
              </button>
              <button type="button" disabled={isPending} onClick={() => setConfirmDelete(false)}>
                Отмена
              </button>
            </div>
          </div>
        ) : null}
      </article>
    );
  }

  return (
    <form className="bank-review-form" onSubmit={submit} key={editing ? mine?.publicId : "new"}>
      <div>
        <h2>{editing ? "Редактирование отзыва" : `Оставьте отзыв о ${bankName}`}</h2>
        <p>
          {editing
            ? "Обновите текст или оценки и сохраните изменения."
            : "Оцените свой опыт — отзыв появится на сайте сразу после отправки."}
        </p>
        {notice ? <p role="status">{notice}</p> : null}
      </div>
      <div className="bank-review-form__overall">
        <span>Итоговая оценка</span>
        <strong>{overallRating === 0 ? "—" : formatRating(overallRating)} из 5</strong>
        <RatingStars rating={overallRating} />
      </div>
      <div className="bank-review-form__criteria">
        {reviewCriteria.map((criterion) => (
          <fieldset key={criterion.key}>
            <legend>{criterion.label}</legend>
            <p className="review-criterion-description">{criterion.description}</p>
            <div className="review-rating-input">
              {[5, 4, 3, 2, 1].map((value) => (
                <button
                  aria-label={`${criterion.label}: ${value} из 5`}
                  aria-pressed={categoryRatings[criterion.key] === value}
                  className={value <= categoryRatings[criterion.key] ? "is-active" : undefined}
                  key={value}
                  onClick={() =>
                    setCategoryRatings((current) => ({ ...current, [criterion.key]: value }))
                  }
                  type="button"
                  disabled={isPending}
                >
                  ★
                </button>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
      <div className="bank-review-form__fields">
        <Input
          label="Короткий заголовок"
          maxLength={40}
          placeholder="Например: «Открыл вклад за пять минут»"
          aria-describedby="review-title-hint"
          onChange={(event) => setTitleLength(event.target.value.length)}
          name="title"
          defaultValue={editing ? mine?.title : ""}
          disabled={isPending}
          required
        />
        <p className="review-field-hint" id="review-title-hint">
          {titleLength}/40
        </p>
        <Textarea
          label="Плюсы"
          maxLength={1000}
          name="pros"
          defaultValue={editing ? (mine?.pros ?? "") : ""}
          disabled={isPending}
          placeholder="Например: понятные условия, удобное приложение"
          rows={1}
        />
        <Textarea
          label="Минусы"
          maxLength={1000}
          name="cons"
          defaultValue={editing ? (mine?.cons ?? "") : ""}
          disabled={isPending}
          placeholder="Например: долго ждал ответа поддержки"
          rows={1}
        />
        <Textarea
          label="Общий комментарий"
          maxLength={10000}
          placeholder="Например: «Всё удобно, вклад открыл без визита в офис». Можно написать коротко."
          name="body"
          defaultValue={editing ? mine?.body : ""}
          disabled={isPending}
          required
          rows={3}
        />
      </div>

      {error === null ? null : (
        <p className="form-message form-message--error" role="alert">
          {error}
        </p>
      )}
      <Button disabled={isPending} type="submit" size="lg">
        {isPending ? "Сохраняем…" : editing ? "Сохранить изменения" : "Опубликовать отзыв"}
      </Button>
      {editing ? (
        <Button
          type="button"
          variant="outline"
          disabled={isPending}
          onClick={() => {
            setEditing(false);
            setError(null);
          }}
        >
          Отмена
        </Button>
      ) : null}
    </form>
  );
}
