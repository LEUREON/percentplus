"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { CrmAuthenticatedUser } from "@bank-scanner/contracts/auth";
import type {
  CrmBank,
  CrmBankLogoUpload,
  CrmListResponse
} from "@bank-scanner/contracts/crm-catalog";

import { apiRequest } from "../lib/api";
import { revealInvalidField } from "../lib/catalog-editor";
import { CrmSelect } from "./crm-select";

interface BankFormValues {
  checkedAt: string;
  description: string;
  insuranceMembership: "no" | "unknown" | "yes";
  legalName: string;
  logoUrl: string;
  name: string;
  rating: string;
  shortName: string;
  slug: string;
  status: "active" | "draft";
  websiteUrl: string;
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

function dateInputValue(value: string | null): string {
  if (value === null) return "";
  const parts = new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "Europe/Moscow",
    year: "numeric"
  }).formatToParts(new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "";

  return `${part("year")}-${part("month")}-${part("day")}`;
}

function initialValues(bank: CrmBank | null): BankFormValues {
  return {
    checkedAt: dateInputValue(bank?.checkedAt ?? null),
    description: bank?.description ?? "",
    insuranceMembership:
      bank?.isDepositInsuranceMember === true
        ? "yes"
        : bank?.isDepositInsuranceMember === false
          ? "no"
          : "unknown",
    legalName: bank?.legalName ?? "",
    logoUrl: bank?.logoUrl ?? "",
    name: bank?.name ?? "",
    rating: bank?.rating ?? "",
    shortName: bank?.shortName ?? "",
    slug: bank?.slug ?? "",
    status: bank === null || bank.status === "draft" ? "draft" : "active",
    websiteUrl: bank?.websiteUrl ?? ""
  };
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(new Date(value));
}

function pluralForm(count: number, forms: [string, string, string]): string {
  const absolute = Math.abs(count) % 100;
  const lastDigit = absolute % 10;
  return absolute > 10 && absolute < 20
    ? forms[2]
    : lastDigit === 1
      ? forms[0]
      : lastDigit >= 2 && lastDigit <= 4
        ? forms[1]
        : forms[2];
}

function pluralizeCount(count: number, forms: [string, string, string]): string {
  return `${count} ${pluralForm(count, forms)}`;
}

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Не удалось прочитать файл."));
    reader.onload = () => {
      const value = String(reader.result ?? "");
      resolve(value.includes(",") ? value.slice(value.indexOf(",") + 1) : value);
    };
    reader.readAsDataURL(file);
  });
}

function BankMark({ bank, logoUrl }: { bank: Pick<CrmBank, "name">; logoUrl: string | null }) {
  return (
    <span className="catalog-admin-bank-mark bank-admin-mark" aria-hidden="true">
      {logoUrl === null ? (
        bank.name.slice(0, 2).toUpperCase()
      ) : (
        // Bank logos are editorial content and may be hosted on different official domains.
        // eslint-disable-next-line @next/next/no-img-element
        <img alt="" src={logoUrl} />
      )}
    </span>
  );
}

