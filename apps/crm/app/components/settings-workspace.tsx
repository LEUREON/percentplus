"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type {
  SiteAdPlacementId,
  SiteFeaturesSettings,
  SitePageSeoSettings,
  SiteSeoPageKey,
  SiteSettings
} from "@bank-scanner/contracts/site-settings";

import { apiRequest } from "../lib/api";
import { CrmSelect } from "./crm-select";

function normalizeFeatures(features?: Partial<SiteFeaturesSettings> | null): SiteFeaturesSettings {
  return {
    loginEnabled: Boolean(features?.loginEnabled ?? true),
    consultationEnabled: Boolean(features?.consultationEnabled ?? true),
    cbrKeyRateOverride:
      features?.cbrKeyRateOverride !== undefined &&
      features?.cbrKeyRateOverride !== null &&
      (features.cbrKeyRateOverride as unknown) !== ""
        ? Number(features.cbrKeyRateOverride)
        : null,
    depositTaxFreeLimitOverride:
      features?.depositTaxFreeLimitOverride !== undefined &&
      features?.depositTaxFreeLimitOverride !== null &&
      (features.depositTaxFreeLimitOverride as unknown) !== ""
        ? Number(features.depositTaxFreeLimitOverride)
        : null
  };
}

type SettingsTab = "advertising" | "ai" | "analytics" | "features" | "seo";

const pageLabels: Record<SiteSeoPageKey, string> = {
  banks: "Банки",
  consultation: "Консультации",
  deposits: "Вклады",
  rates: "Курсы валют"
};

const pageKeys: SiteSeoPageKey[] = ["deposits", "banks", "rates", "consultation"];

const placementLabels: Record<SiteAdPlacementId, string> = {
  bank_profile: "Страница банка",
  catalog_inline: "Между карточками вкладов",
  catalog_top: "Над каталогом вкладов",
  rates: "Страница курсов"
};

const placementKeys: SiteAdPlacementId[] = [
  "catalog_top",
  "catalog_inline",
  "bank_profile",
  "rates"
];

function Toggle({
  checked,
  description,
  label,
  onChange
}: {
  checked: boolean;
  description: string;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="settings-toggle">
      <span>
        <strong>{label}</strong>
        <small>{description}</small>
      </span>
      <input
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        type="checkbox"
      />
      <i aria-hidden="true" />
    </label>
  );
}

function Field({ children, hint, label }: { children: ReactNode; hint?: string; label: string }) {
  return (
    <label className="settings-field">
      <span>{label}</span>
      {children}
      {hint === undefined ? null : <small>{hint}</small>}
    </label>
  );
}

function SettingsStatus({ enabled, label, url }: { enabled: boolean; label: string; url: string }) {
  return (
    <div className="settings-status">
      <span
        aria-hidden="true"
        className={enabled ? "settings-status__ok" : "settings-status__off"}
      />
      <span>
        <strong>{label}</strong>
        <small>{enabled ? "Доступно" : "Выключено"}</small>
      </span>
      <a href={url} rel="noreferrer" target="_blank">
        Открыть
      </a>
    </div>
  );
}

function LoadingSettings() {
  return (
    <div className="settings-loading" role="status">
      Загружаем настройки сайта…
    </div>
  );
}

