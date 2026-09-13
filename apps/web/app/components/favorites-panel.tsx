"use client";

import type { PublicDepositOfferDetails } from "@bank-scanner/contracts/catalog";
import { useEffect, useRef, useState } from "react";

import { useCatalogFavorites } from "./catalog-favorites";
import type { CatalogFavoriteItem } from "./catalog-favorites";
import { DepositOfferCard } from "./deposit-offer-card";
import { FavoriteButton } from "./favorite-button";
import { SystemIcon } from "./system-icon";
import { Button } from "./ui/button";

const favoriteCalculationAmount = 500_000;
const modalStateEvent = "bank-scanner:deposit-modal-state";

function favoriteIdentity(publicId: string): string {
  return publicId.length > 36 ? publicId.slice(0, 36) : publicId;
}

function matchesModal(favorite: CatalogFavoriteItem, modalPublicId: string | null): boolean {
  return (
    modalPublicId !== null &&
    favoriteIdentity(favorite.publicId) === favoriteIdentity(modalPublicId)
  );
}

function sameFavorite(left: CatalogFavoriteItem, right: CatalogFavoriteItem): boolean {
  return left.kind === right.kind && left.publicId === right.publicId;
}

function favoriteAmount(href: string): number {
  try {
    const value = new URL(href, "https://bank-scanner.local").searchParams.get("calcAmount");
    const amount = Number(value);
    return Number.isSafeInteger(amount) && amount > 0 ? amount : favoriteCalculationAmount;
  } catch {
    return favoriteCalculationAmount;
  }
}

function FavoriteReferenceCard({ favorite }: { favorite: CatalogFavoriteItem }) {
  const productKind = favorite.kind === "deposit" ? "Вклад или счёт" : "Инвестиционный продукт";

  return (
    <article className="favorite-reference-card">
      <div className="favorite-reference-card__identity">
        <span aria-hidden="true" className="favorite-reference-card__mark">
          {favorite.bankName.trim().charAt(0).toLocaleUpperCase("ru-RU") || "Б"}
        </span>
        <div>
          <span>{favorite.bankName}</span>
          <h3>{favorite.name}</h3>
          <small>{productKind}</small>
        </div>
      </div>
      <div className="favorite-reference-card__note">
        <span aria-hidden="true">
          <SystemIcon name="info" />
        </span>
        <div>
          <strong>Данные продукта обновляются</strong>
          <small>Актуальные условия доступны на странице предложения</small>
        </div>
      </div>
      <div className="favorite-reference-card__actions">
        <Button href={favorite.href}>Подробнее</Button>
        <FavoriteButton appearance="deposit" item={favorite} />
      </div>
    </article>
  );
}

export function FavoritesPanel() {
  const { favorites } = useCatalogFavorites();
  const retainedFavoritesRef = useRef(favorites);
  const [, setModalStateVersion] = useState(0);
  const [depositState, setDepositState] = useState<{
    items: Record<string, PublicDepositOfferDetails>;
    key: string;
  }>({ items: {}, key: "" });
  const modalPublicId =
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("modal");
  const retainedOpenFavorite = modalPublicId
    ? (favorites.find((favorite) => matchesModal(favorite, modalPublicId)) ??
      retainedFavoritesRef.current.find((favorite) => matchesModal(favorite, modalPublicId)))
    : undefined;
  const visibleFavorites =
    retainedOpenFavorite &&
    !favorites.some((favorite) => sameFavorite(favorite, retainedOpenFavorite))
      ? [...favorites, retainedOpenFavorite]
      : favorites;
  const depositIdsKey = visibleFavorites
    .filter(({ kind }) => kind === "deposit")
    .map(({ publicId }) => publicId)
    .join("|");
  const loading = depositIdsKey !== "" && depositState.key !== depositIdsKey;

  useEffect(() => {
    retainedFavoritesRef.current = visibleFavorites;
  }, [visibleFavorites]);

  useEffect(() => {
    const handleModalStateChange = () => setModalStateVersion((version) => version + 1);
    window.addEventListener(modalStateEvent, handleModalStateChange);
    return () => window.removeEventListener(modalStateEvent, handleModalStateChange);
  }, []);

  useEffect(() => {
    const publicIds = depositIdsKey === "" ? [] : depositIdsKey.split("|");
    if (publicIds.length === 0) return;

    const controller = new AbortController();
    let active = true;

    void Promise.all(
      publicIds.map(async (publicId) => {
        try {
          const response = await fetch(`/api/deposits/${encodeURIComponent(publicId)}`, {
            signal: controller.signal
          });
          if (!response.ok) return null;
          return (await response.json()) as PublicDepositOfferDetails;
        } catch {
          return null;
        }
      })
    ).then((items) => {
      if (!active) return;
      const nextItems: Record<string, PublicDepositOfferDetails> = {};
      for (const item of items) {
        if (item !== null) nextItems[item.publicId] = item;
      }
      setDepositState({ items: nextItems, key: depositIdsKey });
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [depositIdsKey]);

  if (visibleFavorites.length === 0) {
    return (
      <section aria-labelledby="favorites-empty-title" className="favorites-empty">
        <span aria-hidden="true" className="favorites-empty__icon">
          <SystemIcon name="heart" size="lg" />
        </span>
        <h2 id="favorites-empty-title">Здесь будут выбранные продукты</h2>
        <p>Отмечайте подходящие предложения сердцем, чтобы быстро вернуться к ним позже.</p>
        <Button href="/deposits">
          Перейти к вкладам
          <SystemIcon name="chevronRight" size="xs" />
        </Button>
      </section>
    );
  }

  return (
    <section aria-label="Сохранённые предложения" className="favorites-panel">
      <div className="catalog-offers favorites-offers">
        {loading && Object.keys(depositState.items).length === 0 ? (
          <div className="favorites-loading" role="status">
            <span />
            <span />
            <span />
            Загружаем сохранённые предложения…
          </div>
        ) : null}
        {visibleFavorites.map((favorite) => {
          const deposit =
            favorite.kind === "deposit" ? depositState.items[favorite.publicId] : undefined;

          return deposit === undefined ? (
            loading && favorite.kind === "deposit" ? null : (
              <FavoriteReferenceCard
                favorite={favorite}
                key={`${favorite.kind}-${favorite.publicId}`}
              />
            )
          ) : (
            <DepositOfferCard
              amount={favoriteAmount(favorite.href)}
              featured={false}
              item={deposit}
              key={favorite.publicId}
              savedHref={favorite.href}
            />
          );
        })}
      </div>
    </section>
  );
}
