"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import type { CrmAuthenticatedUser } from "@bank-scanner/contracts/auth";
import type {
  CrmBank,
  CrmDepositOffer,
  CrmDepositOfferVersion,
  CrmDepositProduct,
  CrmListResponse
} from "@bank-scanner/contracts/crm-catalog";
import type { DepositTerms } from "@bank-scanner/contracts/deposit-rate";
import { ProductToast } from "./product-feedback";
import { ProductEditor } from "./product-editor";
import type { CrmProductDraft } from "@bank-scanner/contracts/product-editor";
type CatalogProduct = CrmDepositProduct & { editorDraft?: CrmProductDraft };
import type { EditorChecks } from "../lib/deposit-editor-validation";
import type {
  DepositCardFeatureKey,
  DepositCardIcon,
  DepositCardPresentation
} from "@bank-scanner/contracts/catalog";

import { apiRequest, ApiRequestError } from "../lib/api";
import { safeRandomUUID } from "../lib/safe-uuid";
import { isProductCardId, productCardUrl } from "../lib/product-card-url";
import { CrmSelect } from "./crm-select";
import "./catalog-product-list.css";
interface EditorContext {
  newDraftPublicId?: string;
  draft?: CrmProductDraft;
  offer: CrmDepositOffer | null;
  publishedVersion: CrmDepositOfferVersion | null;
  product: CrmDepositProduct | null;
  templateProduct: CrmDepositProduct | null;
  version: CrmDepositOfferVersion | null;
}

export interface ProductFormValues {
  editorChecks: EditorChecks;
  terms: DepositTerms;
  currencyCode: string;
  allRegions: boolean;
  autoRenewalAvailable: boolean;
  bankPublicId: string;
  minAmountOffline: string;
  capitalizationAvailable: boolean;
  categoryLabel: string;
  conditionBorderColor: string;
  conditionIcon: DepositCardIcon;
  conditionLabel: string;
  conditions: ConditionFormValues[];
  description: string;
  earlyTerminationText: string;
  earlyTerminationRate: string;
  earlyTerminationRule:
    "custom" | "demand_rate" | "not_allowed" | "preferential" | "special_conditions";
  eligibilityNote: string;
  externalCode: string;
  interestNote: string;
  interestPaymentFrequency: "annually" | "at_maturity" | "monthly" | "quarterly" | "upfront";
  pensionersAllowed: boolean;
  premium: boolean;
  salaryClientsAllowed: boolean;
  showEffectiveRate: boolean;
  featurePresentation: FeaturePresentationFormValues[];
  maxAmount: string;
  maxTermDays: string;
  minAmount: string;
  minTermDays: string;
  metricPresentation: DepositCardPresentation["metrics"];
  name: string;
  nuances: string;
  openingChannel: "any" | "atm" | "branch" | "mobile" | "online";
  openingNote: string;
  partialWithdrawalAvailable: boolean;
  partialWithdrawalConditionText: string;
  productType: "deposit" | "savings_account";
  rateBands: RateBandFormValues[];
  replenishmentAvailable: boolean;
  replenishmentConditionText: string;
  residentOnly: boolean;
  seoDescription: string;
  seoTitle: string;
  slug: string;
  sourceCheckedAt: string;
  sourceUrl: string;
  specialConditions: string;
  autoRenewalConditionText: string;
  premiumOnly: boolean;
  productLinks: { label: string; url: string; key: string; isPrimary?: boolean }[];
  capitalizationConditionText: string;
  capitalizationInterval: string;
  includeCapitalizationInRate: boolean;
  replenishmentHasAddl: boolean;
  partialWithdrawalHasAddl: boolean;
  capitalizationHasAddl: boolean;
  autoRenewalHasAddl: boolean;
}

interface FeaturePresentationFormValues {
  borderColor: string;
  enabled: boolean;
  icon: DepositCardIcon;
  key: DepositCardFeatureKey;
  label: string;
}

interface ConditionFormValues {
  required?: boolean;
  affectsRate?: boolean;
  description: string;
  key: string;
  title: string;
  displayPriority: number;
}

export interface RateBandFormValues {
  amountFrom: string;
  amountTo: string;
  conditionGroup: string;
  effectiveRate: string;
  key: string;
  nominalRate: string;
  publicId: string | null;
  rateKind: "base" | "conditional" | "promotional" | "salary" | "pensioner" | "premium" | "custom";
  termFromDays: string;
  termToDays: string;
  pensionAllClients: boolean;
}

