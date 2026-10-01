"use client";
import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { ProductEditorIcon } from "./product-editor-icon";
import "./product-feedback.css";

export function ProductToast({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, 6000);
    return () => window.clearTimeout(timer);
  }, [message, onDismiss]);
  return (
    <div className="product-toast" role="status" aria-live="polite">
      <span className="product-toast-icon">
        <ProductEditorIcon name="check" />
      </span>
      <div>
        <strong>Готово</strong>
        <p>{message}</p>
      </div>
      <button
        type="button"
        className="product-feedback-close"
        aria-label="Закрыть уведомление"
        onClick={onDismiss}
      >
        <ProductEditorIcon name="close" />
      </button>
    </div>
  );
}
export function ProductActionDialog({
  kind,
  name,
  busy,
  error,
  onCancel,
  onConfirm
}: {
  kind: "archived" | "deleted";
  name: string;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId(),
    descriptionId = useId();
  const panel = useRef<HTMLDivElement>(null),
    cancel = useRef<HTMLButtonElement>(null);
  const latest = useRef({ busy, onCancel });
  useEffect(() => {
    latest.current = { busy, onCancel };
  }, [busy, onCancel]);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    cancel.current?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (!latest.current.busy) latest.current.onCancel();
      }
      if (event.key !== "Tab") return;
      const nodes = Array.from(
        panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), [tabindex="0"]') ?? []
      );
      const first = nodes[0],
        last = nodes[nodes.length - 1];
      if (!first) {
        event.preventDefault();
        panel.current?.focus();
        return;
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", keydown);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", keydown);
      previous?.focus();
    };
  }, []);
  const deleting = kind === "deleted";
  return createPortal(
    <div
      className="product-action-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <div
        ref={panel}
        tabIndex={-1}
        className={`product-action-dialog${deleting ? " is-delete" : ""}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        aria-busy={busy}
      >
        <button
          type="button"
          className="product-feedback-close"
          aria-label="Закрыть подтверждение"
          disabled={busy}
          onClick={onCancel}
        >
          <ProductEditorIcon name="close" />
        </button>
        <span className="product-action-icon">
          <ProductEditorIcon name={deleting ? "trash" : "archive"} />
        </span>
        <h2 id={titleId}>{deleting ? "Переместить в корзину?" : "Перенести в архив?"}</h2>
        <p className="product-action-name">{name}</p>
        <p id={descriptionId}>
          {deleting
            ? "Карточка исчезнет с сайта и попадёт в корзину. Её можно будет восстановить."
            : "Карточка исчезнет с сайта и останется в архиве. Её можно будет вернуть в черновики."}
        </p>
        {error && (
          <p className="product-action-error" role="alert">
            {error}
          </p>
        )}
        <div className="product-action-buttons">
          <button
            ref={cancel}
            type="button"
            className="secondary-button"
            disabled={busy}
            onClick={onCancel}
          >
            Отмена
          </button>
          <button type="button" className="primary-button" disabled={busy} onClick={onConfirm}>
            {busy ? "Сохраняем…" : deleting ? "В корзину" : "В архив"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
