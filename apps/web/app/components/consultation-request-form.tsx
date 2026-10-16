"use client";

import { MoneyInput } from "@bank-scanner/ui/money-input";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import type {
  ConsultationAcceptedResponse,
  ConsultationKind,
  ConsultationTopic
} from "@bank-scanner/contracts/consultations";

import { PublicApiError, publicApiRequest } from "../../lib/customer-api";
import { safeRandomUUID } from "../../lib/safe-uuid";
import { SiteSelect } from "./site-select";
import { SystemIcon } from "./system-icon";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";

const contactMethodOptions = [
  { label: "По телефону", value: "phone" },
  { label: "По email", value: "email" }
] as const;

const desiredTermOptions = [
  { label: "Не определён", value: "" },
  { label: "До 3 месяцев", value: "90" },
  { label: "До 6 месяцев", value: "180" },
  { label: "Около года", value: "365" },
  { label: "До 3 лет", value: "1095" },
  { label: "Более 3 лет", value: "1825" }
] as const;

const topicOptions: Record<
  ConsultationKind,
  Array<{ description: string; label: string; value: ConsultationTopic }>
> = {
  financial: [
    {
      description: "Цели, доходы, расходы, резерв и последовательность финансовых решений.",
      label: "Составить финансовый план",
      value: "financial_plan"
    },
    {
      description: "Проверить распределение активов, риски и соответствие вашим целям.",
      label: "Разобрать текущий портфель",
      value: "portfolio_review"
    },
    {
      description: "Определить сумму, срок и понятный маршрут к финансовой цели.",
      label: "Построить стратегию накоплений",
      value: "savings_strategy"
    }
  ],
  financial_selection: [
    {
      description: "Ставка, срок, пополнение и условия досрочного закрытия.",
      label: "Подобрать вклад",
      value: "deposit_selection"
    },
    {
      description: "Инструменты с учётом цели, горизонта и отношения к риску.",
      label: "Подобрать инвестиционные продукты",
      value: "investment_products"
    }
  ],
  legal: [
    {
      description: "Проверить формулировки, ограничения и существенные условия.",
      label: "Проверить договор",
      value: "contract_review"
    },
    {
      description: "Разобраться в комиссии, удержании или спорном списании.",
      label: "Комиссии и списания",
      value: "fees_and_charges"
    },
    {
      description: "Подготовить порядок действий и обращение в организацию.",
      label: "Претензия или обращение",
      value: "claim_assistance"
    }
  ]
};

const kindTitles: Record<ConsultationKind, string> = {
  financial: "Финансовая консультация",
  financial_selection: "Финансовый подбор",
  legal: "Юридическая консультация"
};

const formTitles: Record<ConsultationKind, string> = {
  financial: "Заявка на консультацию",
  financial_selection: "Заявка на подбор",
  legal: "Заявка на консультацию"
};

function optionalValue(data: FormData, key: string): string | undefined {
  const value = data.get(key);
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function errorMessage(reason: unknown): string {
  if (reason instanceof PublicApiError) {
    if (reason.status === 429)
      return "Вы отправили слишком много заявок, повторно можно будет отправить через 10 минут.";
    if (reason.status === 503) return "Приём заявок временно недоступен.";
  }
  return reason instanceof Error ? reason.message : "Не удалось отправить заявку.";
}

function formatPhoneInput(raw: string): string {
  // Strip everything except digits and leading +
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 0) return "";
  // Normalise: leading 8 → 7, strip leading 7 if present
  const core = digits.startsWith("8") || digits.startsWith("7") ? digits.slice(1) : digits;
  const d = core.slice(0, 10);
  let result = "+7";
  if (d.length > 0) result += ` (${d.slice(0, 3)}`;
  if (d.length > 3) result += `) ${d.slice(3, 6)}`;
  if (d.length > 6) result += `-${d.slice(6, 8)}`;
  if (d.length > 8) result += `-${d.slice(8, 10)}`;
  return result;
}

