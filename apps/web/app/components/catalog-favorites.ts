"use client";

import { useCallback, useSyncExternalStore } from "react";
import type {
  CustomerFavoritesResponse,
  FavoriteItem,
  FavoriteKind
} from "@bank-scanner/contracts/favorites";

import { publicApiRequest } from "../../lib/customer-api";

export type CatalogFavoriteKind = FavoriteKind;
export type CatalogFavoriteItem = FavoriteItem;

interface CatalogFavoritesState {
  favorites: CatalogFavoriteItem[];
  version: 1;
}

const storageKey = "bank-scanner:catalog-favorites:v1";
const legacyStorageKey = "bank-scanner:catalog-selection:v1";
const favoritesEvent = "bank-scanner:catalog-favorites";
const emptyFavorites: CatalogFavoritesState = { favorites: [], version: 1 };
let authenticated = false;
let cachedFavorites: CatalogFavoritesState | undefined;

function isFavoriteItem(value: unknown): value is CatalogFavoriteItem {
  if (
    typeof value !== "object" ||
    value === null ||
    !("publicId" in value) ||
    typeof value.publicId !== "string" ||
    !("kind" in value) ||
    (value.kind !== "deposit" && value.kind !== "investment") ||
    !("name" in value) ||
    typeof value.name !== "string" ||
    !("bankName" in value) ||
    typeof value.bankName !== "string" ||
    !("href" in value) ||
    typeof value.href !== "string"
  ) {
    return false;
  }

  if (value.kind === "deposit") {
    try {
      const url = new URL(value.href, "https://bank-scanner.local");
      return (
        url.pathname.startsWith("/deposits/") ||
        (url.pathname === "/deposits" && url.searchParams.has("modal"))
      );
    } catch {
      return false;
    }
  }

  return value.href.startsWith("/investments/");
}

function parseFavorites(value: string | null): CatalogFavoritesState | null {
  try {
    const parsed: unknown = JSON.parse(value ?? "null");
    if (typeof parsed !== "object" || parsed === null || !("favorites" in parsed)) return null;

    return {
      favorites: Array.isArray(parsed.favorites)
        ? parsed.favorites.filter(isFavoriteItem).slice(0, 100)
        : [],
      version: 1
    };
  } catch {
    return null;
  }
}

function readFavorites(): CatalogFavoritesState {
  if (typeof window === "undefined") return emptyFavorites;

  try {
    return (
      parseFavorites(window.localStorage.getItem(storageKey)) ??
      parseFavorites(window.localStorage.getItem(legacyStorageKey)) ??
      emptyFavorites
    );
  } catch {
    // Browser privacy settings can deny storage entirely. Keep this page usable.
    return cachedFavorites ?? emptyFavorites;
  }
}

function getSnapshot(): CatalogFavoritesState {
  cachedFavorites ??= readFavorites();
  return cachedFavorites;
}

function getServerSnapshot(): CatalogFavoritesState {
  return emptyFavorites;
}

function subscribe(onStoreChange: () => void): () => void {
  const handleChange = (event: Event) => {
    if (
      event instanceof StorageEvent &&
      event.key !== storageKey &&
      event.key !== legacyStorageKey
    ) {
      return;
    }
    cachedFavorites = readFavorites();
    onStoreChange();
  };

  window.addEventListener("storage", handleChange);
  window.addEventListener(favoritesEvent, handleChange);
  return () => {
    window.removeEventListener("storage", handleChange);
    window.removeEventListener(favoritesEvent, handleChange);
  };
}

function saveFavorites(favorites: CatalogFavoriteItem[]): void {
  const next: CatalogFavoritesState = { favorites: favorites.slice(0, 100), version: 1 };
  cachedFavorites = next;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(next));
    window.localStorage.removeItem(legacyStorageKey);
  } catch {
    // Preserve the in-memory selection when persistence is unavailable.
  }
  window.dispatchEvent(new Event(favoritesEvent));
}

function updateFavorites(update: (current: CatalogFavoritesState) => CatalogFavoritesState): void {
  saveFavorites(update(getSnapshot()).favorites);
}

function preserveLocalFavoriteLinks(
  remote: CatalogFavoriteItem[],
  local: CatalogFavoriteItem[]
): CatalogFavoriteItem[] {
  const localByKey = new Map(
    local.map((item) => [`${item.kind}:${item.publicId}`, item.href] as const)
  );

  return remote.map((item) => ({
    ...item,
    href: localByKey.get(`${item.kind}:${item.publicId}`) ?? item.href
  }));
}

export async function setCatalogFavoritesAuthenticated(value: boolean): Promise<void> {
  authenticated = value;
  if (!value || typeof window === "undefined") return;

  const local = getSnapshot().favorites;
  try {
    const response = await publicApiRequest<CustomerFavoritesResponse>(
      "/favorites/merge",
      {
        body: JSON.stringify({
          favorites: local.map(({ kind, publicId }) => ({ kind, publicId }))
        }),
        method: "POST"
      },
      true
    );
    saveFavorites(preserveLocalFavoriteLinks(response.favorites, local));
  } catch {
    // The local copy remains usable if the API is temporarily unavailable.
  }
}

export function useCatalogFavorites() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const toggleFavorite = useCallback((item: CatalogFavoriteItem) => {
    // DEBUG
    if (typeof window !== "undefined" && window.location.search.includes("debug=1")) {
      alert("toggleFavorite called for " + item.publicId);
    }
    const before = getSnapshot().favorites;
    const selected = before.some(
      (favorite) => favorite.kind === item.kind && favorite.publicId === item.publicId
    );
    updateFavorites((current) => ({
      ...current,
      favorites: selected
        ? current.favorites.filter(
            (favorite) => favorite.kind !== item.kind || favorite.publicId !== item.publicId
          )
        : [...current.favorites, item]
    }));

    if (!authenticated) return;
    void publicApiRequest<CustomerFavoritesResponse>(
      `/favorites/${item.kind}/${item.publicId}`,
      { method: selected ? "DELETE" : "POST" },
      true
    )
      .then((response) =>
        saveFavorites(preserveLocalFavoriteLinks(response.favorites, getSnapshot().favorites))
      )
      .catch(() => saveFavorites(before));
  }, []);

  return { favorites: state.favorites, toggleFavorite };
}
