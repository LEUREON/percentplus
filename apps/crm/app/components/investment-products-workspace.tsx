"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { CrmAuthenticatedUser } from "@bank-scanner/contracts/auth";
import type {
  CrmBank,
  CrmInvestmentProduct,
  CrmInvestmentProductVersion,
  CrmListResponse
} from "@bank-scanner/contracts/crm-catalog";

import { apiRequest } from "../lib/api";

interface InvestmentFormValues {
  bankPublicId: string;
  capitalProtection: CrmInvestmentProductVersion["capitalProtection"];
  description: string;
  expectedYieldFrom: string;
  expectedYieldTo: string;
  horizonFromMonths: string;
  horizonToMonths: string;
  liquidity: CrmInvestmentProductVersion["liquidity"];
  managementFee: string;
  minAmount: string;
  name: string;
  productType: CrmInvestmentProductVersion["productType"];
  qualifiedInvestorRequired: boolean;
  riskLevel: CrmInvestmentProductVersion["riskLevel"];
  slug: string;
  sourceUrl: string;
  specialConditions: string;
  summary: string;
}

const transliteration: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "e",
  ж: "zh",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "h",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "sch",
  ы: "y",
  э: "e",
  ю: "yu",
  я: "ya"
};

function createSlug(value: string): string {
  return value
    .toLowerCase()
    .split("")
    .map((letter) => transliteration[letter] ?? letter)
    .join("")
    .replace(/[ъь]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 110);
}

function decimal(value: string): string {
  return value.replace(/\s/g, "").replace(",", ".");
}

function initialValues(
  banks: CrmBank[],
  product: CrmInvestmentProduct | null
): InvestmentFormValues {
  const version = product?.latestVersion;
  return {
    bankPublicId:
      product?.bank.publicId ?? banks.find((bank) => bank.status === "active")?.publicId ?? "",
    capitalProtection: version?.capitalProtection ?? "none",
    description: version?.description ?? "",
    expectedYieldFrom: version?.expectedYieldFrom ?? "",
    expectedYieldTo: version?.expectedYieldTo ?? "",
    horizonFromMonths: String(version?.horizonFromMonths ?? 12),
    horizonToMonths: String(version?.horizonToMonths ?? 36),
    liquidity: version?.liquidity ?? "medium",
    managementFee: version?.managementFee ?? "",
    minAmount: version?.minAmount ?? "10000.00",
    name: version?.name ?? "",
    productType: version?.productType ?? "brokerage_strategy",
    qualifiedInvestorRequired: version?.qualifiedInvestorRequired ?? false,
    riskLevel: version?.riskLevel ?? "medium",
    slug: product?.slug ?? "",
    sourceUrl: version?.sourceUrl ?? "",
    specialConditions: version?.specialConditions ?? "",
    summary: version?.summary ?? ""
  };
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(new Date(value));
}

const typeLabels: Record<CrmInvestmentProductVersion["productType"], string> = {
  bond: "Облигации",
  brokerage_strategy: "Стратегия",
  mutual_fund: "Паевой фонд",
  other: "Другой продукт",
  structured_product: "Структурный продукт"
};

const statusLabels: Record<string, string> = {
  approved: "Одобрена",
  archived: "В архиве",
  draft: "Черновик",
  in_review: "На проверке",
  published: "Опубликована",
  rejected: "Отклонена"
};