export function ConsultationRequestForm({
  consentVersion,
  enabled,
  kind
}: {
  consentVersion: string;
  enabled: boolean;
  kind: ConsultationKind;
  operatorName: string;
}) {
  const options = topicOptions[kind];
  const hasFinancialParameters = kind !== "legal";
  const [desiredAmount, setDesiredAmount] = useState("");
  const [topics, setTopics] = useState<ConsultationTopic[]>([options[0]!.value]);
  const [contactMethod, setContactMethod] = useState<"email" | "phone">("phone");
  const [phone, setPhone] = useState("+7");
  const [pending, setPending] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [accepted, setAccepted] = useState<ConsultationAcceptedResponse | null>(null);

  function toggleTopic(topic: ConsultationTopic) {
    setTopics((current) =>
      current.includes(topic) ? current.filter((item) => item !== topic) : [...current, topic]
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enabled) return;

    const form = event.currentTarget;
    const newErrors: Record<string, string> = {};
    let isInvalid = false;

    if (topics.length === 0) {
      newErrors.topics = "Выберите хотя бы одну тему.";
      isInvalid = true;
    }

    const elements = Array.from(form.elements) as (HTMLInputElement | HTMLTextAreaElement)[];
    for (const el of elements) {
      const fieldName = el.name || el.dataset.moneyName;
      if (!fieldName) continue;

      let errorMsg = "";
      if (!el.validity.valid) {
        if (el.validity.valueMissing) {
          errorMsg = "Обязательное поле";
        } else if (el.validity.tooShort) {
          errorMsg =
            el.name === "phone"
              ? "Укажите номер полностью"
              : `Минимальная длина: ${el.minLength} символов`;
        } else {
          errorMsg = "Некорректное значение";
        }
      } else if (el.name === "phone" && el.value.length < 18) {
        errorMsg = el.value.length <= 2 ? "Обязательное поле" : "Укажите номер полностью";
      }

      if (errorMsg) {
        isInvalid = true;
        newErrors[fieldName] = errorMsg;
      }
    }

    if (isInvalid) {
      setFieldErrors(newErrors);
      return;
    }

    setPending(true);
    setGlobalError(null);
    setFieldErrors({});
    const data = new FormData(form);
    const email = optionalValue(data, "email");
    const comment = optionalValue(data, "comment");
    const desiredAmount = optionalValue(data, "desiredAmount");
    const desiredTermDays = optionalValue(data, "desiredTermDays");
    const preferredContactTime = optionalValue(data, "preferredContactTime");
    const search = new URLSearchParams(window.location.search);
    const utm = {
      campaign: search.get("utm_campaign") ?? undefined,
      content: search.get("utm_content") ?? undefined,
      medium: search.get("utm_medium") ?? undefined,
      source: search.get("utm_source") ?? undefined,
      term: search.get("utm_term") ?? undefined
    };

    try {
      const response = await publicApiRequest<ConsultationAcceptedResponse>(
        "/consultation-requests",
        {
          body: JSON.stringify({
            ...(comment === undefined ? {} : { comment }),
            consents: {
              consultationContact: true,
              documentVersion: consentVersion,
              marketing: false,
              personalDataProcessing: true
            },
            ...(hasFinancialParameters && desiredAmount !== undefined
              ? { currencyCode: "RUB", desiredAmount }
              : {}),
            ...(hasFinancialParameters && desiredTermDays !== undefined
              ? { desiredTermDays: Number(desiredTermDays) }
              : {}),
            ...(email === undefined ? {} : { email }),
            kind,
            name: String(data.get("name") ?? ""),
            phone,
            preferredContactMethod: contactMethod,
            ...(preferredContactTime === undefined ? {} : { preferredContactTime }),
            topics,
            ...(Object.values(utm).some((value) => value !== undefined) ? { utm } : {})
          }),
          headers: { "idempotency-key": `consultation-${safeRandomUUID()}` },
          method: "POST"
        }
      );
      setAccepted(response);
    } catch (reason) {
      const msg = errorMessage(reason);
      if (msg.includes("телефон")) setFieldErrors({ phone: msg });
      else if (msg.toLowerCase().includes("email")) setFieldErrors({ email: msg });
      else if (msg.includes("тему")) setFieldErrors({ topics: msg });
      else if (msg.includes("персональных")) setFieldErrors({ requiredConsent: msg });
      else if (msg.includes("name")) setFieldErrors({ name: msg });
      else setGlobalError(msg);
    } finally {
      setPending(false);
    }
  }

  if (!enabled) {
    return (
      <div className="consultation-form consultation-form--disabled" role="status">
        <span className="home-eyebrow">Приём заявок</span>
        <h2>Форма временно недоступна</h2>
        <p>Сервис не принимает персональные данные до завершения настройки оператора.</p>
      </div>
    );
  }

  if (accepted !== null) {
    return (
      <div className="consultation-success" role="status">
        <div className="consultation-success__icon">
          <SystemIcon name="check" size="md" />
        </div>
        <h2>Заявка принята</h2>
        <p className="consultation-success__text">
          Специалист свяжется с вами в ближайшее рабочее время
        </p>
        <div className="consultation-success__request-info">
          <span className="consultation-success__request-label">Номер заявки</span>
          <strong className="consultation-success__request-number">{accepted.requestNumber}</strong>
        </div>
        <button
          onClick={() => setAccepted(null)}
          type="button"
          style={{
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "8px",
            height: "44px",
            padding: "0 16px",
            borderRadius: "12px",
            background: "var(--consultation-green, #00a843)",
            color: "#ffffff",
            fontSize: "13px",
            fontWeight: "600",
            border: "none",
            cursor: "pointer",
            marginTop: "8px"
          }}
        >
          <SystemIcon name="refresh" />
          <span>Отправить ещё</span>
        </button>
      </div>
    );
  }

  return (
    <form className="consultation-form" onSubmit={submit} noValidate>
      <div className="consultation-form__heading">
        <h2>{formTitles[kind]}</h2>
        <p>{kindTitles[kind]} — специалист уточнит детали во время первого контакта.</p>
      </div>

      <fieldset className={`consultation-topic-picker ${fieldErrors.topics ? "has-error" : ""}`}>
        <legend>
          С чем помочь{" "}
          {fieldErrors.topics && <span style={{ color: "var(--critical, #e53935)" }}>*</span>}
        </legend>
        {options.map((option) => (
          <label key={option.value}>
            <input
              checked={topics.includes(option.value)}
              onChange={() => {
                toggleTopic(option.value);
                setFieldErrors((prev) => ({ ...prev, topics: "" }));
              }}
              type="checkbox"
            />
            <span>
              <strong>{option.label}</strong>
              <small>{option.description}</small>
            </span>
          </label>
        ))}
        {fieldErrors.topics ? (
          <em
            style={{
              color: "var(--critical, #e53935)",
              fontStyle: "normal",
              fontSize: "13px",
              marginTop: "4px"
            }}
          >
            {fieldErrors.topics}
          </em>
        ) : topics.length === 0 ? (
          <em>Выберите хотя бы одну тему.</em>
        ) : null}
      </fieldset>

      <div className="consultation-form__grid">
        <Input
          label="Имя"
          autoComplete="name"
          maxLength={200}
          name="name"
          required
          type="text"
          error={fieldErrors.name}
        />
        <Input
          label="Телефон"
          autoComplete="tel"
          inputMode="tel"
          maxLength={18}
          minLength={18}
          name="phone"
          onChange={(event) => {
            const raw = event.target.value;
            // Allow user to fully clear the field
            setPhone(raw.replace(/\D/g, "").length === 0 ? "" : formatPhoneInput(raw));
          }}
          onFocus={() => {
            if (phone === "" || phone === "+7") setPhone("+7 (");
          }}
          onBlur={() => {
            if (phone === "+7 (" || phone === "+7") setPhone("+7");
          }}
          placeholder="+7 (999) 000-00-00"
          required
          type="tel"
          value={phone}
          error={fieldErrors.phone}
        />
        <div className="consultation-form__field">
          <span>Как связаться</span>
          <SiteSelect
            ariaLabel="Как связаться"
            name="preferredContactMethod"
            onValueChange={(nextValue) =>
              setContactMethod(nextValue === "email" ? "email" : "phone")
            }
            options={contactMethodOptions}
            value={contactMethod}
          />
        </div>
        <Input
          label={`Email ${contactMethod === "email" ? "" : "(необязательно)"}`}
          autoComplete="email"
          maxLength={320}
          name="email"
          required={contactMethod === "email"}
          type="email"
          error={fieldErrors.email}
        />
        <div className="consultation-form__wide">
          <Input
            label="Удобное время для связи (необязательно)"
            maxLength={500}
            name="preferredContactTime"
            placeholder="Например, по будням после 18:00"
            type="text"
          />
        </div>
        {hasFinancialParameters ? (
          <>
            <label className={`form-field${fieldErrors.desiredAmount ? " has-error" : ""}`}>
              <span>Сумма (необязательно)</span>
              <span
                className="selection-control selection-control-field field-shell"
                data-selected="false"
              >
                <MoneyInput
                  name="desiredAmount"
                  min="0"
                  step="1000"
                  value={desiredAmount}
                  onValueChange={setDesiredAmount}
                />
              </span>
              {fieldErrors.desiredAmount ? <small>{fieldErrors.desiredAmount}</small> : null}
            </label>
            <div className="consultation-form__field">
              <span>Горизонт (необязательно)</span>
              <SiteSelect
                ariaLabel="Горизонт"
                defaultValue=""
                name="desiredTermDays"
                options={desiredTermOptions}
              />
            </div>
          </>
        ) : null}
        <div className="consultation-form__wide">
          <Textarea
            label={
              kind === "legal"
                ? "Опишите ситуацию (необязательно)"
                : kind === "financial"
                  ? "Опишите финансовую задачу (необязательно)"
                  : "Цель или пожелания (необязательно)"
            }
            maxLength={4_000}
            name="comment"
            placeholder={
              kind === "legal"
                ? "Что произошло, с какой организацией и какой результат вы хотите получить?"
                : kind === "financial"
                  ? "Например, хочу создать резерв, сократить лишние расходы и накопить на жильё"
                  : "Например, сохранить резерв на год без высокого риска"
            }
            rows={5}
            autoResize={false}
            error={fieldErrors.comment}
          />
        </div>
      </div>

      <div className="consultation-consents">
        <label className={fieldErrors.requiredConsent ? "has-error" : ""}>
          <input name="requiredConsent" required type="checkbox" />
          <span>
            Я согласен на{" "}
            <Link href="/privacy" target="_blank" rel="noopener noreferrer">
              обработку персональных данных
            </Link>{" "}
            и связь по заявке.
            {fieldErrors.requiredConsent && (
              <small
                style={{ display: "block", color: "var(--critical, #e53935)", marginTop: "4px" }}
              >
                {fieldErrors.requiredConsent}
              </small>
            )}
          </span>
        </label>
      </div>

      {globalError === null ? null : (
        <div className="consultation-form__error" role="alert">
          {globalError}
        </div>
      )}

      <div className="consultation-form__warning">
        <SystemIcon name="warning" size="sm" />
        <span>Не указывайте паспортные данные, номера карт, счетов и коды из сообщений.</span>
      </div>

      <Button
        className="bank-consultation-action"
        disabled={pending || topics.length === 0}
        type="submit"
        size="md"
      >
        {pending ? "Отправляем…" : "Отправить заявку"}
        {pending ? null : <SystemIcon name="chevronRight" size="sm" />}
      </Button>
    </form>
  );
}