const statusLabels: Record<string, string> = {
  active: "Опубликован",
  archived: "Архив",
  draft: "Черновик",
  deleted: "Корзина"
};

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(new Date(value));
}

function CatalogBankMark({ bank }: { bank: CrmBank | undefined }) {
  const label = bank?.shortName ?? bank?.name ?? "Банк";

  return (
    <span className="catalog-admin-bank-mark" aria-hidden="true">
      {bank?.logoUrl ? (
        // Bank logos are editorial content and can be served from the public catalogue.
        <img alt="" src={bank.logoUrl} />
      ) : (
        label.slice(0, 2).toUpperCase()
      )}
    </span>
  );
}

import React from "react";

function ProductStatus({ status }: { status: string }) {
  return (
    <span className={`catalog-admin-status catalog-admin-status--${status}`}>
      {statusLabels[status] ?? status}
    </span>
  );
}

async function requestAll<T>(path: string): Promise<CrmListResponse<T>> {
  const items: T[] = [];
  let cursor: string | null | undefined;
  const visited = new Set<string>();
  do {
    const page = await apiRequest<CrmListResponse<T>>(
      `${path}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`
    );
    items.push(...page.items);
    cursor = page.nextCursor;
    if (cursor && visited.has(cursor))
      throw new Error("Не удалось загрузить следующую страницу каталога.");
    if (cursor) visited.add(cursor);
  } while (cursor);
  return { items };
}

async function requestCatalogData() {
  const [bankPage, productPage, offerPage, draftPage] = await Promise.all([
    apiRequest<CrmListResponse<CrmBank>>("/crm/banks"),
    requestAll<CrmDepositProduct>("/crm/deposit-products"),
    requestAll<CrmDepositOffer>("/crm/deposit-offers"),
    requestAll<CrmProductDraft>("/crm/product-editor-drafts")
  ]);
  const linked = new Set(draftPage.items.map((draft) => draft.productPublicId));
  const merged: CatalogProduct[] = productPage.items.filter(
    (product) => !linked.has(product.publicId)
  );
  for (const draft of draftPage.items) {
    const original = productPage.items.find(
      (product) => product.publicId === draft.productPublicId
    );
    merged.push({
      ...original,
      publicId: draft.publicId,
      name: draft.values.name || "Без названия",
      bank: {
        publicId: draft.values.bankPublicId,
        name:
          bankPage.items.find((bank) => bank.publicId === draft.values.bankPublicId)?.name ??
          "Банк не выбран"
      },
      productType: draft.values.productType,
      revision: draft.revision,
      status: draft.status,
      updatedAt: draft.updatedAt,
      slug: original?.slug ?? "",
      description: original?.description ?? null,
      externalCode: original?.externalCode ?? null,
      seoDescription: original?.seoDescription ?? null,
      seoTitle: original?.seoTitle ?? null,
      editorDraft: draft
    });
  }
  return [bankPage, { items: merged }, offerPage] as const;
}