function BankEditor({
  bank,
  csrfToken,
  onCancel,
  onSaved
}: {
  bank: CrmBank | null;
  csrfToken: string;
  onCancel: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const [values, setValues] = useState(() => initialValues(bank));
  const [slugTouched, setSlugTouched] = useState(bank !== null);
  const [pending, setPending] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function setField<Key extends keyof BankFormValues>(key: Key, value: BankFormValues[Key]) {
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

  async function uploadLogo(file: File | undefined) {
    if (file === undefined) return;
    if (file.type !== "image/png" && file.type !== "image/webp") {
      setError("Выберите логотип в формате PNG или WebP.");
      return;
    }
    if (file.size > 524_288) {
      setError("Размер файла логотипа не должен превышать 512 КБ.");
      return;
    }
    setUploadingLogo(true);
    setError(null);
    try {
      const uploaded = await apiRequest<CrmBankLogoUpload>(
        "/crm/bank-logos",
        {
          body: JSON.stringify({
            dataBase64: await readBase64(file),
            fileName: file.name,
            mimeType: file.type
          }),
          method: "POST"
        },
        csrfToken
      );
      setField("logoUrl", uploaded.url);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось загрузить логотип.");
    } finally {
      setUploadingLogo(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || uploadingLogo) return;
    setPending(true);
    setError(null);

    const optional = (value: string) => value.trim() || null;
    const payload = {
      checkedAt:
        values.checkedAt.length === 0
          ? null
          : new Date(`${values.checkedAt}T00:00:00+03:00`).toISOString(),
      description: optional(values.description),
      isDepositInsuranceMember:
        values.insuranceMembership === "unknown" ? null : values.insuranceMembership === "yes",
      legalName: optional(values.legalName),
      logoUrl: optional(values.logoUrl),
      name: values.name.trim(),
      shortName: optional(values.shortName),
      slug: values.slug,
      status: values.status,
      websiteUrl: optional(values.websiteUrl)
    };

    try {
      if (bank === null) {
        await apiRequest<CrmBank>(
          "/crm/banks",
          { body: JSON.stringify(payload), method: "POST" },
          csrfToken
        );
        await onSaved(
          values.status === "draft"
            ? "Черновик банка сохранён. Включите статус «Активен», когда карточка будет готова."
            : "Банк создан и доступен для новых продуктов."
        );
      } else {
        await apiRequest<CrmBank>(
          `/crm/banks/${bank.publicId}`,
          {
            body: JSON.stringify({ ...payload, revision: bank.revision }),
            method: "PATCH"
          },
          csrfToken
        );
        await onSaved("Данные банка обновлены.");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось сохранить банк.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="catalog-editor bank-editor"
      onInvalidCapture={revealInvalidField}
      onSubmit={save}
    >
      <header className="catalog-editor__header">
        <div>
          <button className="catalog-editor__back" onClick={onCancel} type="button">
            ← К банкам
          </button>
          <div className="catalog-editor__title">
            <h2>{bank === null ? "Новый банк" : values.name}</h2>
            <span>{values.status === "active" ? "Активен" : "Черновик"}</span>
          </div>
          <p>Сначала заполните название и логотип. Остальные данные можно добавить позже.</p>
        </div>
        <div className="catalog-editor__actions">
          <button className="secondary-button" disabled={pending} onClick={onCancel} type="button">
            Отмена
          </button>
          <button className="primary-button" disabled={pending || uploadingLogo} type="submit">
            {uploadingLogo ? "Загружаем логотип…" : pending ? "Сохраняем…" : "Сохранить банк"}
          </button>
        </div>
      </header>

      {error === null ? null : (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      <fieldset className="catalog-editor-fields" disabled={pending}>
        <div className="catalog-editor__grid">
          <div className="catalog-editor__main">
            <section className="catalog-form-section">
              <div className="catalog-form-section__heading">
                <span>01</span>
                <div>
                  <h3>Банк на сайте</h3>
                  <p>Название и логотип видны в списке банков, фильтрах и карточках вкладов.</p>
                </div>
              </div>
              <div className="catalog-form-fields">
                <label>
                  Название банка *
                  <input
                    maxLength={500}
                    onChange={(event) => changeName(event.target.value)}
                    required
                    value={values.name}
                  />
                </label>
                <label>
                  Короткое название
                  <input
                    maxLength={250}
                    onChange={(event) => setField("shortName", event.target.value)}
                    placeholder="Для компактных карточек"
                    value={values.shortName}
                  />
                </label>
              </div>
              <div className="catalog-form-fields">
                <label className="catalog-form-field--wide">
                  Официальный сайт
                  <input
                    onChange={(event) => setField("websiteUrl", event.target.value)}
                    placeholder="https://bank.example"
                    type="url"
                    value={values.websiteUrl}
                  />
                </label>

                <label className="bank-logo-upload catalog-form-field--wide">
                  Загрузить файл
                  <input
                    accept="image/png,image/webp"
                    disabled={uploadingLogo || pending}
                    onChange={(event) => {
                      void uploadLogo(event.target.files?.[0]);
                      event.currentTarget.value = "";
                    }}
                    type="file"
                  />
                  <span>{uploadingLogo ? "Загружаем…" : "Выбрать PNG или WebP"}</span>
                  <small>
                    PNG или WebP, до 512 КБ, от 128×128 до 2048×2048 px. Рекомендуем 512×512 px.
                  </small>
                </label>
                <details className="catalog-editor-details catalog-form-field--wide">
                  <summary>Или указать ссылку на логотип</summary>
                  <label className="catalog-form-field--wide">
                    Ссылка или путь к логотипу
                    <input
                      onChange={(event) => setField("logoUrl", event.target.value)}
                      placeholder="/banks/logo.svg или https://bank.ru/logo.svg"
                      type="text"
                      value={values.logoUrl}
                    />
                    <small>
                      Рекомендуемый размер: 512×512 px. Допустимо 128–2048 px, PNG или WebP, до 512
                      КБ.
                    </small>
                  </label>
                </details>
              </div>
            </section>

            <details className="catalog-form-section catalog-editor-details">
              <summary>Реквизиты, страхование и служебные поля — необязательно</summary>
              <div className="catalog-form-section__heading">
                <span>02</span>
                <div>
                  <h3>Реквизиты и надёжность</h3>
                  <p>
                    Необязательные реквизиты. БИК и ИНН нужны для внутреннего учёта, а не для
                    заполнения карточки вклада.
                  </p>
                </div>
              </div>
              <div className="catalog-form-fields catalog-form-fields--four">
                <label className="catalog-form-field--technical">
                  Адрес в каталоге
                  <input
                    onChange={(event) => {
                      setSlugTouched(true);
                      setField("slug", event.target.value.toLowerCase());
                    }}
                    pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                    required
                    value={values.slug}
                  />
                </label>
                <label className="catalog-form-field--wide">
                  Описание для поисковых систем
                  <textarea
                    maxLength={10000}
                    onChange={(event) => setField("description", event.target.value)}
                    rows={4}
                    value={values.description}
                  />
                </label>
                <label className="catalog-form-field--wide">
                  Юридическое наименование
                  <input
                    maxLength={500}
                    onChange={(event) => setField("legalName", event.target.value)}
                    value={values.legalName}
                  />
                </label>
                
                
                
                <label>
                  Участник страхования вкладов
                  <CrmSelect
                    block
                    onChange={(event) =>
                      setField(
                        "insuranceMembership",
                        event.target.value as BankFormValues["insuranceMembership"]
                      )
                    }
                    value={values.insuranceMembership}
                  >
                    <option value="yes">Да</option>
                    <option value="no">Нет</option>
                    <option value="unknown">Не проверено</option>
                  </CrmSelect>
                </label>
              </div>
            </details>
          </div>

          <aside className="catalog-editor__aside">
            <section>
              <h3>Публикация</h3>
              <label>
                Статус банка
                <CrmSelect
                  block
                  onChange={(event) =>
                    setField("status", event.target.value as BankFormValues["status"])
                  }
                  value={values.status}
                >
                  <option value="active">Активен</option>
                  <option value="draft">Черновик</option>
                </CrmSelect>
                <small>
                  Черновик скрыт с сайта. Активный банк доступен для публикации вкладов.
                </small>
              </label>
              <label>
                Дата проверки данных
                <input
                  onChange={(event) => setField("checkedAt", event.target.value)}
                  type="date"
                  value={values.checkedAt}
                />
                <small>Меняйте дату только после сверки с официальными источниками.</small>
              </label>
            </section>

            <section className="bank-logo-preview">
              <h3>Карточка банка</h3>
              <div>
                <BankMark bank={{ name: values.name || "Банк" }} logoUrl={values.logoUrl || null} />
                <span>
                  <strong>{values.shortName || values.name || "Название банка"}</strong>
                  <small>
                    Рейтинг на сайте рассчитывается из опубликованных отзывов, вручную не задаётся.
                  </small>
                </span>
              </div>
            </section>

            {bank === null ? null : (
              <section>
                <h3>Связанные продукты</h3>
                <div className="bank-product-counts">
                  <span>
                    <strong>{bank.depositProductCount}</strong>
                    <small>
                      {pluralForm(bank.depositProductCount, ["вклад", "вклада", "вкладов"])}
                    </small>
                  </span>
                  
                </div>
              </section>
            )}
          </aside>
        </div>
      </fieldset>
    </form>
  );
}

export function BanksWorkspace({
  csrfToken,
  currentUser
}: {
  csrfToken: string;
  currentUser: CrmAuthenticatedUser;
}) {
  const [banks, setBanks] = useState<CrmBank[]>([]);
  const [editor, setEditor] = useState<CrmBank | "new" | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [currentTab, setCurrentTab] = useState<"active" | "archived">("active");
  const [pendingRestoreId, setPendingRestoreId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [pendingArchiveId, setPendingArchiveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const canWrite = currentUser.permissions.includes("catalog.bank.write");

  async function loadBanks() {
    setLoading(true);
    try {
      const page = await apiRequest<CrmListResponse<CrmBank>>("/crm/banks");
      setBanks(page.items);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось загрузить банки.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void apiRequest<CrmListResponse<CrmBank>>(currentTab === "active" ? "/crm/banks" : "/crm/banks/archived")
      .then((page) => {
        if (!cancelled) setBanks(page.items);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : "Не удалось загрузить банки.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentTab]);

  const filteredBanks = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("ru-RU");
    if (normalized.length === 0) return banks;

    return banks.filter((bank) =>
      [bank.name, bank.shortName, bank.legalName]
        .filter((value): value is string => value !== null)
        .some((value) => value.toLocaleLowerCase("ru-RU").includes(normalized))
    );
  }, [banks, query]);

  
  const handleExportBanks = async () => {
    try {
      const res = await apiRequest("/crm/banks-sync/export", { method: "GET" }, csrfToken);
      const blob = new Blob([JSON.stringify(res, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "banks.json";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError("Ошибка экспорта: " + err.message);
    }
  };

  const handleImportBanks = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json";
    input.onchange = async (e: any) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        const res = await apiRequest("/crm/banks-sync/import", {
          method: "POST",
          body: JSON.stringify(data)
        }, csrfToken) as any;
        setNotice(`Импорт завершен! Создано: ${res.createdCount}, Обновлено: ${res.updatedCount}`);
        await loadBanks(); // refresh list
      } catch (err: any) {
        setError("Ошибка импорта: " + err.message);
      }
    };
    input.click();
  };

  const summary = useMemo(
    () => ({
      active: banks.filter((bank) => bank.status === "active").length,
      deposits: banks.reduce((total, bank) => total + bank.depositProductCount, 0),
      drafts: banks.filter((bank) => bank.status === "draft").length
    }),
    [banks]
  );

  function showEditor(bank: CrmBank | "new") {
    setEditor(bank);
    window.requestAnimationFrame(() => window.scrollTo({ behavior: "smooth", top: 0 }));
  }

  
  async function restoreBank(bank: CrmBank) {
    if (pendingRestoreId !== null) return;
    setPendingRestoreId(bank.publicId);
    setError(null);
    try {
      await apiRequest(
        `/crm/banks/${bank.publicId}/restore`,
        { body: JSON.stringify({ revision: bank.revision }), method: "POST" },
        csrfToken
      );
      setNotice(`Банк «${bank.name}» восстановлен.`);
      setBanks((current) => current.filter((b) => b.publicId !== bank.publicId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось восстановить банк.");
    } finally {
      setPendingRestoreId(null);
    }
  }

  async function hardDeleteBank(bank: CrmBank) {
    if (!window.confirm(`Вы уверены, что хотите навсегда удалить банк «${bank.name}»? Это действие нельзя отменить!`)) return;
    if (pendingDeleteId !== null) return;
    setPendingDeleteId(bank.publicId);
    setError(null);
    try {
      await apiRequest(
        `/crm/banks/${bank.publicId}`,
        { body: JSON.stringify({ revision: bank.revision }), method: "DELETE" },
        csrfToken
      );
      setNotice(`Банк «${bank.name}» удалён навсегда.`);
      setBanks((current) => current.filter((b) => b.publicId !== bank.publicId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось удалить банк.");
    } finally {
      setPendingDeleteId(null);
    }
  }

  async function archiveBank(bank: CrmBank) {
    const productCount = bank.depositProductCount;
    if (productCount > 0) {
      setError("Сначала архивируйте все вклады и инвестиционные продукты этого банка.");
      return;
    }
    if (!window.confirm(`Архивировать банк «${bank.name}»?`)) return;

    setPendingArchiveId(bank.publicId);
    setError(null);
    try {
      await apiRequest<CrmBank>(
        `/crm/banks/${bank.publicId}/archive`,
        { body: JSON.stringify({ revision: bank.revision }), method: "POST" },
        csrfToken
      );
      setNotice("Банк архивирован.");
      await loadBanks();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось архивировать банк.");
    } finally {
      setPendingArchiveId(null);
    }
  }

  if (editor !== null) {
    return (
      <div className="crm-content catalog-admin-content" style={{ padding: '32px 40px', background: '#f9fafb', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <BankEditor
          bank={editor === "new" ? null : editor}
          csrfToken={csrfToken}
          onCancel={() => setEditor(null)}
          onSaved={async (message) => {
            setEditor(null);
            setNotice(message);
            await loadBanks();
          }}
        />
      </div>
    );
  }

  return (
    <div className="crm-content catalog-admin-content" style={{ padding: '32px 40px', background: '#f9fafb', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      
      {/* ── HEADER & SEARCH ── */}
      <div style={{ background: '#fff', borderRadius: '24px', padding: '24px 32px', boxShadow: '0 4px 20px rgba(0,0,0,0.03)', display: 'flex', flexDirection: 'column', gap: '24px', marginBottom: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h1 style={{ fontSize: '28px', fontWeight: 700, color: '#111', margin: '0 0 8px 0', letterSpacing: '-0.02em' }}>Банки</h1>
            <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '14px', color: '#16a34a', fontWeight: 500 }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#16a34a' }} />
                {summary.active} опубликовано
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '14px', color: '#f59e0b', fontWeight: 500 }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#f59e0b' }} />
                {summary.drafts} черновиков
              </span>
            </div>
          </div>
          
          <div style={{ display: 'flex', gap: '12px' }}>
            {canWrite && (
              <button
                className="secondary-button"
                onClick={handleExportBanks}
                type="button"
                style={{ padding: '10px 16px', borderRadius: '12px', background: '#f3f4f6', border: 'none', fontWeight: 500, display: 'flex', gap: '8px', alignItems: 'center' }}
              >
                Экспорт
              </button>
            )}
            {canWrite && (
              <button
                className="secondary-button"
                onClick={handleImportBanks}
                type="button"
                style={{ padding: '10px 16px', borderRadius: '12px', background: '#f3f4f6', border: 'none', fontWeight: 500, display: 'flex', gap: '8px', alignItems: 'center' }}
              >
                Импорт
              </button>
            )}
            {canWrite && (
              <button
                className="primary-button"
                onClick={() => showEditor("new")}
                type="button"
                style={{ padding: '10px 24px', borderRadius: '12px', fontWeight: 600, display: 'flex', gap: '8px', alignItems: 'center', boxShadow: '0 4px 12px rgba(22, 163, 74, 0.2)' }}
              >
                <span style={{ fontSize: '18px' }}>＋</span> Добавить банк
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: '8px', background: '#f3f4f6', padding: '4px', borderRadius: '12px' }}>
            <button
              onClick={() => setCurrentTab('active')}
              style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: currentTab === 'active' ? '#fff' : 'transparent', color: currentTab === 'active' ? '#111' : '#6b7280', fontWeight: currentTab === 'active' ? 600 : 500, boxShadow: currentTab === 'active' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none', cursor: 'pointer', transition: 'all 0.2s' }}
            >
              Активные
            </button>
            <button
              onClick={() => setCurrentTab('archived')}
              style={{ padding: '8px 16px', borderRadius: '8px', border: 'none', background: currentTab === 'archived' ? '#fff' : 'transparent', color: currentTab === 'archived' ? '#111' : '#6b7280', fontWeight: currentTab === 'archived' ? 600 : 500, boxShadow: currentTab === 'archived' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none', cursor: 'pointer', transition: 'all 0.2s' }}
            >
              Архив
            </button>
          </div>

          <label style={{ flexGrow: 1, position: 'relative', minWidth: '300px' }}>
            <span aria-hidden="true" style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: '#9ca3af', fontSize: '20px' }}>⌕</span>
            <input
              aria-label="Поиск банков"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Название"
              type="search"
              value={query}
              style={{ width: '100%', padding: '14px 16px 14px 46px', borderRadius: '12px', border: '1px solid #e5e7eb', fontSize: '15px', outline: 'none', background: '#f9fafb', transition: 'all 0.2s' }}
              onFocus={(e) => { e.currentTarget.style.background = '#fff'; e.currentTarget.style.borderColor = '#16a34a'; e.currentTarget.style.boxShadow = '0 0 0 4px rgba(22, 163, 74, 0.1)'; }}
              onBlur={(e) => { e.currentTarget.style.background = '#f9fafb'; e.currentTarget.style.borderColor = '#e5e7eb'; e.currentTarget.style.boxShadow = 'none'; }}
            />
          </label>
        </div>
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

      <section aria-busy={loading} className="catalog-admin-table bank-admin-table">
        <div aria-hidden="true" className="catalog-admin-table__head bank-admin-table__head">
          <span>Банк</span>
                    <span>Продукты</span>
          <span>Статус</span>
          <span>Обновлён</span>
          <span />
        </div>
        {loading && banks.length === 0 ? (
          <div className="table-empty">Загружаем банки…</div>
        ) : filteredBanks.length === 0 ? (
          <div className="table-empty">
            {banks.length === 0 ? "Банков пока нет. Добавьте первый банк." : "Банки не найдены."}
          </div>
        ) : (
          filteredBanks.map((bank) => {
            const productCount = bank.depositProductCount;
            return (
              <article className="catalog-admin-row bank-admin-row" key={bank.publicId}>
                <div className="catalog-admin-product" data-label="Банк">
                  <BankMark bank={bank} logoUrl={bank.logoUrl} />
                  <span>
                    <small>
                      {bank.legalName ?? bank.shortName ?? "Юридическое имя не указано"}
                    </small>
                    <strong>{bank.name}</strong>
                    <i>
                      {bank.rating === null ? "Без рейтинга" : `★ ${bank.rating}`} · {bank.slug}
                    </i>
                  </span>
                </div>
                
                <div className="bank-admin-products" data-label="Продукты">
                  <strong>{productCount}</strong>
                  <small>продуктов</small>
                </div>
                <div data-label="Статус">
                  <span className={`catalog-admin-status catalog-admin-status--${bank.status}`}>
                    {currentTab === "archived" ? "В архиве" : bank.status === "active" ? "Активен" : "Черновик"}
                  </span>
                </div>
                <time data-label="Обновлён" dateTime={bank.updatedAt}>
                  {formatDate(bank.updatedAt)}
                </time>
                <div className="bank-admin-actions">
                  {currentTab === "active" ? (
                    <>
                      <button
                        className="secondary-button"
                        disabled={!canWrite}
                        onClick={() => showEditor(bank)}
                        type="button"
                      >
                        Изменить
                      </button>
                      {canWrite ? (
                        <button
                          aria-label={`Архивировать банк ${bank.name}`}
                          className="bank-archive-button"
                          disabled={productCount > 0 || pendingArchiveId === bank.publicId}
                          onClick={() => void archiveBank(bank)}
                          title={
                            productCount > 0
                              ? "Сначала архивируйте связанные продукты"
                              : "Архивировать банк"
                          }
                          type="button"
                        >
                          ×
                        </button>
                      ) : null}
                    </>
                  ) : (
                    <>
                      {canWrite ? (
                        <>
                          <button
                            className="secondary-button"
                            disabled={pendingRestoreId === bank.publicId}
                            onClick={() => void restoreBank(bank)}
                            type="button"
                          >
                            Восстановить
                          </button>
                          <button
                            aria-label={`Удалить банк ${bank.name}`}
                            className="bank-archive-button"
                            disabled={productCount > 0 || pendingDeleteId === bank.publicId}
                            onClick={() => void hardDeleteBank(bank)}
                            title={
                              productCount > 0
                                ? "Сначала удалите связанные продукты"
                                : "Удалить навсегда"
                            }
                            type="button"
                            style={{ color: '#ef4444', borderColor: '#fee2e2', background: '#fef2f2' }}
                          >
                            ×
                          </button>
                        </>
                      ) : null}
                    </>
                  )}
                </div>
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
