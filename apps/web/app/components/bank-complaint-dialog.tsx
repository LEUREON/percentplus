"use client";

import { useState, useTransition, type FormEvent } from "react";
import type { BankComplaintAcceptedResponse } from "@bank-scanner/contracts/complaints";

import { PublicApiError, publicApiRequest } from "../../lib/customer-api";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";

function idempotencyKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}-bank-complaint`;
}

export function BankComplaintDialog({
  bankName,
  bankSlug
}: {
  bankName: string;
  bankSlug: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError(null);
    startTransition(async () => {
      try {
        await publicApiRequest<BankComplaintAcceptedResponse>(`/banks/${bankSlug}/complaints`, {
          body: JSON.stringify({
            birthDate: String(data.get("birthDate") ?? ""),
            body: String(data.get("body") ?? ""),
            fullName: String(data.get("fullName") ?? ""),
            personalDataConsent: data.get("personalDataConsent") === "on",
            phone: String(data.get("phone") ?? "")
          }),
          headers: { "idempotency-key": idempotencyKey() },
          method: "POST"
        });
        setIsSubmitted(true);
      } catch (requestError) {
        if (requestError instanceof PublicApiError) {
          setError(requestError.message);
          return;
        }
        setError("Не удалось отправить жалобу. Попробуйте ещё раз.");
      }
    });
  }

  return (
    <>
      <Button variant="outline" onClick={() => setIsOpen(true)} type="button">
        Подать жалобу
      </Button>
      {isOpen ? (
        <div
          aria-label="Форма жалобы на банк"
          className="bank-complaint-dialog__backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isPending) setIsOpen(false);
          }}
          role="presentation"
        >
          <section aria-modal="true" className="bank-complaint-dialog" role="dialog">
            <button
              aria-label="Закрыть"
              className="bank-complaint-dialog__close"
              disabled={isPending}
              onClick={() => setIsOpen(false)}
              type="button"
            >
              ×
            </button>
            {isSubmitted ? (
              <div className="bank-complaint-dialog__success" role="status">
                <span>✓</span>
                <h2>Жалоба принята</h2>
                <p>
                  Мы проверим обращение и передадим его в {bankName} вместе с вашими контактами.
                </p>
                <Button onClick={() => setIsOpen(false)} type="button">
                  Готово
                </Button>
              </div>
            ) : (
              <form className="bank-complaint-form" onSubmit={submit}>
                <div>
                  <small>Обращение в банк</small>
                  <h2>Подать жалобу на {bankName}</h2>
                  <p>Укажите контакты, чтобы банк мог рассмотреть ситуацию и связаться с вами.</p>
                </div>
                <Input
                  label="ФИО"
                  autoComplete="name"
                  maxLength={200}
                  minLength={5}
                  name="fullName"
                  required
                />
                <div className="bank-complaint-form__contact-fields">
                  <Input 
                    label="Дата рождения"
                    autoComplete="bday" 
                    name="birthDate" 
                    required 
                    type="date" 
                  />
                  <Input
                    label="Телефон"
                    autoComplete="tel"
                    name="phone"
                    placeholder="+7 999 000-00-00"
                    required
                    type="tel"
                  />
                </div>
                <Textarea 
                  label="Опишите ситуацию"
                  maxLength={4000} 
                  minLength={30} 
                  name="body" 
                  required 
                  rows={6} 
                  autoResize={false}
                />
                <label className="bank-complaint-form__consent">
                  <input name="personalDataConsent" required type="checkbox" />
                  <span>
                    Согласен на обработку и передачу моих данных банку для рассмотрения обращения.
                  </span>
                </label>
                {error === null ? null : (
                  <p className="form-message form-message--error" role="alert">
                    {error}
                  </p>
                )}
                <Button disabled={isPending} type="submit" size="lg">
                  {isPending ? "Отправляем…" : "Отправить жалобу"}
                </Button>
              </form>
            )}
          </section>
        </div>
      ) : null}
    </>
  );
}