export function CatalogProductsWorkspace({
  csrfToken,
  currentUser
}: {
  csrfToken: string;
  currentUser: CrmAuthenticatedUser;
}) {
  const [banks, setBanks] = useState<CrmBank[]>([]);
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [offers, setOffers] = useState<CrmDepositOffer[]>([]);
  const [query, setQuery] = useState("");
  const [bankFilter, setBankFilter] = useState("all");
  const [currentTab, setCurrentTab] = useState<"active" | "archived" | "deleted">("active");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "draft">("all");
  const [typeFilter, setTypeFilter] = useState<"all" | "deposit" | "savings_account">("all");
  const editorRouteId = useRef<string | null>(null);
  const openingRequest = useRef(0);
  const [editor, setEditor] = useState<EditorContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [clearingTrash, setClearingTrash] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const dismissNotice = useCallback(() => setNotice(null), []);

  async function loadCatalog() {
    setLoading(true);
    try {
      const [bankPage, productPage, offerPage] = await requestCatalogData();
      setBanks(bankPage.items);
      setProducts(productPage.items);
      setOffers(offerPage.items);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось загрузить каталог.");
    } finally {
      setLoading(false);
    }
  }

  async function permanentDeleteProduct(product: CatalogProduct) {
    const productName = product.name || "Без названия";
    if (
      !window.confirm(
        `Полностью удалить вклад «${productName}» из базы данных?\n\nЭто действие необратимо: запись, все связанные ставки и версии будут удалены навсегда.`
      )
    ) {
      return;
    }

    setDeletingId(product.publicId);
    try {
      await apiRequest(
        `/crm/product-editor-drafts/${product.publicId}`,
        { method: "DELETE" },
        csrfToken
      );

      setProducts((prev) => prev.filter((p) => p.publicId !== product.publicId));
      setOffers((prev) =>
        prev.filter(
          (o) =>
            o.product.publicId !== product.publicId &&
            o.product.publicId !== product.editorDraft?.productPublicId
        )
      );
      setNotice(`Вклад «${productName}» полностью удалён из базы данных.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось удалить вклад из базы данных.");
    } finally {
      setDeletingId(null);
    }
  }

  async function clearTrash() {
    const deletedItems = products.filter((p) => productStatus(p) === "deleted");
    if (deletedItems.length === 0) return;

    if (
      !window.confirm(
        `Полностью удалить все вклады (${deletedItems.length} шт.) из корзины?\n\nВсе эти записи будут безвозвратно удалены из базы данных.`
      )
    ) {
      return;
    }

    setClearingTrash(true);
    let successCount = 0;
    try {
      for (const item of deletedItems) {
        try {
          await apiRequest(
            `/crm/product-editor-drafts/${item.publicId}`,
            { method: "DELETE" },
            csrfToken
          );
          successCount++;
        } catch {
          // continue with others
        }
      }
      await loadCatalog();
      setNotice(`Корзина очищена: удалено ${successCount} вкладов из базы данных.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось очистить корзину.");
    } finally {
      setClearingTrash(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    void requestCatalogData()
      .then(([bankPage, productPage, offerPage]) => {
        if (cancelled) return;
        setBanks(bankPage.items);
        setProducts(productPage.items);
        setOffers(offerPage.items);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : "Не удалось загрузить каталог.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function updateCardUrl(publicId: string | null, mode: "push" | "replace") {
    const url = productCardUrl(window.location.href, publicId);
    if (url.href !== window.location.href) {
      window.history[mode === "push" ? "pushState" : "replaceState"](null, "", url);
    }
  }

  function closeEditor() {
    ++openingRequest.current;
    editorRouteId.current = null;
    setOpeningId(null);
    setEditor(null);
    updateCardUrl(null, "push");
    void loadCatalog();
  }

  function showEditor(context: EditorContext, mode: "push" | "replace" = "push", routeId?: string) {
    const publicId = routeId ?? context.draft?.publicId ?? context.product?.publicId ??
      context.newDraftPublicId ?? safeRandomUUID();
    ++openingRequest.current;
    editorRouteId.current = publicId;
    setOpeningId(null);
    setError(null);
    setEditor(context.draft || context.product ? context : { ...context, newDraftPublicId: publicId });
    updateCardUrl(publicId, mode);
    window.requestAnimationFrame(() => window.scrollTo({ behavior: "smooth", top: 0 }));
  }

  async function editProduct(
    product: CatalogProduct,
    mode: "push" | "replace" = "push",
    routeId = product.publicId
  ) {
    const request = ++openingRequest.current;
    setOpeningId(product.publicId);
    setError(null);
    try {
      if (product.editorDraft) {
        const draft = await apiRequest<CrmProductDraft>(
          `/crm/product-editor-drafts/${product.publicId}`
        );
        if (request !== openingRequest.current) return;
        showEditor({
          draft,
          product: draft.productPublicId ? { ...product, publicId: draft.productPublicId } : null,
          offer: null, publishedVersion: null, templateProduct: null, version: null
        }, mode, routeId);
        return;
      }
      const offer = offers.find((item) => item.product.publicId === product.publicId) ?? null;
      const versions = offer ? await apiRequest<CrmListResponse<CrmDepositOfferVersion>>(
        `/crm/deposit-offers/${offer.publicId}/versions`
      ) : null;
      if (request !== openingRequest.current) return;
      const editable = versions?.items.find((version) => ["draft", "rejected"].includes(version.publicationStatus));
      const published = versions?.items.find((version) => version.versionNumber === offer?.currentPublishedVersionNumber);
      showEditor({
        offer, product, publishedVersion: published ?? null, templateProduct: null,
        version: editable ?? published ?? versions?.items[0] ?? null
      }, mode, routeId);
    } catch (reason) {
      if (request === openingRequest.current) {
        setError(reason instanceof Error ? reason.message : "Не удалось открыть карточку.");
      }
    } finally {
      if (request === openingRequest.current) setOpeningId(null);
    }
  }

  const openCardFromLocation = useEffectEvent(() => {
    if (loading || window.location.hash !== "#products") return;
    const publicId = new URL(window.location.href).searchParams.get("card");
    if (publicId === editorRouteId.current) return;
    const request = ++openingRequest.current;
    editorRouteId.current = null;
    setEditor(null);
    setOpeningId(null);
    setError(null);
    if (!publicId) return;
    if (!isProductCardId(publicId)) {
      setError("Некорректная ссылка на карточку: проверьте её ID.");
      return;
    }
    const product = products.find((item) =>
      item.publicId === publicId || item.editorDraft?.productPublicId === publicId
    );
    if (product) {
      void editProduct(product, "replace", publicId);
      return;
    }
    setOpeningId(publicId);
    // A just-created draft may not be in the loaded catalog yet.
    void apiRequest<CrmProductDraft>(`/crm/product-editor-drafts/${publicId}`)
      .then((draft) => {
        if (request !== openingRequest.current) return;
        showEditor({ draft, product: null, offer: null, publishedVersion: null,
          templateProduct: null, version: null }, "replace", publicId);
      })
      .catch((reason: unknown) => {
        if (request !== openingRequest.current) return;
        if (reason instanceof ApiRequestError && reason.status === 404) {
          // Unsaved new cards can be restored only from this user's local backup.
          try {
            const backup = JSON.parse(localStorage.getItem(
              `procentplus:product-editor:${currentUser.publicId}:${publicId}`
            ) ?? "null");
            if (backup?.publicId === publicId && backup.values?.schemaVersion === 1) {
              showEditor({ newDraftPublicId: publicId, product: null, offer: null,
                publishedVersion: null, templateProduct: null, version: null }, "replace", publicId);
              return;
            }
          } catch { /* A corrupt backup must not open a different card. */ }
          setError("Карточка не найдена. Возможно, она удалена или ещё не сохранена автором.");
        } else setError(reason instanceof Error ? reason.message : "Не удалось открыть карточку.");
      })
      .finally(() => {
        if (request === openingRequest.current) setOpeningId(null);
      });
  });

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) openCardFromLocation(); });
    return () => { cancelled = true; };
  }, [loading]);

  useEffect(() => {
    const navigate = () => openCardFromLocation();
    const requests = openingRequest;
    window.addEventListener("popstate", navigate);
    window.addEventListener("hashchange", navigate);
    return () => {
      ++requests.current;
      window.removeEventListener("popstate", navigate);
      window.removeEventListener("hashchange", navigate);
    };
  }, []);

  // ── Derived state ──────────────────────────────────────────────────────────

  const productStatus = useCallback((product: CatalogProduct): "active" | "draft" | "archived" | "deleted" => {
    if (product.editorDraft)
      return product.editorDraft.status === "draft" &&
        product.editorDraft.publishedAt &&
        product.editorDraft.publishedRevision === product.editorDraft.revision
        ? "active"
        : product.editorDraft.status;
    if (product.status === "archived" || product.status === "deleted") return product.status;
    return offers.some(
      (item) =>
        item.product.publicId === product.publicId && item.currentPublishedVersionNumber !== null
    )
      ? "active"
      : "draft";
  }, [offers]);

  const summary = useMemo(
    () => ({
      drafts: products.filter((p) => productStatus(p) === "draft").length,
      published: products.filter((p) => productStatus(p) === "active").length,
      archived: products.filter((p) => productStatus(p) === "archived").length,
      deleted: products.filter((p) => productStatus(p) === "deleted").length
    }),
    [productStatus, products]
  );

  const visibleProducts = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("ru-RU");
    return products
      .filter((product) => {
        const status = productStatus(product);
        if (currentTab === "active" ? !["active", "draft"].includes(status) : status !== currentTab)
          return false;
        // text search
        if (
          normalized.length > 0 &&
          ![product.name, product.bank.name]
            .join(" ")
            .toLocaleLowerCase("ru-RU")
            .includes(normalized)
        )
          return false;
        // bank filter
        if (bankFilter !== "all" && product.bank.publicId !== bankFilter) return false;
        // status filter
        if (currentTab === "active" && statusFilter !== "all" && status !== statusFilter) return false;
        // type filter
        if (typeFilter !== "all" && product.productType !== typeFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const bankCompare = a.bank.name.localeCompare(b.bank.name, "ru-RU");
        if (bankCompare !== 0) return bankCompare;
        return a.name.localeCompare(b.name, "ru-RU");
      });
  }, [products, productStatus, query, bankFilter, currentTab, statusFilter, typeFilter]);

  const handleExportRates = async () => {
    try {
      const res = await apiRequest("/crm/offers-sync/export", { method: "GET" }, csrfToken, 60000);
      const blob = new Blob([JSON.stringify(res, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "deposit-rates.json";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setError("Ошибка экспорта: " + (err instanceof Error ? err.message : String(err)));
    }
  };

  const handleImportRates = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        if (file.size > 32 * 1024 * 1024) throw new Error("Размер файла превышает 32 МБ.");
        const text = await file.text();
        const data = JSON.parse(text);
        const res = await apiRequest<{ createdCount?: number; updatedCount?: number }>(
          "/crm/offers-sync/import",
          {
            method: "POST",
            body: JSON.stringify(data)
          },
          csrfToken,
          180000
        );
        setNotice(
          `Импорт завершен! Создано: ${res.createdCount || 0}, Обновлено: ${res.updatedCount || 0}`
        );
        await loadCatalog(); // refresh list
      } catch (err: unknown) {
        setError("Ошибка импорта: " + (err instanceof Error ? err.message : String(err)));
      }
    };
    input.click();
  };

  const canWrite = currentUser.permissions.includes("catalog.product.write");
  const activeFilters = [
    bankFilter !== "all",
    currentTab === "active" && statusFilter !== "all",
    typeFilter !== "all",
    query.trim().length > 0
  ].filter(Boolean).length;

  // ── Editor split-view ──────────────────────────────────────────────────────

  if (editor !== null) {
    return (
      <div className="crm-content catalog-admin-content catalog-workspace deposit-workspace">
        <div className="catalog-workspace__editor">
          <ProductEditor
            banks={banks}
            product={editor.product}
            version={editor.version}
            draft={editor.draft ?? null}
            newDraftPublicId={editor.newDraftPublicId}
            csrfToken={csrfToken}
            userId={currentUser.publicId}
            canWrite={canWrite}
            canPublish={currentUser.permissions.includes("catalog.version.publish")}
            key={editor.draft?.publicId ?? editor.product?.publicId ?? editor.newDraftPublicId}
            onNotice={setNotice}
            onCancel={closeEditor}
          />
        </div>
        {notice && <ProductToast message={notice} onDismiss={dismissNotice} />}
      </div>
    );
  }

  // ── Main list view ─────────────────────────────────────────────────────────

  return (
    <div
      className="crm-content catalog-admin-content"
      style={{
        padding: "32px 40px",
        background: "#f9fafb",
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        gap: "24px"
      }}
    >
      {/* ── HEADER & SEARCH ── */}
      <div
        style={{
          background: "#fff",
          borderRadius: "24px",
          padding: "24px 32px",
          boxShadow: "0 4px 20px rgba(0,0,0,0.03)",
          display: "flex",
          flexDirection: "column",
          gap: "24px"
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h1
              style={{
                fontSize: "28px",
                fontWeight: 700,
                color: "#111",
                margin: "0 0 8px 0",
                letterSpacing: "-0.02em"
              }}
            >
              Карточки вкладов
            </h1>
            <div style={{ display: "flex", gap: "16px", alignItems: "center" }}>
              <span
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "14px",
                  color: "#16a34a",
                  fontWeight: 500
                }}
              >
                <span
                  style={{
                    width: "8px",
                    height: "8px",
                    borderRadius: "50%",
                    background: "#16a34a"
                  }}
                />
                {summary.published} опубликовано
              </span>
              <span
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "14px",
                  color: "#f59e0b",
                  fontWeight: 500
                }}
              >
                <span
                  style={{
                    width: "8px",
                    height: "8px",
                    borderRadius: "50%",
                    background: "#f59e0b"
                  }}
                />
                {summary.drafts} черновиков
              </span>
            </div>
          </div>

          <div style={{ display: "flex", gap: "12px" }}>
            {canWrite && (
              <button
                className="secondary-button"
                onClick={handleExportRates}
                type="button"
                style={{
                  padding: "10px 16px",
                  borderRadius: "12px",
                  background: "#f3f4f6",
                  border: "none",
                  fontWeight: 500,
                  display: "flex",
                  gap: "8px",
                  alignItems: "center"
                }}
              >
                Экспорт
              </button>
            )}
            {canWrite && (
              <button
                className="secondary-button"
                onClick={handleImportRates}
                type="button"
                style={{
                  padding: "10px 16px",
                  borderRadius: "12px",
                  background: "#f3f4f6",
                  border: "none",
                  fontWeight: 500,
                  display: "flex",
                  gap: "8px",
                  alignItems: "center"
                }}
              >
                Импорт
              </button>
            )}
            {canWrite && (
              <button
                className="primary-button"
                onClick={() =>
                  showEditor({
                    offer: null,
                    product: null,
                    publishedVersion: null,
                    templateProduct: null,
                    version: null
                  })
                }
                type="button"
                style={{
                  padding: "10px 24px",
                  borderRadius: "12px",
                  fontWeight: 600,
                  display: "flex",
                  gap: "8px",
                  alignItems: "center",
                  boxShadow: "0 4px 12px rgba(22, 163, 74, 0.2)"
                }}
              >
                <span style={{ fontSize: "18px" }}>＋</span> Добавить вклад
              </button>
            )}
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
          <div className="catalog-product-tabs" role="group" aria-label="Раздел списка вкладов">
            {([
              ["active", "Активные", summary.published + summary.drafts],
              ["archived", "Архив", summary.archived],
              ["deleted", "Корзина", summary.deleted]
            ] as const).map(([tab, label, count]) => (
              <button
                key={tab}
                type="button"
                aria-pressed={currentTab === tab}
                onClick={() => { setCurrentTab(tab); setStatusFilter("all"); }}
              >
                {label} <span>{count}</span>
              </button>
            ))}
          </div>

          {currentTab === "deleted" && summary.deleted > 0 && (
            <button
              type="button"
              disabled={clearingTrash}
              onClick={() => void clearTrash()}
              style={{
                background: "#fef2f2",
                color: "#dc2626",
                border: "1px solid #fecaca",
                padding: "8px 16px",
                borderRadius: "10px",
                fontSize: "13px",
                fontWeight: 600,
                cursor: clearingTrash ? "wait" : "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                transition: "all 0.15s ease"
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "#fee2e2";
                e.currentTarget.style.borderColor = "#f87171";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "#fef2f2";
                e.currentTarget.style.borderColor = "#fecaca";
              }}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              </svg>
              {clearingTrash ? "Очищаем корзину…" : "Очистить корзину"}
            </button>
          )}
        </div>

        <div style={{ display: "flex", gap: "16px", alignItems: "center", flexWrap: "wrap" }}>
          <label style={{ flexGrow: 1, position: "relative", minWidth: "300px" }}>
            <span
              aria-hidden="true"
              style={{
                position: "absolute",
                left: "16px",
                top: "50%",
                transform: "translateY(-50%)",
                color: "#9ca3af",
                fontSize: "20px"
              }}
            >
              ⌕
            </span>
            <input
              aria-label="Поиск вкладов"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Название или банк"
              type="search"
              value={query}
              style={{
                width: "100%",
                padding: "14px 16px 14px 46px",
                borderRadius: "12px",
                border: "1px solid #e5e7eb",
                fontSize: "15px",
                outline: "none",
                background: "#f9fafb",
                transition: "all 0.2s"
              }}
              onFocus={(e) => {
                e.currentTarget.style.background = "#fff";
                e.currentTarget.style.borderColor = "#16a34a";
                e.currentTarget.style.boxShadow = "0 0 0 4px rgba(22, 163, 74, 0.1)";
              }}
              onBlur={(e) => {
                e.currentTarget.style.background = "#f9fafb";
                e.currentTarget.style.borderColor = "#e5e7eb";
                e.currentTarget.style.boxShadow = "none";
              }}
            />
          </label>

          <CrmSelect
            aria-label="Банк"
            variant="filter"
            onChange={(event) => setBankFilter(event.target.value)}
            value={bankFilter}
            style={{ minWidth: "180px" }}
          >
            <option value="all">Все банки</option>
            {banks.map((bank) => (
              <option key={bank.publicId} value={bank.publicId}>
                {bank.name}
              </option>
            ))}
          </CrmSelect>

          {currentTab === "active" && (
            <CrmSelect
              aria-label="Статус вклада"
              variant="filter"
              onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
              value={statusFilter}
              style={{ minWidth: "160px" }}
            >
              <option value="all">Все статусы</option>
              <option value="active">Опубликован</option>
              <option value="draft">Черновик</option>
            </CrmSelect>
          )}

          <CrmSelect
            aria-label="Тип продукта"
            variant="filter"
            onChange={(event) => setTypeFilter(event.target.value as typeof typeFilter)}
            value={typeFilter}
            style={{ minWidth: "200px" }}
          >
            <option value="all">Все типы продуктов</option>
            <option value="deposit">Вклад</option>
            <option value="savings_account">Накопительный счёт</option>
          </CrmSelect>

          {activeFilters > 0 && (
            <button
              onClick={() => {
                setQuery("");
                setBankFilter("all");
                setStatusFilter("all");
                setTypeFilter("all");
              }}
              type="button"
              style={{
                padding: "14px 16px",
                borderRadius: "12px",
                background: "transparent",
                border: "none",
                color: "#6b7280",
                fontSize: "14px",
                fontWeight: 500,
                cursor: "pointer"
              }}
            >
              ✕ Сбросить
            </button>
          )}
        </div>
      </div>

      {notice && <ProductToast message={notice} onDismiss={dismissNotice} />}
      {error && (
        <div
          style={{
            background: "#fef2f2",
            border: "1px solid #fecaca",
            padding: "16px 24px",
            borderRadius: "16px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }}
        >
          <span style={{ color: "#991b1b", fontWeight: 500 }}>{error}</span>
          <button
            onClick={() => setError(null)}
            style={{
              background: "none",
              border: "none",
              fontSize: "24px",
              color: "#991b1b",
              cursor: "pointer"
            }}
          >
            ×
          </button>
        </div>
      )}

      {/* ── CARDS GRID ── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))",
          gap: "24px"
        }}
      >
        {loading && products.length === 0 ? (
          <div
            style={{
              gridColumn: "1 / -1",
              padding: "64px",
              textAlign: "center",
              color: "#6b7280",
              fontSize: "16px"
            }}
          >
            Загружаем продукты…
          </div>
        ) : visibleProducts.length === 0 ? (
          <div
            style={{
              gridColumn: "1 / -1",
              padding: "64px",
              textAlign: "center",
              color: "#6b7280",
              fontSize: "16px"
            }}
          >
            {activeFilters > 0
              ? "Ничего не найдено. Попробуйте изменить фильтры."
              : currentTab === "archived"
                ? "В архиве пока нет вкладов."
                : currentTab === "deleted"
                  ? "Корзина пуста."
                  : "Вкладов пока нет. Добавьте первый продукт."}
          </div>
        ) : (
          visibleProducts.map((product) => {
            const offer = offers.find(
              (item) =>
                item.product.publicId === (product.editorDraft?.productPublicId ?? product.publicId)
            );
            const bank = banks.find((item) => item.publicId === product.bank.publicId);
            const status = productStatus(product);
            const isOpening = openingId === product.publicId;

            return (
              <article
                key={product.publicId}
                style={{
                  background: "#fff",
                  borderRadius: "24px",
                  border: "1px solid #f3f4f6",
                  boxShadow: "0 4px 16px rgba(0,0,0,0.04)",
                  padding: "24px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "20px",
                  position: "relative",
                  transition: "all 0.25s ease",
                  cursor: "pointer"
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = "translateY(-4px)";
                  e.currentTarget.style.boxShadow = "0 12px 24px rgba(0,0,0,0.08)";
                  e.currentTarget.style.borderColor = "#eaeaea";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = "translateY(0)";
                  e.currentTarget.style.boxShadow = "0 4px 16px rgba(0,0,0,0.04)";
                  e.currentTarget.style.borderColor = "#f3f4f6";
                }}
                onClick={(e) => {
                  // Ignore if clicking on a button inside
                  if ((e.target as HTMLElement).closest("button")) return;
                  void editProduct(product);
                }}
              >
                {/* Header */}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: "16px"
                  }}
                >
                  <div style={{ display: "flex", gap: "16px", alignItems: "center" }}>
                    <div style={{ flexShrink: 0 }}>
                      <CatalogBankMark bank={bank} />
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      <span style={{ fontSize: "13px", color: "#6b7280" }}>
                        {product.bank.name}
                      </span>
                      <strong
                        style={{
                          fontSize: "18px",
                          color: "#111",
                          fontWeight: 600,
                          lineHeight: 1.2
                        }}
                      >
                        {product.name}
                      </strong>
                    </div>
                  </div>
                  <div style={{ flexShrink: 0 }}>
                    <ProductStatus status={status} />
                  </div>
                </div>

                <div
                  style={{
                    display: "inline-block",
                    fontSize: "12px",
                    padding: "4px 10px",
                    background: "#f3f4f6",
                    color: "#4b5563",
                    borderRadius: "8px",
                    width: "fit-content",
                    fontWeight: 500
                  }}
                >
                  {product.productType === "savings_account" ? "Накопительный счёт" : "Вклад"}
                </div>

                {/* Summary */}
                {product.seoDescription && (
                  <p
                    style={{
                      margin: 0,
                      fontSize: "14px",
                      color: "#4b5563",
                      lineHeight: 1.5,
                      display: "-webkit-box",
                      WebkitLineClamp: 3,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden"
                    }}
                  >
                    {product.seoDescription}
                  </p>
                )}

                {/* Footer Meta & Button */}
                <div
                  style={{
                    marginTop: "auto",
                    paddingTop: "20px",
                    borderTop: "1px solid #f3f4f6",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-end"
                  }}
                >
                  <div style={{ display: "flex", gap: "24px" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      <span
                        style={{
                          fontSize: "11px",
                          textTransform: "uppercase",
                          color: "#9ca3af",
                          fontWeight: 600,
                          letterSpacing: "0.05em"
                        }}
                      >
                        Версия
                      </span>
                      <strong style={{ fontSize: "14px", color: "#111" }}>
                        {offer?.currentPublishedVersionNumber !== null && offer !== undefined
                          ? `№ ${offer.currentPublishedVersionNumber}`
                          : "—"}
                      </strong>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      <span
                        style={{
                          fontSize: "11px",
                          textTransform: "uppercase",
                          color: "#9ca3af",
                          fontWeight: 600,
                          letterSpacing: "0.05em"
                        }}
                      >
                        Обновлён
                      </span>
                      <strong style={{ fontSize: "14px", color: "#111" }}>
                        {formatDate(product.updatedAt)}
                      </strong>
                    </div>
                  </div>

                  <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                    {status === "deleted" && (
                      <button
                        disabled={deletingId === product.publicId}
                        onClick={(e) => {
                          e.stopPropagation();
                          void permanentDeleteProduct(product);
                        }}
                        type="button"
                        title="Полностью удалить вклад из базы данных"
                        style={{
                          background: "#fef2f2",
                          color: "#dc2626",
                          border: "1px solid #fecaca",
                          padding: "10px 14px",
                          borderRadius: "10px",
                          fontSize: "13.5px",
                          fontWeight: 600,
                          cursor: deletingId === product.publicId ? "wait" : "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                          transition: "all 0.15s ease"
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = "#fee2e2";
                          e.currentTarget.style.borderColor = "#f87171";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = "#fef2f2";
                          e.currentTarget.style.borderColor = "#fecaca";
                        }}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        </svg>
                        {deletingId === product.publicId ? "Удаление…" : "Удалить из базы"}
                      </button>
                    )}

                    <button
                      disabled={isOpening}
                      onClick={(e) => {
                        e.stopPropagation();
                        void editProduct(product);
                      }}
                      type="button"
                      style={{
                        background: status === "deleted" ? "#f3f4f6" : "#16a34a",
                        color: status === "deleted" ? "#374151" : "#fff",
                        border: status === "deleted" ? "1px solid #e5e7eb" : "none",
                        padding: "10px 20px",
                        borderRadius: "10px",
                        fontSize: "14px",
                        fontWeight: 600,
                        cursor: "pointer",
                        transition: "all 0.2s"
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = status === "deleted" ? "#e5e7eb" : "#15803d";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = status === "deleted" ? "#f3f4f6" : "#16a34a";
                      }}
                    >
                      {isOpening ? "Открываем…" : "Открыть"}
                    </button>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
