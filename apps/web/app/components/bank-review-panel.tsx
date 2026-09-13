"use client";

import Link from "next/link";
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

type AuthState = "loading" | "anonymous" | "authenticated";

const reviewCriteria = [
  { key: "productRating", label: "Продукты и ставки" },
  { key: "openingRating", label: "Оформление и операции" },
  { key: "serviceRating", label: "Сервис и поддержка" },
  { key: "digitalRating", label: "Приложение и онлайн" },
  { key: "transparencyRating", label: "Прозрачность условий" }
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

const statusLabels: Record<CustomerBankReview["status"], string> = {
  pending: "Отзыв ожидает модерации",
  published: "Отзыв опубликован",
  rejected: "Отзыв отклонён"
};

export function BankReviewPanel({ bankName, bankSlug }: { bankName: string; bankSlug: string }) {
  const [authState, setAuthState] = useState<AuthState>("loading");
  const [mine, setMine] = useState<CustomerBankReview | null>(null);
  const [categoryRatings, setCategoryRatings] = useState<Record<ReviewRatingKey, number>>({
    digitalRating: 0,
    openingRating: 0,
    productRating: 0,
    serviceRating: 0,
    transparencyRating: 0
  });
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const overallRating = useMemo(() => {
    const values = Object.values(categoryRatings);
    const hasAnyZero = values.some((v) => v === 0);
    return hasAnyZero ? 0 : values.reduce((sum, value) => sum + value, 0) / reviewCriteria.length;
  }, [categoryRatings]);

  useEffect(() => {
    let active = true;
    void publicApiRequest<CustomerMeResponse>("/auth/me")
      .then(async () => {
        if (!active) return;
        setAuthState("authenticated");
        const review = await publicApiRequest<CustomerBankReview | null>(
          `/banks/${bankSlug}/reviews/mine`
        );
        if (active) setMine(review);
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
          `/banks/${bankSlug}/reviews`,
          {
            body: JSON.stringify({
              body: String(data.get("body") ?? ""),
              cons: String(data.get("cons") ?? "") || undefined,
              ...categoryRatings,
              pros: String(data.get("pros") ?? "") || undefined,
              title: String(data.get("title") ?? "")
            }),
            method: "POST"
          },
          true
        );
        setMine(review);
      } catch (requestError) {
        if (requestError instanceof PublicApiError && requestError.status === 409) {
          setError("Вы уже оставили отзыв об этом банке.");
          return;
        }
        setError("Не удалось отправить отзыв. Проверьте заполнение полей.");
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

  if (mine !== null) {
    return (
      <div className={`customer-review-status customer-review-status--${mine.status}`}>
        <small>Ваш отзыв</small>
        <strong>{statusLabels[mine.status]}</strong>
        <RatingStars rating={mine.rating} />
        <h3>{mine.title}</h3>
        <dl className="review-criteria">
          {reviewCriteria.map((criterion) => (
            <div key={criterion.key}>
              <dt>{criterion.label}</dt>
              <dd>{mine[criterion.key]}/5</dd>
            </div>
          ))}
        </dl>
        {mine.pros === null ? null : (
          <p className="review-comment review-comment--pros">Плюсы: {mine.pros}</p>
        )}
        {mine.cons === null ? null : (
          <p className="review-comment review-comment--cons">Минусы: {mine.cons}</p>
        )}
        <p>{mine.body}</p>
        {mine.moderationNote === null ? null : <em>{mine.moderationNote}</em>}
      </div>
    );
  }

  return (
    <form className="bank-review-form" onSubmit={submit}>
      <div>
        <small>Ваш опыт</small>
        <h2>Оставьте отзыв о {bankName}</h2>
        <p>Отзыв появится на сайте после проверки модератором.</p>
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
          maxLength={120} 
          minLength={5} 
          name="title" 
          required 
        />
        <Textarea
          label="Плюсы"
          maxLength={1000}
          name="pros"
          rows={1}
        />
        <Textarea
          label="Минусы"
          maxLength={1000}
          name="cons"
          rows={1}
        />
        <Textarea
          label="Общий комментарий"
          maxLength={3000}
          minLength={30}
          name="body"
          required
          rows={1}
        />
      </div>
      
      {error === null ? null : (
        <p className="form-message form-message--error" role="alert">
          {error}
        </p>
      )}
      <Button disabled={isPending} type="submit" size="lg">
        {isPending ? "Отправляем…" : "Отправить на модерацию"}
      </Button>
    </form>
  );
}
