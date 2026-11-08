"use client";
import { useEffect, useRef, useState } from "react";
import type {
  CrmBank,
  CrmDepositProduct,
  CrmDepositOfferVersion
} from "@bank-scanner/contracts/crm-catalog";
import type { CrmProductDraft, ProductEditorValues } from "@bank-scanner/contracts/product-editor";
import { productModalPath } from "@bank-scanner/contracts/product-editor";
import { ProductActionDialog } from "./product-feedback";
import { ProductEditorIcon } from "./product-editor-icon";
import { DepositProductForm } from "./deposit-product-form";
import { ProductAiFill } from "./product-ai-fill";
import {
  initialProductEditorValues,
  normalizeProductEditorValues
} from "../lib/product-editor-values";
import { ProductDraftQueue } from "../lib/product-draft-queue";
import { tableRows } from "../lib/rate-table-model";
import { apiRequest, ApiRequestError } from "../lib/api";
import { safeRandomUUID } from "../lib/safe-uuid";
import { getPublicSiteOrigin } from "../lib/site-url";
import "./product-editor.css";

interface Backup {
  publicId: string;
  values: ProductEditorValues;
  revision: string | null;
}
export function ProductEditor({
  banks,
  product,
  version,
  draft,
  newDraftPublicId,
  canWrite,
  canPublish,
  csrfToken,
  userId,
  onCancel,
  onNotice
}: {
  banks: CrmBank[];
  product: CrmDepositProduct | null;
  version: CrmDepositOfferVersion | null;
  draft: CrmProductDraft | null;
  newDraftPublicId?: string | undefined;
  canWrite: boolean;
  canPublish: boolean;
  csrfToken: string;
  userId: string;
  onCancel: () => void;
  onNotice: (message: string) => void;
}) {
  const cacheKey = `procentplus:product-editor:${userId}:${draft?.publicId ?? product?.publicId ?? newDraftPublicId ?? "new"}`;
  const [initial] = useState(() => {
    let backup: Backup | null = null;
    try {
      const raw = localStorage.getItem(cacheKey);
      if (raw) {
        const v = JSON.parse(raw) as Backup;
        if (v.values?.schemaVersion === 1 && v.publicId)
          backup = { ...v, values: normalizeProductEditorValues(v.values) };
      }
    } catch {
      /* Server and restricted storage have no backup. */
    }
    return {
      publicId: draft?.publicId ?? newDraftPublicId ?? backup?.publicId ?? safeRandomUUID(),
      values: normalizeProductEditorValues(
        backup?.values ?? draft?.values ?? initialProductEditorValues(product, version)
      ),
      backup
    };
  });
  const [storedValues, setValues] = useState(initial.values);
  const values = normalizeProductEditorValues(storedValues);
  const latest = useRef(values);
  const [queueState, setQueueState] = useState({
    busy: false,
    dirty: false,
    error: null as string | null
  });
  const queueRef = useRef<ProductDraftQueue | null>(null);
  const [editing, setEditing] = useState((!draft && !product) || !!initial.backup);
  const [savingBusy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiPanelRevision, setAiPanelRevision] = useState(0);
  const busy = savingBusy || aiBusy;
  const [aiUndo, setAiUndo] = useState<{ before: ProductEditorValues; after: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [confirm, setConfirm] = useState<"archived" | "deleted" | null>(null);
  const [record, setRecord] = useState(draft);
  const [recovering, setRecovering] = useState(!!initial.backup);
  const [recoveryConflict, setRecoveryConflict] = useState(false);
  const [serverCopy, setServerCopy] = useState<CrmProductDraft | null>(draft);
  const canonicalKey = `procentplus:product-editor:${userId}:${initial.publicId}`;
  const saveBackup = () => {
    try {
      const backup = JSON.stringify({
        publicId: initial.publicId,
        values: latest.current,
        revision: queueRef.current?.saved?.revision ?? null
      });
      localStorage.setItem(cacheKey, backup);
      localStorage.setItem(canonicalKey, backup);
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  };
  function getQueue(): ProductDraftQueue {
    if (queueRef.current === null) {
      queueRef.current = new ProductDraftQueue(
        draft,
        draft?.productPublicId ?? product?.publicId ?? null,
        (input) =>
          apiRequest<CrmProductDraft>(
            `/crm/product-editor-drafts/${initial.publicId}`,
            { method: "PUT", body: JSON.stringify(input) },
            csrfToken
          ),
        () => {
          const queue = queueRef.current!;
          if (queue.saved) setRecord(queue.saved);
          if (!queue.dirty) {
            try {
              localStorage.removeItem(cacheKey);
              localStorage.removeItem(canonicalKey);
            } catch {}
          } else saveBackup();
          setQueueState({ busy: queue.busy, dirty: queue.dirty, error: queue.error });
        }
      );
    }
    return queueRef.current;
  }
  const restored = useRef(false);
  async function recover() {
    const queue = getQueue();
    if (!initial.backup || !canWrite) {
      setRecovering(false);
      return;
    }
    setRecovering(true);
    setActionError(null);
    try {
      let remote: CrmProductDraft | null = null;
      try {
        remote = await apiRequest<CrmProductDraft>(
          `/crm/product-editor-drafts/${initial.publicId}`
        );
      } catch (error) {
        if (!(error instanceof ApiRequestError) || error.status !== 404) throw error;
      }
      setServerCopy(remote);
      if (remote) {
        queue.saved = remote;
        setRecord(remote);
      }
      if (
        remote &&
        (remote.status !== "draft" ||
          (initial.backup.revision !== remote.revision &&
            JSON.stringify(initial.backup.values) !== JSON.stringify(remote.values)))
      ) {
        setRecoveryConflict(true);
        setEditing(false);
        return;
      }
      if (remote && JSON.stringify(initial.backup.values) === JSON.stringify(remote.values)) {
        localStorage.removeItem(cacheKey);
        localStorage.removeItem(canonicalKey);
      } else queue.enqueue(initial.values);
    } catch (error) {
      setRecoveryConflict(true);
      setActionError(
        error instanceof Error ? error.message : "Не удалось проверить сохранённую версию."
      );
    } finally {
      setRecovering(false);
    }
  }
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    queueMicrotask(() => {
      void recover();
      if (!draft && !product && !initial.backup && canWrite) saveBackup();
    });
    // Recovery runs once per mounted editor; subsequent changes use the write queue.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function useServerCopy() {
    const queue = getQueue();
    const remote = serverCopy;
    if (!remote) return;
    // Preserve the conflicting copy before replacing the on-screen values.
    try {
      localStorage.setItem(`${canonicalKey}:conflict`, JSON.stringify(initial.backup));
      localStorage.removeItem(cacheKey);
      localStorage.removeItem(canonicalKey);
    } catch {
      setStorageError(true);
      return;
    }
    queue.saved = remote;
    latest.current = remote.values;
    setValues(remote.values);
    setRecord(remote);
    setRecoveryConflict(false);
    setActionError(null);
    setEditing(false);
  }
  function downloadLocalCopy() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(latest.current, null, 2)], { type: "application/json" })
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "product-local-draft.json";
    link.click();
    URL.revokeObjectURL(url);
  }
  useEffect(() => {
    const protect = (event: BeforeUnloadEvent) => {
      if (queueRef.current?.dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, []);
  function change(patch: Partial<ProductEditorValues>) {
    const next = normalizeProductEditorValues({ ...latest.current, ...patch });
    latest.current = next;
    setValues(next);
    saveBackup();
    getQueue().enqueue(next);
  }
  async function save(close = false) {
    const queue = getQueue();
    setBusy(true);
    setActionError(null);
    try {
      if (!queue.saved && !queue.dirty) queue.enqueue(latest.current);
      await queue.flush();
      setEditing(false);
      onNotice("Черновик сохранён.");
      if (close) onCancel();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Не удалось сохранить.");
    } finally {
      setBusy(false);
    }
  }
  async function transition(status: CrmProductDraft["status"]) {
    const queue = getQueue();
    setBusy(true);
    setActionError(null);
    try {
      if (!queue.saved) queue.enqueue(latest.current);
      const saved = await queue.flush();
      if (!saved) throw new Error("Карточка ещё не сохранена.");
      const updated = await apiRequest<CrmProductDraft>(
        `/crm/product-editor-drafts/${initial.publicId}/status`,
        { method: "PATCH", body: JSON.stringify({ revision: saved.revision, status }) },
        csrfToken
      );
      queue.saved = updated;
      setRecord(updated);
      setEditing(false);
      setConfirm(null);
      try {
        localStorage.removeItem(cacheKey);
        localStorage.removeItem(canonicalKey);
      } catch {}
      onNotice(
        status === "deleted"
          ? "Карточка перемещена в корзину."
          : status === "archived"
            ? "Карточка перенесена в архив."
            : "Карточка восстановлена в черновики."
      );
      if (status !== "draft") onCancel();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Не удалось изменить статус.");
    } finally {
      setBusy(false);
    }
  }

  async function permanentDelete() {
    const productName = values.name.trim() || "Без названия";
    if (
      !window.confirm(
        `Полностью удалить карточку «${productName}» из базы данных?\n\nЭто действие необратимо: запись, все связанные ставки и версии будут удалены навсегда.`
      )
    ) {
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await apiRequest(
        `/crm/product-editor-drafts/${initial.publicId}`,
        { method: "DELETE" },
        csrfToken
      );
      try {
        localStorage.removeItem(cacheKey);
        localStorage.removeItem(canonicalKey);
      } catch {}
      onNotice("Карточка полностью удалена из базы данных.");
      onCancel();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Не удалось удалить карточку из базы данных."
      );
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    setBusy(true);
    setActionError(null);
    try {
      const queue = getQueue();
      const normalized = {
        ...latest.current,
        rates: tableRows(
          latest.current.rates,
          banks.find((b) => b.publicId === latest.current.bankPublicId)?.name ?? ""
        )
      };
      if (JSON.stringify(normalized) !== JSON.stringify(latest.current)) {
        latest.current = normalized;
        setValues(normalized);
        queue.enqueue(normalized);
      } else if (!queue.saved && !queue.dirty) queue.enqueue(normalized);
      const saved = await queue.flush();
      if (!saved) throw new Error("Карточка ещё не сохранена.");
      const updated = await apiRequest<CrmProductDraft>(
        `/crm/product-editor-drafts/${initial.publicId}/publish`,
        { method: "POST", body: JSON.stringify({ revision: saved.revision }) },
        csrfToken
      );
      queue.saved = updated;
      setRecord(updated);
      setEditing(false);
      try {
        localStorage.removeItem(cacheKey);
        localStorage.removeItem(canonicalKey);
      } catch {
        setStorageError(true);
      }
      onNotice("Карточка опубликована на сайте.");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Не удалось опубликовать.");
    } finally {
      setBusy(false);
    }
  }
  const status = record?.status ?? "draft";
  const locked =
    !canWrite || !editing || busy || recovering || recoveryConflict || status !== "draft";
  const error = actionError ?? queueState.error;
  const errorMessages =
    error
      ?.split(/\r?\n/)
      .map((message) => message.trim())
      .filter(Boolean) ?? [];
  const savingText = recovering
    ? "Проверяем локальную копию…"
    : recoveryConflict
      ? "Есть локальные изменения"
      : queueState.error
        ? "Не сохранено"
        : queueState.busy
          ? "Сохраняем…"
          : queueState.dirty
            ? "Есть несохранённые изменения"
            : record
              ? "Черновик сохранён"
              : "Изменения сохраняются автоматически";
  const selectedBank = banks.find((bank) => bank.publicId === values.bankPublicId);
  const published = !!(
    record?.publishedAt &&
    record.publishedRevision === record.revision &&
    !queueState.dirty
  );
  const publicHref = record?.offerPublicId
    ? new URL(productModalPath(record.offerPublicId), getPublicSiteOrigin()).href
    : null;
  function openConfirm(kind: "archived" | "deleted") {
    setActionError(null);
    setConfirm(kind);
  }
  async function copyLink(href: string, success: string) {
    try {
      await navigator.clipboard.writeText(href);
    } catch {
      const previous = document.activeElement as HTMLElement | null;
      const input = document.createElement("textarea");
      input.value = href;
      input.readOnly = true;
      input.style.position = "fixed";
      input.style.opacity = "0";
      document.body.append(input);
      try {
        input.select();
        if (!document.execCommand("copy")) throw new Error("Не удалось скопировать ссылку. Скопируйте адрес из строки браузера.");
      } finally {
        input.remove();
        previous?.focus();
      }
    }
    onNotice(success);
  }
  async function sharePublicLink() {
    if (!publicHref) return;
    setActionError(null);
    try {
      await copyLink(publicHref, "Ссылка на карточку на сайте скопирована.");
    } catch {
      setActionError("Не удалось скопировать ссылку. Откройте карточку на сайте и скопируйте адрес.");
    }
  }
  async function shareEditorLink() {
    const href = window.location.href;
    setBusy(true);
    setActionError(null);
    try {
      if (canWrite && ((!draft && !product) || queueRef.current?.dirty)) {
        const queue = getQueue();
        if (!queue.saved && !queue.dirty) queue.enqueue(latest.current);
        await queue.flush();
      }
      await copyLink(href, "Ссылка на карточку CRM скопирована. Для открытия нужен доступ в CRM.");
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message :
        "Не удалось скопировать ссылку. Скопируйте адрес из строки браузера.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="catalog-editor">
      <header className="catalog-editor__header product-editor-header">
        <button
          type="button"
          className="catalog-editor__back"
          disabled={busy || recovering}
          onClick={() => {
            if (getQueue().dirty) void save(true);
            else onCancel();
          }}
        >
          <ProductEditorIcon name="back" /> К продуктам
        </button>
        <div className="product-editor-toolbar">
          <div className="product-editor-identity">
            <span className="product-editor-bank-icon">
              <ProductEditorIcon name="bank" />
            </span>
            <div className="product-editor-heading">
              <h2>{values.name.trim() || "Новый продукт"}</h2>
              <div className="product-editor-meta">
                <span>{selectedBank?.name ?? "Банк не выбран"}</span>
                <span
                  className="product-editor-status-pill"
                  data-state={status !== "draft" ? status : published ? "published" : "draft"}
                >
                  {status === "archived"
                    ? "В архиве"
                    : status === "deleted"
                      ? "В корзине"
                      : published
                        ? "Опубликовано"
                        : "Черновик"}
                </span>
              </div>
            </div>
          </div>
          {canWrite && (
            <div className="product-editor-actions">
              {status === "draft" ? (
                <>
                  {canPublish && (
                    <button
                      type="button"
                      className="primary-button"
                      disabled={busy || recovering || recoveryConflict || published}
                      onClick={() => void publish()}
                    >
                      <ProductEditorIcon name="publish" />
                      {record?.publishedAt ? "Опубликовать изменения" : "Опубликовать"}
                    </button>
                  )}
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={busy || recovering || recoveryConflict}
                    onClick={() => {
                      if (editing) void save();
                      else setEditing(true);
                    }}
                  >
                    <ProductEditorIcon name={editing ? "save" : "edit"} />
                    {editing ? "Сохранить" : "Редактировать"}
                  </button>
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={busy || recovering || recoveryConflict}
                    onClick={() => openConfirm("archived")}
                  >
                    <ProductEditorIcon name="archive" />В архив
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="primary-button"
                    disabled={busy || recovering || recoveryConflict}
                    onClick={() => void transition("draft")}
                  >
                    Восстановить в черновики
                  </button>
                  {status === "deleted" && (
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={busy || recovering || recoveryConflict}
                      style={{
                        color: "#dc2626",
                        borderColor: "#fca5a5",
                        background: "#fff5f5"
                      }}
                      onClick={() => void permanentDelete()}
                    >
                      <ProductEditorIcon name="trash" />
                      Удалить из базы
                    </button>
                  )}
                </>
              )}
              {status !== "deleted" && (
                <button
                  type="button"
                  className="secondary-button product-editor-delete"
                  disabled={busy || recovering || recoveryConflict}
                  onClick={() => openConfirm("deleted")}
                >
                  <ProductEditorIcon name="trash" />
                  Удалить
                </button>
              )}
            </div>
          )}
        </div>
        <div className="product-editor-footer">
          <p className="product-editor-status" role="status">
            <span className="product-editor-save-dot" data-error={!!queueState.error} />
            {savingText}
            {record?.publishedAt && !published ? " · на сайте опубликована предыдущая версия" : ""}
          </p>
          <div className="product-editor-public-actions">
            <button
              type="button"
              disabled={busy || recovering || recoveryConflict}
              onClick={() => void shareEditorLink()}
            >
              <ProductEditorIcon name="copy" />
              Ссылка на карточку
            </button>
            {publicHref && (
              <>
                <a href={publicHref} target="_blank" rel="noreferrer">
                  <ProductEditorIcon name="external" />
                  Открыть на сайте
                </a>
                <button type="button" onClick={() => void sharePublicLink()}>
                  <ProductEditorIcon name="share" />
                  Поделиться на сайте
                </button>
              </>
            )}
          </div>
        </div>
        {recoveryConflict && (
          <div className="product-editor-error" role="alert">
            <p>
              Локальная копия отличается от серверной или сохранённая версия пока недоступна.
              Автосохранение приостановлено, чтобы не затереть изменения.
            </p>
            <button type="button" onClick={downloadLocalCopy}>
              Скачать локальную копию
            </button>
            {serverCopy ? (
              <button type="button" onClick={useServerCopy}>
                Загрузить серверную версию
              </button>
            ) : (
              <button type="button" disabled={recovering} onClick={() => void recover()}>
                Повторить проверку
              </button>
            )}
          </div>
        )}
        {error && (
          <div className="product-editor-error" role="alert">
            <p className="product-editor-error-heading">
              <ProductEditorIcon name="warning" />
              {errorMessages.length > 1 ? "Проверьте заполнение" : "Не удалось выполнить действие"}
            </p>
            <ol className="product-editor-error-list">
              {errorMessages.map((message, index) => (
                <li key={`${index}-${message}`}>
                  <span className="product-editor-error-number" aria-hidden="true">
                    {index + 1}
                  </span>
                  <span>{message}</span>
                </li>
              ))}
            </ol>
            {queueState.error && (
              <div className="product-editor-error-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void save()}
                  disabled={busy || recovering || recoveryConflict}
                >
                  Повторить сохранение
                </button>
              </div>
            )}
          </div>
        )}
        {storageError && (
          <p role="alert">
            Локальная копия недоступна. Дождитесь подтверждения сохранения перед закрытием страницы.
          </p>
        )}
      </header>
      <DepositProductForm
        aiFill={
          canWrite && status === "draft" ? (
            <>
              <ProductAiFill
                undoRevision={aiPanelRevision}
                values={values}
                disabled={locked}
                csrfToken={csrfToken}
                onBusy={setAiBusy}
                onApply={(proposal, baseline) => {
                  if (JSON.stringify(latest.current) !== baseline || locked) return false;
                  const before = structuredClone(latest.current);
                  change(proposal);
                  setAiUndo({ before, after: JSON.stringify(latest.current) });
                  onNotice(
                    "Предложение ИИ перенесено в черновик. Проверьте заполнение перед публикацией."
                  );
                  return true;
                }}
              />
              {aiUndo && (
                <div className="product-ai-fill__undo">
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={locked || JSON.stringify(values) !== aiUndo.after}
                    onClick={() => {
                      change(aiUndo.before);
                      setAiUndo(null);
                      setAiPanelRevision((revision) => revision + 1);
                      onNotice("Восстановлено заполнение до применения ИИ.");
                    }}
                  >
                    Отменить ИИ-заполнение
                  </button>
                  <small>Доступно, пока вы не внесли новые правки.</small>
                </div>
              )}
            </>
          ) : null
        }
        currencyCode={values.currencyCode}
        onCurrencyChange={(currencyCode) => change({ currencyCode })}
        accrualRules={values.accrualRules}
        interestPayment={values.interestPayment}
        onInterestPaymentChange={(interestPayment) => change({ interestPayment })}
        actionLinks={values.actionLinks}
        onActionLinksChange={(actionLinks) => change({ actionLinks })}
        banks={banks}
        bankPublicId={values.bankPublicId}
        onBankChange={(bankPublicId) => change({ bankPublicId })}
        productType={values.productType}
        onProductTypeChange={(productType) => change({ productType })}
        name={values.name}
        onNameChange={(name) => change({ name })}
        openingChannel={values.openingChannel}
        onOpeningChannelChange={(openingChannel) => change({ openingChannel })}
        residentOnly={values.residentOnly ?? true}
        onResidentOnlyChange={(residentOnly) => change({ residentOnly })}
        minAmountOnline={values.minAmountOnline}
        onMinAmountOnlineChange={(minAmountOnline) => change({ minAmountOnline })}
        minAmountAtm={values.minAmountAtm ?? null}
        onMinAmountAtmChange={(minAmountAtm) => change({ minAmountAtm })}
        minAmountBranch={values.minAmountBranch}
        onMinAmountBranchChange={(minAmountBranch) => change({ minAmountBranch })}
        rates={values.rates}
        onRatesChange={(rates) => change({ rates })}
        operations={values.operations}
        onOperationChange={(key, patch) =>
          change({
            operations: {
              ...latest.current.operations,
              [key]: { ...latest.current.operations[key], ...patch }
            }
          })
        }
        earlyClosure={values.earlyClosure}
        onEarlyClosureChange={(patch) =>
          change({ earlyClosure: { ...latest.current.earlyClosure, ...patch } })
        }
        disabled={locked}
      />
      {confirm && (
        <ProductActionDialog
          kind={confirm}
          name={values.name.trim() || "Новый продукт"}
          busy={busy || recovering || recoveryConflict}
          error={actionError}
          onCancel={() => setConfirm(null)}
          onConfirm={() => void transition(confirm)}
        />
      )}
    </div>
  );
}