export function SettingsWorkspace({ csrfToken }: { csrfToken: string }) {
  const [activeTab, setActiveTab] = useState<SettingsTab>("seo");
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void apiRequest<SiteSettings>("/crm/site-settings")
      .then((response) => {
        if (cancelled) return;
        const normalized: SiteSettings = {
          ...response,
          features: normalizeFeatures(response.features)
        };
        setSettings(normalized);
        setSavedSnapshot(JSON.stringify(normalized));
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : "Не удалось загрузить настройки.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const dirty = settings !== null && JSON.stringify(settings) !== savedSnapshot;

  function updateSeo<Key extends keyof SiteSettings["seo"]>(
    key: Key,
    value: SiteSettings["seo"][Key]
  ) {
    setSettings((current) =>
      current === null ? current : { ...current, seo: { ...current.seo, [key]: value } }
    );
    setNotice(null);
  }

  function updatePage<Key extends keyof SitePageSeoSettings>(
    pageKey: SiteSeoPageKey,
    key: Key,
    value: SitePageSeoSettings[Key]
  ) {
    setSettings((current) =>
      current === null
        ? current
        : {
            ...current,
            seo: {
              ...current.seo,
              pages: {
                ...current.seo.pages,
                [pageKey]: { ...current.seo.pages[pageKey], [key]: value }
              }
            }
          }
    );
    setNotice(null);
  }

  function updateAi<Key extends keyof SiteSettings["aiAccess"]>(
    key: Key,
    value: SiteSettings["aiAccess"][Key]
  ) {
    setSettings((current) =>
      current === null ? current : { ...current, aiAccess: { ...current.aiAccess, [key]: value } }
    );
    setNotice(null);
  }

  function updateFeatures<Key extends keyof SiteSettings["features"]>(
    key: Key,
    value: SiteSettings["features"][Key]
  ) {
    setSettings((current) =>
      current === null
        ? current
        : {
            ...current,
            features: {
              ...normalizeFeatures(current.features),
              [key]: value
            }
          }
    );
    setNotice(null);
  }

  function updateAdvertising<Key extends keyof SiteSettings["advertising"]>(
    key: Key,
    value: SiteSettings["advertising"][Key]
  ) {
    setSettings((current) =>
      current === null
        ? current
        : { ...current, advertising: { ...current.advertising, [key]: value } }
    );
    setNotice(null);
  }

  function updatePlacement(
    placementId: SiteAdPlacementId,
    key:
      | "description"
      | "embedCode"
      | "enabled"
      | "imageUrl"
      | "label"
      | "renderMode"
      | "targetUrl"
      | "title",
    value: boolean | string
  ) {
    setSettings((current) =>
      current === null
        ? current
        : {
            ...current,
            advertising: {
              ...current.advertising,
              placements: {
                ...current.advertising.placements,
                [placementId]: {
                  ...current.advertising.placements[placementId],
                  [key]: value
                }
              }
            }
          }
    );
    setNotice(null);
  }

  function updateAnalytics<Key extends keyof SiteSettings["analytics"]>(
    key: Key,
    value: SiteSettings["analytics"][Key]
  ) {
    setSettings((current) =>
      current === null ? current : { ...current, analytics: { ...current.analytics, [key]: value } }
    );
    setNotice(null);
  }

  async function save() {
    if (settings === null || !dirty) return;
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      const response = await apiRequest<SiteSettings>(
        "/crm/site-settings",
        {
          body: JSON.stringify({
            advertising: settings.advertising,
            aiAccess: settings.aiAccess,
            analytics: settings.analytics,
            features: normalizeFeatures(settings.features),
            revision: settings.revision,
            seo: settings.seo
          }),
          method: "PATCH"
        },
        csrfToken
      );
      const normalized: SiteSettings = {
        ...response,
        features: normalizeFeatures(response.features)
      };
      setSettings(normalized);
      setSavedSnapshot(JSON.stringify(normalized));
      setNotice("Настройки сохранены и применены к публичному сайту.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось сохранить настройки.");
    } finally {
      setPending(false);
    }
  }

  if (settings === null) {
    return (
      <div className="crm-content settings-workspace">
        {error === null ? (
          <LoadingSettings />
        ) : (
          <div className="page-message page-message--error">{error}</div>
        )}
      </div>
    );
  }

  const siteUrl = settings.seo.siteUrl.replace(/\/$/, "");

  return (
    <div className="crm-content settings-workspace" style={{ padding: "32px 40px", background: "#f9fafb", minHeight: "100vh", display: "flex", flexDirection: "column", gap: "24px" }}>
      <div style={{ background: '#fff', borderRadius: '24px', padding: '24px 32px', boxShadow: '0 4px 20px rgba(0,0,0,0.03)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: '28px', fontWeight: 700, color: '#111', margin: '0 0 8px 0', letterSpacing: '-0.02em' }}>Настройки сайта</h1>
          <p style={{ margin: 0, color: '#6b7280', fontSize: '15px' }}>Управление SEO, доступом для ИИ, рекламой и счётчиками.</p>
        </div>
        <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
          <span style={{ fontSize: '14px', fontWeight: 500, color: dirty ? '#f59e0b' : '#16a34a', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: dirty ? '#f59e0b' : '#16a34a' }} />
            {dirty ? "Есть несохранённые изменения" : "Все изменения сохранены"}
          </span>
          <button
            className="primary-button"
            disabled={!dirty || pending}
            onClick={() => void save()}
            type="button"
            style={{ padding: '10px 24px', borderRadius: '12px', fontWeight: 600, boxShadow: dirty ? '0 4px 12px rgba(22, 163, 74, 0.2)' : 'none' }}
          >
            {pending ? "Сохраняем…" : "Сохранить изменения"}
          </button>
        </div>
      </div>

      <div aria-label="Разделы настроек" className="settings-tabs" role="tablist">
        {(
          [
            ["features", "Функции"],
            ["seo", "SEO"],
            ["ai", "Доступ для ИИ"],
            ["advertising", "Реклама"],
            ["analytics", "Счётчики"]
          ] as const
        ).map(([key, label]) => (
          <button
            aria-selected={activeTab === key}
            className={activeTab === key ? "settings-tabs__active" : undefined}
            key={key}
            onClick={() => setActiveTab(key)}
            role="tab"
            type="button"
          >
            {label}
          </button>
        ))}
      </div>

      {error === null ? null : <div className="page-message page-message--error">{error}</div>}
      {notice === null ? null : <div className="page-message">{notice}</div>}

      <div className="settings-layout">
        <div className="settings-main">
          {activeTab === "features" ? (
            <section className="settings-panel">
              <header>
                <h3>Основные функции сайта</h3>
                <p>Управление доступностью разделов для пользователей на сайте.</p>
              </header>
              <div className="settings-toggle-list">
                <Toggle
                  checked={settings.features?.loginEnabled ?? true}
                  description="Разрешить пользователям входить в личный кабинет на сайте."
                  label="Вход на сайт"
                  onChange={(value) => updateFeatures("loginEnabled", value)}
                />
                <Toggle
                  checked={settings.features?.consultationEnabled ?? true}
                  description="Отображать пункты меню и кнопки для записи на финансовую консультацию."
                  label="Консультация"
                  onChange={(value) => updateFeatures("consultationEnabled", value)}
                />
              </div>
              <div style={{ marginTop: "24px", paddingTop: "20px", borderTop: "1px solid #e5e7eb", display: "grid", gap: "20px" }}>
                <Field
                  label="Ручная корректировка ключевой ставки ЦБ РФ, %"
                  hint="Оставьте пустым, чтобы ставка автоматически загружалась с сайта ЦБ РФ (сейчас 14%)."
                >
                  <input
                    style={{ maxWidth: "280px" }}
                    type="text"
                    inputMode="decimal"
                    placeholder="Автоматически (14%)"
                    value={settings.features?.cbrKeyRateOverride ?? ""}
                    onChange={(event) => {
                      const raw = event.target.value.trim().replace(",", ".");
                      if (raw === "") {
                        updateFeatures("cbrKeyRateOverride", null);
                      } else {
                        const num = Number(raw);
                        if (Number.isFinite(num) && num >= 0 && num <= 100) {
                          updateFeatures("cbrKeyRateOverride", num);
                        }
                      }
                    }}
                  />
                </Field>

                <Field
                  label="Необлагаемый доход по вкладам (лимит), ₽"
                  hint="Оставьте пустым для автоматического расчёта по ставке ЦБ РФ (макс. ставка ЦБ × 1 000 000 ₽). Например: 210 000"
                >
                  <input
                    style={{ maxWidth: "280px" }}
                    type="text"
                    inputMode="numeric"
                    placeholder="Автоматически по ставке ЦБ"
                    value={
                      settings.features?.depositTaxFreeLimitOverride !== null &&
                      settings.features?.depositTaxFreeLimitOverride !== undefined
                        ? settings.features.depositTaxFreeLimitOverride
                        : ""
                    }
                    onChange={(event) => {
                      const raw = event.target.value.trim().replace(/\s+/g, "").replace(",", ".");
                      if (raw === "") {
                        updateFeatures("depositTaxFreeLimitOverride", null);
                      } else {
                        const num = Number(raw);
                        if (Number.isFinite(num) && num >= 0) {
                          updateFeatures("depositTaxFreeLimitOverride", Math.round(num));
                        }
                      }
                    }}
                  />
                </Field>
              </div>
            </section>
          ) : activeTab === "seo" ? (
            <>
              <section className="settings-panel">
                <header>
                  <h3>Основные данные</h3>
                  <p>Используются в заголовках страниц, сниппетах и социальных сетях.</p>
                </header>
                <div className="settings-form-grid">
                  <Field label="Название сайта">
                    <input
                      maxLength={100}
                      onChange={(event) => updateSeo("siteName", event.target.value)}
                      value={settings.seo.siteName}
                    />
                  </Field>
                  <Field hint="После публикации укажите основной HTTPS-домен." label="Адрес сайта">
                    <input
                      maxLength={2_000}
                      onChange={(event) => updateSeo("siteUrl", event.target.value)}
                      type="url"
                      value={settings.seo.siteUrl}
                    />
                  </Field>
                  <Field hint="%s будет заменено названием страницы." label="Шаблон заголовка">
                    <input
                      maxLength={160}
                      onChange={(event) => updateSeo("titleTemplate", event.target.value)}
                      value={settings.seo.titleTemplate}
                    />
                  </Field>
                  <Field label="OG-изображение по умолчанию">
                    <input
                      maxLength={2_000}
                      onChange={(event) => updateSeo("defaultOgImageUrl", event.target.value)}
                      placeholder="/og-default.jpg или https://…"
                      value={settings.seo.defaultOgImageUrl}
                    />
                  </Field>
                  <Field label="Описание по умолчанию">
                    <textarea
                      maxLength={320}
                      onChange={(event) => updateSeo("defaultDescription", event.target.value)}
                      rows={3}
                      value={settings.seo.defaultDescription}
                    />
                  </Field>
                  <div className="settings-verification-fields">
                    <Field label="Google verification">
                      <input
                        maxLength={256}
                        onChange={(event) =>
                          updateSeo("googleSiteVerification", event.target.value)
                        }
                        placeholder="Только токен"
                        value={settings.seo.googleSiteVerification}
                      />
                    </Field>
                    <Field label="Яндекс Вебмастер verification">
                      <input
                        maxLength={256}
                        onChange={(event) =>
                          updateSeo("yandexSiteVerification", event.target.value)
                        }
                        placeholder="Только токен"
                        value={settings.seo.yandexSiteVerification}
                      />
                    </Field>
                  </div>
                </div>
                <Toggle
                  checked={settings.seo.indexSite}
                  description="Глобально разрешить индексацию публичных страниц."
                  label="Индексация сайта"
                  onChange={(value) => updateSeo("indexSite", value)}
                />
              </section>

              <section className="settings-panel">
                <header>
                  <h3>Страницы</h3>
                  <p>Отдельные title, description, ключевые фразы и канонические пути.</p>
                </header>
                <div className="seo-page-list">
                  {pageKeys.map((pageKey) => {
                    const page = settings.seo.pages[pageKey];
                    return (
                      <details className="seo-page" key={pageKey} open={pageKey === "deposits"}>
                        <summary>
                          <span>
                            <strong>{pageLabels[pageKey]}</strong>
                            <small>{page.path}</small>
                          </span>
                          <span className={page.noIndex ? "seo-page__noindex" : "seo-page__index"}>
                            {page.noIndex ? "noindex" : "index"}
                          </span>
                        </summary>
                        <div className="seo-page__fields">
                          <Field label="Заголовок">
                            <input
                              maxLength={120}
                              onChange={(event) => updatePage(pageKey, "title", event.target.value)}
                              value={page.title}
                            />
                          </Field>
                          <Field label="Путь">
                            <input
                              maxLength={120}
                              onChange={(event) => updatePage(pageKey, "path", event.target.value)}
                              value={page.path}
                            />
                          </Field>
                          <Field label="Описание">
                            <textarea
                              maxLength={320}
                              onChange={(event) =>
                                updatePage(pageKey, "description", event.target.value)
                              }
                              rows={3}
                              value={page.description}
                            />
                          </Field>
                          <Field hint="Через запятую." label="Ключевые фразы">
                            <textarea
                              onChange={(event) =>
                                updatePage(
                                  pageKey,
                                  "keywords",
                                  event.target.value
                                    .split(",")
                                    .map((item) => item.trim())
                                    .filter(Boolean)
                                )
                              }
                              rows={5}
                              value={page.keywords.join(", ")}
                            />
                          </Field>
                          <Toggle
                            checked={page.noIndex}
                            description="Страница останется доступной по ссылке, но получит noindex."
                            label="Скрыть страницу из поиска"
                            onChange={(value) => updatePage(pageKey, "noIndex", value)}
                          />
                        </div>
                      </details>
                    );
                  })}
                </div>
              </section>
            </>
          ) : null}

          {activeTab === "ai" ? (
            <section className="settings-panel settings-panel--single">
              <header>
                <h3>Доступ для нейросетей</h3>
                <p>Управляйте обходом сайта и публикуйте понятные машиночитаемые данные.</p>
              </header>
              <Field label="Краткое описание агрегатора">
                <textarea
                  maxLength={800}
                  onChange={(event) => updateAi("summary", event.target.value)}
                  rows={4}
                  value={settings.aiAccess.summary}
                />
              </Field>
              <div className="settings-toggle-list">
                <Toggle
                  checked={settings.aiAccess.allowOaiSearchBot}
                  description="Разрешить обнаружение страниц для поиска и ссылок в ответах ChatGPT."
                  label="OAI-SearchBot"
                  onChange={(value) => updateAi("allowOaiSearchBot", value)}
                />
                <Toggle
                  checked={settings.aiAccess.allowChatGptUser}
                  description="Разрешить загрузку страниц по прямому запросу пользователя ChatGPT."
                  label="ChatGPT-User"
                  onChange={(value) => updateAi("allowChatGptUser", value)}
                />
                <Toggle
                  checked={settings.aiAccess.allowGptBot}
                  description="Отдельное разрешение на использование публичного контента для обучения."
                  label="GPTBot"
                  onChange={(value) => updateAi("allowGptBot", value)}
                />
                <Toggle
                  checked={settings.aiAccess.allowOaiAdsBot}
                  description="Разрешить проверку рекламных посадочных страниц OpenAI."
                  label="OAI-AdsBot"
                  onChange={(value) => updateAi("allowOaiAdsBot", value)}
                />
                <Toggle
                  checked={settings.aiAccess.allowGoogleExtended}
                  description="Разрешить доступ для Google Gemini (Google-Extended)."
                  label="Google-Extended"
                  onChange={(value) => updateAi("allowGoogleExtended", value)}
                />
                <Toggle
                  checked={settings.aiAccess.allowClaudeBot}
                  description="Разрешить сбор данных для обучения Claude (ClaudeBot)."
                  label="ClaudeBot"
                  onChange={(value) => updateAi("allowClaudeBot", value)}
                />
                <Toggle
                  checked={settings.aiAccess.allowClaudeWeb}
                  description="Разрешить загрузку по прямому запросу пользователя в Claude."
                  label="Claude-Web"
                  onChange={(value) => updateAi("allowClaudeWeb", value)}
                />
                <Toggle
                  checked={settings.aiAccess.allowAnthropicAi}
                  description="Разрешить сканирование базовым агентом Anthropic."
                  label="anthropic-ai"
                  onChange={(value) => updateAi("allowAnthropicAi", value)}
                />
                <Toggle
                  checked={settings.aiAccess.allowPerplexityBot}
                  description="Разрешить сканирование ботом Perplexity."
                  label="PerplexityBot"
                  onChange={(value) => updateAi("allowPerplexityBot", value)}
                />
                <Toggle
                  checked={settings.aiAccess.allowOtherBots}
                  description="Оставить публичные страницы доступными другим поисковым и AI-ботам."
                  label="Другие роботы"
                  onChange={(value) => updateAi("allowOtherBots", value)}
                />
                <Toggle
                  checked={settings.aiAccess.llmsTxtEnabled}
                  description="Публиковать краткую карту сайта в /llms.txt."
                  label="llms.txt"
                  onChange={(value) => updateAi("llmsTxtEnabled", value)}
                />
                <Toggle
                  checked={settings.aiAccess.publicApiEnabled}
                  description="Открыть документированный JSON API банков и вкладов только для чтения."
                  label="Открытый API"
                  onChange={(value) => updateAi("publicApiEnabled", value)}
                />
              </div>
              <div className="settings-endpoints">
                <h4>Машиночитаемые адреса</h4>
                {[
                  "/llms.txt",
                  "/sitemap.xml",
                  "/api/open/openapi.json",
                  "/api/open/deposits",
                  "/api/open/banks"
                ].map((path) => (
                  <div key={path}>
                    <code>{`${siteUrl}${path}`}</code>
                    <button
                      onClick={() => void navigator.clipboard.writeText(`${siteUrl}${path}`)}
                      type="button"
                    >
                      Копировать
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {activeTab === "advertising" ? (
            <section className="settings-panel settings-panel--single">
              <header>
                <h3>Рекламные блоки</h3>
                <p>Нативные промоблоки или стандартный код рекламной сети с отдельной пометкой.</p>
              </header>
              <div className="settings-inline-row">
                <Toggle
                  checked={settings.advertising.enabled}
                  description="Показывать включённые рекламные места на сайте."
                  label="Реклама на сайте"
                  onChange={(value) => updateAdvertising("enabled", value)}
                />
                <Field label="Пометка по умолчанию">
                  <input
                    maxLength={40}
                    onChange={(event) => updateAdvertising("disclosureLabel", event.target.value)}
                    value={settings.advertising.disclosureLabel}
                  />
                </Field>
              </div>
              <div className="ad-placement-list">
                {placementKeys.map((placementId) => {
                  const placement = settings.advertising.placements[placementId];
                  return (
                    <details className="ad-placement" key={placementId}>
                      <summary>
                        <span>
                          <strong>{placementLabels[placementId]}</strong>
                          <small>
                            {placement.renderMode === "embed"
                              ? placement.embedCode
                                ? "Код рекламной сети добавлен"
                                : "Код не заполнен"
                              : placement.title || "Контент не заполнен"}
                          </small>
                        </span>
                        <span
                          className={placement.enabled ? "ad-placement__on" : "ad-placement__off"}
                        >
                          {placement.enabled ? "Включён" : "Выключен"}
                        </span>
                      </summary>
                      <div className="ad-placement__form">
                        <Toggle
                          checked={placement.enabled}
                          description="Показывать блок в этом месте."
                          label="Активен"
                          onChange={(value) => updatePlacement(placementId, "enabled", value)}
                        />
                        <div className="settings-form-grid settings-form-grid--compact">
                          <Field label="Способ размещения">
                            <CrmSelect
                              block
                              onChange={(event) =>
                                updatePlacement(placementId, "renderMode", event.target.value)
                              }
                              value={placement.renderMode}
                            >
                              <option value="native">Свой баннер</option>
                              <option value="embed">Код рекламной сети</option>
                            </CrmSelect>
                          </Field>
                          <Field label="Метка блока">
                            <input
                              maxLength={40}
                              onChange={(event) =>
                                updatePlacement(placementId, "label", event.target.value)
                              }
                              value={placement.label}
                            />
                          </Field>
                          {placement.renderMode === "embed" ? (
                            <Field
                              hint="Вставьте блок целиком — например, код, который выдаёт Яндекс. Он запускается в изолированном iframe."
                              label="Код рекламной сети"
                            >
                              <textarea
                                maxLength={30_000}
                                onChange={(event) =>
                                  updatePlacement(placementId, "embedCode", event.target.value)
                                }
                                placeholder={'<div id="ad-slot"></div>\n<script>…</script>'}
                                rows={9}
                                value={placement.embedCode}
                              />
                            </Field>
                          ) : (
                            <>
                              <Field label="Заголовок">
                                <input
                                  maxLength={120}
                                  onChange={(event) =>
                                    updatePlacement(placementId, "title", event.target.value)
                                  }
                                  value={placement.title}
                                />
                              </Field>
                              <Field label="Описание">
                                <textarea
                                  maxLength={240}
                                  onChange={(event) =>
                                    updatePlacement(placementId, "description", event.target.value)
                                  }
                                  rows={3}
                                  value={placement.description}
                                />
                              </Field>
                              <div className="settings-url-fields">
                                <Field label="Ссылка рекламодателя">
                                  <input
                                    onChange={(event) =>
                                      updatePlacement(placementId, "targetUrl", event.target.value)
                                    }
                                    placeholder="https://…"
                                    type="url"
                                    value={placement.targetUrl}
                                  />
                                </Field>
                                <Field label="Изображение">
                                  <input
                                    onChange={(event) =>
                                      updatePlacement(placementId, "imageUrl", event.target.value)
                                    }
                                    placeholder="/banner.jpg или https://…"
                                    value={placement.imageUrl}
                                  />
                                </Field>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    </details>
                  );
                })}
              </div>
            </section>
          ) : null}

          {activeTab === "analytics" ? (
            <section className="settings-panel settings-panel--single">
              <header>
                <h3>Счётчики посещения</h3>
                <p>Скрипты подгружаются после интерфейса и только для заполненных сервисов.</p>
              </header>
              <Toggle
                checked={settings.analytics.enabled}
                description="Глобально включить настроенные счётчики."
                label="Сбор статистики"
                onChange={(value) => updateAnalytics("enabled", value)}
              />
              <div className="analytics-provider-list">
                <div className="analytics-provider">
                  <span className="analytics-provider__mark">Я</span>
                  <Field hint="Числовой ID тега из Яндекс Метрики." label="Яндекс Метрика">
                    <input
                      inputMode="numeric"
                      maxLength={20}
                      onChange={(event) =>
                        updateAnalytics("yandexMetrikaId", event.target.value.replace(/\D/g, ""))
                      }
                      placeholder="12345678"
                      value={settings.analytics.yandexMetrikaId}
                    />
                  </Field>
                </div>
                <div className="analytics-provider">
                  <span className="analytics-provider__mark analytics-provider__mark--google">
                    G
                  </span>
                  <Field hint="Measurement ID потока GA4." label="Google Analytics 4">
                    <input
                      maxLength={32}
                      onChange={(event) =>
                        updateAnalytics("googleAnalyticsId", event.target.value.toUpperCase())
                      }
                      placeholder="G-XXXXXXXXXX"
                      value={settings.analytics.googleAnalyticsId}
                    />
                  </Field>
                </div>
                <div className="analytics-provider">
                  <span className="analytics-provider__mark analytics-provider__mark--pixel">
                    ↗
                  </span>
                  <Field
                    hint="Только HTTPS-запрос изображения; JavaScript здесь не выполняется."
                    label="Собственный пиксель"
                  >
                    <input
                      onChange={(event) => updateAnalytics("customPixelUrl", event.target.value)}
                      placeholder="https://analytics.example/pixel.gif"
                      type="url"
                      value={settings.analytics.customPixelUrl}
                    />
                  </Field>
                </div>
              </div>
              <Toggle
                checked={settings.analytics.maskIp}
                description="Включить anonymize_ip для GA4; обезличивание Метрики настраивается в её кабинете."
                label="Минимизация IP-адресов"
                onChange={(value) => updateAnalytics("maskIp", value)}
              />
              <div className="settings-safety-note">
                Перед включением счётчиков добавьте на сайт уведомление о cookies и актуальную
                политику обработки данных.
              </div>
            </section>
          ) : null}
        </div>

        <aside className="settings-rail">
          <div>
            <h3>Техническое SEO</h3>
            <p>Файлы и интерфейсы, которые публикует сайт.</p>
          </div>
          <SettingsStatus
            enabled={settings.seo.indexSite}
            label="robots.txt"
            url={`${siteUrl}/robots.txt`}
          />
          <SettingsStatus
            enabled={settings.seo.indexSite}
            label="sitemap.xml"
            url={`${siteUrl}/sitemap.xml`}
          />
          <SettingsStatus enabled label="JSON-LD" url={`${siteUrl}/deposits`} />
          <SettingsStatus
            enabled={settings.aiAccess.llmsTxtEnabled}
            label="llms.txt"
            url={`${siteUrl}/llms.txt`}
          />
          <SettingsStatus
            enabled={settings.aiAccess.publicApiEnabled}
            label="OpenAPI"
            url={`${siteUrl}/api/open/openapi.json`}
          />
          <button
            className="primary-button settings-save"
            disabled={!dirty || pending}
            onClick={() => void save()}
            type="button"
          >
            {pending ? "Сохраняем…" : "Сохранить изменения"}
          </button>
          <small className="settings-updated">
            Последнее сохранение:{" "}
            {new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeStyle: "short" }).format(
              new Date(settings.updatedAt)
            )}
          </small>
        </aside>
      </div>
    </div>
  );
}
