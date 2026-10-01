"use client";
import { useEffect, useId, useState, type ReactNode } from "react";
import { SystemIcon, type SystemIconName } from "./system-icon";
import { FavoriteButton } from "./favorite-button";
import type { CatalogFavoriteItem } from "./catalog-favorites";
type DetailTone = "conditional" | "info" | "neutral" | "positive" | "unknown" | "warning";

export interface DetailItem {
  description?: string | null | undefined;
  details?: string[] | undefined;
  icon: SystemIconName;
  label: string;
  tone: DetailTone;
  value: React.ReactNode;
}

export function SummaryItem({
  accent = false,
  small = false,
  children,
  icon,
  label,
  note
}: {
  accent?: boolean;
  small?: boolean;
  children: ReactNode;
  icon: SystemIconName;
  label: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div
      className={`deposit-details-summary-item${accent ? " is-accent" : ""}${small ? " is-small" : ""}`}
    >
      <span aria-hidden="true" className="deposit-details-summary-icon">
        <SystemIcon name={icon} size="sm" />
      </span>
      <div className="deposit-details-summary-copy">
        <span>{label}</span>
        <strong>{children}</strong>
        {note && <small className="deposit-details-summary-note">{note}</small>}
      </div>
    </div>
  );
}

export function DetailCard({ item }: { item: DetailItem }) {
  return (
    <article className={`deposit-detail-card is-${item.tone}`} data-tone={item.tone}>
      <span className="deposit-detail-card-icon">
        <SystemIcon name={item.tone === "warning" ? "warning" : item.icon} size="md" />
      </span>
      <div className="deposit-detail-card-copy">
        <span>{item.label}</span>
        <strong>{item.value}</strong>
        {item.description ? <p>{item.description}</p> : null}
        {item.details?.length ? (
          <details>
            <summary>
              Подробнее об условии
              <SystemIcon name="chevronDown" size="xs" />
            </summary>
            <ul>
              {item.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </article>
  );
}

export function DetailSection({
  items,
  title,
  variant
}: {
  items: DetailItem[];
  title: string;
  variant: "interest" | "lifecycle" | "money" | "opening";
}) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="deposit-details-section">
      <h3 id={titleId}>{title}</h3>
      <div className={`deposit-detail-card-grid is-${variant}`}>
        {items.map((item) => (
          <DetailCard item={item} key={item.label} />
        ))}
      </div>
    </section>
  );
}

export function DepositSecondaryActions({
  bank,
  favoriteItem,
  shareHref,
  title
}: {
  bank: string;
  favoriteItem: CatalogFavoriteItem;
  shareHref: string;
  title: string;
}) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timeout = window.setTimeout(() => setCopied(false), 2_000);
    return () => window.clearTimeout(timeout);
  }, [copied]);

  async function handleShare() {
    const url = new URL(shareHref, window.location.origin).href;
    setCopyError(false);
    try {
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        const previous = document.activeElement as HTMLElement | null;
        const input = document.createElement("textarea");
        input.value = url;
        input.readOnly = true;
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.append(input);
        try {
          input.select();
          if (!document.execCommand("copy")) throw new Error("Copy failed");
        } finally {
          input.remove();
          previous?.focus();
        }
      }
      setCopied(true);
    } catch {
      setCopyError(true);
    }
  }

  return (
    <div className="deposit-details-secondary-actions">
      <button
        className="deposit-details-secondary-action"
        onClick={() => void handleShare()}
        type="button"
        title={`Поделиться: ${title} — ${bank}`}
      >
        <SystemIcon name="share" />
        <span aria-live="polite">
          {copyError ? "Не удалось скопировать" : copied ? "Ссылка скопирована" : "Поделиться"}
        </span>
      </button>
      <FavoriteButton appearance="modal" item={favoriteItem} />
    </div>
  );
}
