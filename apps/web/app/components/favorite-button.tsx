"use client";

import type { CatalogFavoriteItem } from "./catalog-favorites";
import { useCatalogFavorites } from "./catalog-favorites";
import { SystemIcon } from "./system-icon";

export function FavoriteButton({
  appearance = "catalog",
  item,
  showLabel = false
}: {
  appearance?: "catalog" | "deposit" | "modal";
  item: CatalogFavoriteItem;
  showLabel?: boolean;
}) {
  const { favorites, toggleFavorite } = useCatalogFavorites();
  const selected = favorites.some(
    (favorite) => favorite.kind === item.kind && favorite.publicId === item.publicId
  );
  return (
    <button
      aria-label={`${selected ? "Убрать" : "Добавить"} «${item.name}» ${selected ? "из избранного" : "в избранное"}`}
      aria-pressed={selected}
      className={
        appearance === "deposit"
          ? `deposit-favorite-button${selected ? " is-favorite" : ""}`
          : appearance === "modal"
            ? `deposit-details-secondary-action is-icon-only${selected ? " is-active" : ""}`
            : `catalog-favorite${showLabel ? " catalog-favorite--label" : ""}${selected ? " is-selected" : ""}`
      }
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        toggleFavorite(item);
      }}
      title={
        appearance === "modal"
          ? selected
            ? "В избранном — нажмите, чтобы убрать"
            : "Добавить в избранное"
          : undefined
      }
      type="button"
    >
      {appearance === "deposit" || appearance === "modal" ? (
        <SystemIcon name="heart" />
      ) : (
        <svg
          aria-hidden="true"
          style={{ pointerEvents: "none" }}
          fill={selected ? "currentColor" : "none"}
          viewBox="0 0 24 24"
        >
          <path d="M20.8 4.7a5.5 5.5 0 0 0-7.8 0L12 5.8l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21.4l7.8-7.8 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
        </svg>
      )}
      {showLabel ? <span>{selected ? "В избранном" : "В избранное"}</span> : null}
    </button>
  );
}