function InvestmentEditor({
  banks,
  csrfToken,
  currentUser,
  onCancel,
  onSaved,
  product
}: {
  banks: CrmBank[];
  csrfToken: string;
  currentUser: CrmAuthenticatedUser;
  onCancel: () => void;
  onSaved: (message: string) => Promise<void>;
  product: CrmInvestmentProduct | null;
}) {
  const version = product?.latestVersion ?? null;
  const editable = product === null || ["draft", "rejected"].includes(version!.publicationStatus);
  const baselineValues = useMemo(() => initialValues(banks, product), [banks, product]);
  const [values, setValues] = useState(() => baselineValues);
  const [slugTouched, setSlugTouched] = useState(product !== null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewComment, setReviewComment] = useState("");
  const hasUnsavedChanges = JSON.stringify(values) !== JSON.stringify(baselineValues);

  function setField<Key extends keyof InvestmentFormValues>(
    key: Key,
    value: InvestmentFormValues[Key]
  ) {
    setValues((current) => ({ ...current, [key]: value }));
    setError(null);
  }

  function changeName(name: string) {
    setValues((current) => ({
      ...current,
      name,
      slug: slugTouched ? current.slug : createSlug(name)
    }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const payload = {
        ...(product === null
          ? { bankPublicId: values.bankPublicId, slug: values.slug }
          : { revision: version!.revision }),
        capitalProtection: values.capitalProtection,
        currencyCode: "RUB",
        description: values.description.trim() || null,
        expectedYieldFrom: values.expectedYieldFrom.trim()
          ? decimal(values.expectedYieldFrom)
          : null,
        expectedYieldTo: values.expectedYieldTo.trim() ? decimal(values.expectedYieldTo) : null,
        horizonFromMonths: Number(values.horizonFromMonths),
        horizonToMonths: Number(values.horizonToMonths),
        liquidity: values.liquidity,
        managementFee: values.managementFee.trim() ? decimal(values.managementFee) : null,
        minAmount: decimal(values.minAmount),
        name: values.name.trim(),
        productType: values.productType,
        qualifiedInvestorRequired: values.qualifiedInvestorRequired,
        riskLevel: values.riskLevel,
        sourceUrl: values.sourceUrl.trim(),
        specialConditions: values.specialConditions.trim() || null,
        summary: values.summary.trim() || null
      };
      await apiRequest<CrmInvestmentProduct>(
        product === null
          ? "/crm/investment-products"
          : `/crm/investment-products/${product.publicId}/versions/${version!.versionNumber}`,
        { body: JSON.stringify(payload), method: product === null ? "POST" : "PATCH" },
        csrfToken
      );
      await onSaved(product === null ? "Черновик версии 1 создан." : "Черновик сохранён.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось сохранить продукт.");
    } finally {
      setPending(false);
    }
  }

  async function workflowAction(
    action: "approve" | "new-version" | "publish" | "reject" | "submit"
  ) {
    if (product === null || version === null) return;
    setPending(true);
    setError(null);
    try {
      if (action === "new-version") {
        await apiRequest<CrmInvestmentProductVersion>(
          `/crm/investment-products/${product.publicId}/versions`,
          { body: JSON.stringify({ revision: product.revision }), method: "POST" },
          csrfToken
        );
        await onSaved("Новая версия создана как черновик.");
        return;
      }

      const payload =
        action === "reject"
          ? { comment: reviewComment.trim(), revision: version.revision }
          : { revision: version.revision };
      await apiRequest<CrmInvestmentProductVersion>(
        `/crm/investment-products/${product.publicId}/versions/${version.versionNumber}/${action}`,
        {
          body: JSON.stringify(payload),
          ...(action === "publish"
            ? {
                headers: {
                  "idempotency-key": `investment-publish-${product.publicId}-${version.versionNumber}`
                }
              }
            : {}),
          method: "POST"
        },
        csrfToken
      );
      await onSaved(
        {
          approve: "Версия одобрена.",
          publish: "Новая версия опубликована.",
          reject: "Версия возвращена на доработку.",
          submit: "Версия отправлена на проверку."
        }[action]
      );
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось изменить статус версии.");
    } finally {
      setPending(false);
    }
  }

  const canApprove = currentUser.permissions.includes("catalog.version.approve");
  const canCreateVersion = currentUser.permissions.includes("catalog.version.create");
  const canPublish = currentUser.permissions.includes("catalog.version.publish");
  const canSubmit = currentUser.permissions.includes("catalog.version.submit");

  const readiness = [
    {
      label: "Название и организация",
      ready: values.name.trim().length > 0 && values.bankPublicId.length > 0
    },
    {
      label: "Риск и горизонт",
      ready:
        Number(values.horizonFromMonths) > 0 &&
        Number(values.horizonToMonths) >= Number(values.horizonFromMonths)
    },
    { label: "Официальный источник", ready: /^https?:\/\//.test(values.sourceUrl) }
  ];

  return (
    <form className="catalog-editor" onSubmit={submit}>
      <div className="catalog-editor__header">
        <div>
          <button className="catalog-editor__back" onClick={onCancel} type="button">
            ← К инвестициям
          </button>
          <div className="catalog-editor__title">
            <h2>{version?.name ?? "Новый инвестиционный продукт"}</h2>
            <span>
              {version === null ? "Новая версия" : statusLabels[version.publicationStatus]}
            </span>
          </div>
          <p>
            {product?.bank.name ?? "Заполните параметры инструмента"}
            {version === null ? "" : ` · Версия ${version.versionNumber}`}
          </p>
        </div>
        <div className="catalog-editor__actions">
          <button className="secondary-button" onClick={onCancel} type="button">
            Отмена
          </button>
          {editable ? (
            <button className="primary-button" disabled={pending} type="submit">
              {pending ? "Сохраняем…" : "Сохранить черновик"}
            </button>
          ) : null}
          {version?.publicationStatus === "published" && canCreateVersion ? (
            <button
              className="primary-button"
              disabled={pending}
              onClick={() => void workflowAction("new-version")}
              type="button"
            >
              Создать новую версию
            </button>
          ) : null}
        </div>
      </div>

      <div className="catalog-editor__grid">
        <fieldset className="catalog-editor__main" disabled={!editable}>
          <section className="catalog-form-section">
            <div className="catalog-form-section__heading">
              <span>01</span>
              <div>
                <h3>Основные данные</h3>
                <p>Название, организация и тип инструмента.</p>
              </div>
            </div>
            <div className="catalog-form-fields">
              <label>
                Организация
                <select
                  disabled={product !== null}
                  onChange={(event) => setField("bankPublicId", event.target.value)}
                  required
                  value={values.bankPublicId}
                >
                  <option value="">Выберите организацию</option>
                  {banks.map((bank) => (
                    <option key={bank.publicId} value={bank.publicId}>
                      {bank.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Название
                <input
                  maxLength={500}
                  onChange={(event) => changeName(event.target.value)}
                  required
                  value={values.name}
                />
              </label>
              <label>
                Тип продукта
                <select
                  onChange={(event) =>
                    setField(
                      "productType",
                      event.target.value as InvestmentFormValues["productType"]
                    )
                  }
                  value={values.productType}
                >
                  {Object.entries(typeLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Адрес в каталоге
                <input
                  disabled={product !== null}
                  onChange={(event) => {
                    setSlugTouched(true);
                    setField("slug", event.target.value);
                  }}
                  pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                  required
                  value={values.slug}
                />
              </label>
              <label className="catalog-form-field--wide">
                Краткое описание
                <textarea
                  onChange={(event) => setField("summary", event.target.value)}
                  rows={2}
                  value={values.summary}
                />
              </label>
              <label className="catalog-form-field--wide">
                Полное описание
                <textarea
                  onChange={(event) => setField("description", event.target.value)}
                  rows={4}
                  value={values.description}
                />
              </label>
            </div>
          </section>

          <section className="catalog-form-section">
            <div className="catalog-form-section__heading">
              <span>02</span>
              <div>
                <h3>Риск и горизонт</h3>
                <p>Параметры для клиентского подбора.</p>
              </div>
            </div>
            <div className="catalog-form-fields catalog-form-fields--four">
              <label>
                Уровень риска
                <select
                  onChange={(event) =>
                    setField("riskLevel", event.target.value as InvestmentFormValues["riskLevel"])
                  }
                  value={values.riskLevel}
                >
                  <option value="low">Низкий</option>
                  <option value="medium">Средний</option>
                  <option value="high">Высокий</option>
                </select>
              </label>
              <label>
                Ликвидность
                <select
                  onChange={(event) =>
                    setField("liquidity", event.target.value as InvestmentFormValues["liquidity"])
                  }
                  value={values.liquidity}
                >
                  <option value="high">Высокая</option>
                  <option value="medium">Средняя</option>
                  <option value="low">Низкая</option>
                  <option value="locked">До окончания срока</option>
                </select>
              </label>
              <label>
                Горизонт от, мес.
                <input
                  min="1"
                  onChange={(event) => setField("horizonFromMonths", event.target.value)}
                  required
                  type="number"
                  value={values.horizonFromMonths}
                />
              </label>
              <label>
                Горизонт до, мес.
                <input
                  min="1"
                  onChange={(event) => setField("horizonToMonths", event.target.value)}
                  required
                  type="number"
                  value={values.horizonToMonths}
                />
              </label>
              <label>
                Минимальная сумма, ₽
                <input
                  inputMode="decimal"
                  onChange={(event) => setField("minAmount", event.target.value)}
                  required
                  value={values.minAmount}
                />
              </label>
              <label>
                Защита капитала
                <select
                  onChange={(event) =>
                    setField(
                      "capitalProtection",
                      event.target.value as InvestmentFormValues["capitalProtection"]
                    )
                  }
                  value={values.capitalProtection}
                >
                  <option value="none">Нет</option>
                  <option value="partial">Частичная</option>
                  <option value="full">Полная</option>
                </select>
              </label>
              <label>
                Доходность от, %
                <input
                  inputMode="decimal"
                  onChange={(event) => setField("expectedYieldFrom", event.target.value)}
                  placeholder="Не гарантируется"
                  value={values.expectedYieldFrom}
                />
              </label>
              <label>
                Доходность до, %
                <input
                  inputMode="decimal"
                  onChange={(event) => setField("expectedYieldTo", event.target.value)}
                  placeholder="Не гарантируется"
                  value={values.expectedYieldTo}
                />
              </label>
              <label>
                Комиссия, %
                <input
                  inputMode="decimal"
                  onChange={(event) => setField("managementFee", event.target.value)}
                  value={values.managementFee}
                />
              </label>
              <label className="catalog-checkbox">
                <input
                  checked={values.qualifiedInvestorRequired}
                  onChange={(event) => setField("qualifiedInvestorRequired", event.target.checked)}
                  type="checkbox"
                />
                Требуется статус квалифицированного инвестора
              </label>
            </div>
          </section>

          <section className="catalog-form-section">
            <div className="catalog-form-section__heading">
              <span>03</span>
              <div>
                <h3>Условия</h3>
                <p>Ограничения и предупреждения для клиента.</p>
              </div>
            </div>
            <label className="catalog-form-textarea">
              Особые условия
              <textarea
                onChange={(event) => setField("specialConditions", event.target.value)}
                rows={5}
                value={values.specialConditions}
              />
            </label>
          </section>
        </fieldset>

        <aside className="catalog-editor__aside">
          <section>
            <h3>Версия и публикация</h3>
            <p className="catalog-version-state">
              <strong>
                {version === null ? "Новый черновик" : statusLabels[version.publicationStatus]}
              </strong>
              <small>
                {version === null
                  ? "После сохранения появится версия 1."
                  : `Версия ${version.versionNumber} · публикация только после проверки.`}
              </small>
            </p>
            {version?.reviewComment ? (
              <div className="catalog-review-comment">Причина: {version.reviewComment}</div>
            ) : null}
            {hasUnsavedChanges && version !== null ? (
              <small>Сохраните изменения перед сменой статуса версии.</small>
            ) : null}
            {version?.publicationStatus === "draft" && canSubmit ? (
              <button
                className="secondary-button"
                disabled={pending || hasUnsavedChanges}
                onClick={() => void workflowAction("submit")}
                type="button"
              >
                Отправить на проверку
              </button>
            ) : null}
            {version?.publicationStatus === "in_review" && canApprove ? (
              <div className="catalog-workflow-actions">
                <button
                  className="primary-button"
                  disabled={pending || hasUnsavedChanges}
                  onClick={() => void workflowAction("approve")}
                  type="button"
                >
                  Одобрить
                </button>
                <label>
                  Комментарий для доработки
                  <textarea
                    onChange={(event) => setReviewComment(event.target.value)}
                    rows={3}
                    value={reviewComment}
                  />
                </label>
                <button
                  className="secondary-button"
                  disabled={pending || hasUnsavedChanges || reviewComment.trim().length === 0}
                  onClick={() => void workflowAction("reject")}
                  type="button"
                >
                  Вернуть на доработку
                </button>
              </div>
            ) : null}
            {version?.publicationStatus === "approved" && canPublish ? (
              <button
                className="primary-button"
                disabled={pending || hasUnsavedChanges}
                onClick={() => void workflowAction("publish")}
                type="button"
              >
                Опубликовать версию
              </button>
            ) : null}
          </section>
          <section>
            <h3>Источник</h3>
            <label>
              Официальная страница
              <input
                disabled={!editable}
                onChange={(event) => setField("sourceUrl", event.target.value)}
                placeholder="https://bank.ru/investment"
                required
                type="url"
                value={values.sourceUrl}
              />
            </label>
            <small>Дата проверки обновится при сохранении.</small>
          </section>
          <section>
            <h3>Готовность</h3>
            <ul className="catalog-readiness">
              {readiness.map((item) => (
                <li className={item.ready ? "is-ready" : ""} key={item.label}>
                  <span>{item.ready ? "✓" : "!"}</span>
                  {item.label}
                </li>
              ))}
            </ul>
          </section>
          <div className="catalog-editor__note">
            Доходность указывается только как ориентир. На публичной странице всегда показывается
            предупреждение о риске.
          </div>
          {error === null ? null : (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
        </aside>
      </div>
    </form>
  );
}

export function InvestmentProductsWorkspace({
  csrfToken,
  currentUser
}: {
  csrfToken: string;
  currentUser: CrmAuthenticatedUser;
}) {
  const [banks, setBanks] = useState<CrmBank[]>([]);
  const [products, setProducts] = useState<CrmInvestmentProduct[]>([]);
  const [editor, setEditor] = useState<CrmInvestmentProduct | "new" | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    try {
      const [bankPage, productPage] = await Promise.all([
        apiRequest<CrmListResponse<CrmBank>>("/crm/banks"),
        apiRequest<CrmListResponse<CrmInvestmentProduct>>("/crm/investment-products")
      ]);
      setBanks(bankPage.items);
      setProducts(productPage.items);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось загрузить инвестиции.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      apiRequest<CrmListResponse<CrmBank>>("/crm/banks"),
      apiRequest<CrmListResponse<CrmInvestmentProduct>>("/crm/investment-products")
    ])
      .then(([bankPage, productPage]) => {
        if (cancelled) return;
        setBanks(bankPage.items);
        setProducts(productPage.items);
        setLoading(false);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : "Не удалось загрузить инвестиции.");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const summary = useMemo(
    () => ({
      drafts: products.filter((product) =>
        ["draft", "rejected"].includes(product.latestVersion.publicationStatus)
      ).length,
      inReview: products.filter(
        (product) => product.latestVersion.publicationStatus === "in_review"
      ).length,
      published: products.filter((product) => product.currentPublishedVersionNumber !== null).length
    }),
    [products]
  );
  const canWrite = currentUser.permissions.includes("catalog.product.write");

  if (editor !== null) {
    return (
      <div className="crm-content catalog-admin-content">
        <InvestmentEditor
          banks={banks}
          csrfToken={csrfToken}
          currentUser={currentUser}
          onCancel={() => setEditor(null)}
          onSaved={async (message) => {
            setEditor(null);
            setNotice(message);
            await load();
          }}
          product={editor === "new" ? null : editor}
        />
      </div>
    );
  }

  return (
    <div className="crm-content catalog-admin-content">
      <div className="catalog-admin-toolbar">
        <p>
          Продуктов: {products.length} <span>•</span> Опубликовано: {summary.published}{" "}
          <span>•</span> На проверке: {summary.inReview} <span>•</span> Черновиков: {summary.drafts}
        </p>
        {canWrite ? (
          <button className="primary-button" onClick={() => setEditor("new")} type="button">
            ＋ Добавить инвестиционный продукт
          </button>
        ) : null}
      </div>
      {notice === null ? null : (
        <div className="page-message" role="status">
          {notice}
          <button aria-label="Закрыть" onClick={() => setNotice(null)} type="button">
            ×
          </button>
        </div>
      )}
      {error === null ? null : (
        <div className="page-message page-message--error" role="alert">
          {error}
          <button aria-label="Закрыть" onClick={() => setError(null)} type="button">
            ×
          </button>
        </div>
      )}
      <section aria-busy={loading} className="catalog-admin-table">
        <div aria-hidden="true" className="catalog-admin-table__head">
          <span>Организация и продукт</span>
          <span>Статус</span>
          <span>Риск</span>
          <span>Обновлён</span>
          <span />
        </div>
        {loading && products.length === 0 ? (
          <div className="table-empty">Загружаем продукты…</div>
        ) : products.length === 0 ? (
          <div className="table-empty">Инвестиционных продуктов пока нет.</div>
        ) : (
          products.map((product) => (
            <article className="catalog-admin-row" key={product.publicId}>
              <div className="catalog-admin-product" data-label="Продукт">
                <span className="catalog-admin-bank-mark">
                  {product.bank.name.slice(0, 2).toUpperCase()}
                </span>
                <span>
                  <small>{product.bank.name}</small>
                  <strong>{product.latestVersion.name}</strong>
                  <i>
                    {typeLabels[product.latestVersion.productType]} · версия{" "}
                    {product.latestVersion.versionNumber}
                  </i>
                </span>
              </div>
              <div data-label="Статус">
                <span
                  className={`catalog-admin-status catalog-admin-status--${product.latestVersion.publicationStatus}`}
                >
                  {statusLabels[product.latestVersion.publicationStatus]}
                </span>
              </div>
              <div data-label="Риск">
                {
                  { low: "Низкий", medium: "Средний", high: "Высокий" }[
                    product.latestVersion.riskLevel
                  ]
                }
              </div>
              <time data-label="Обновлён" dateTime={product.updatedAt}>
                {formatDate(product.updatedAt)}
              </time>
              <button className="secondary-button" onClick={() => setEditor(product)} type="button">
                Изменить
              </button>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
