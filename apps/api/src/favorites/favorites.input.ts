import { BadRequestException } from "@nestjs/common";
import type {
  FavoriteItemReference,
  FavoriteKind,
  MergeCustomerFavoritesRequest
} from "@bank-scanner/contracts/favorites";

const publicIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseFavoriteKind(value: string): FavoriteKind {
  if (value !== "deposit" && value !== "investment") {
    throw new BadRequestException("Unsupported favorite type.");
  }
  return value;
}

export function parseFavoritePublicId(value: string): string {
  if (!publicIdPattern.test(value))
    throw new BadRequestException("Favorite identifier is invalid.");
  return value;
}

function parseReference(value: unknown): FavoriteItemReference | null {
  if (typeof value !== "object" || value === null || !("kind" in value) || !("publicId" in value)) {
    return null;
  }
  if (
    (value.kind !== "deposit" && value.kind !== "investment") ||
    typeof value.publicId !== "string" ||
    !publicIdPattern.test(value.publicId)
  ) {
    return null;
  }
  return { kind: value.kind, publicId: value.publicId };
}

export function parseMergeFavorites(value: unknown): MergeCustomerFavoritesRequest {
  if (typeof value !== "object" || value === null || !("favorites" in value)) {
    throw new BadRequestException("Favorites payload is invalid.");
  }
  if (!Array.isArray(value.favorites) || value.favorites.length > 100) {
    throw new BadRequestException("Favorites must contain no more than 100 items.");
  }
  const favorites = value.favorites.map(parseReference);
  if (favorites.some((item) => item === null)) {
    throw new BadRequestException("Favorites payload contains an invalid item.");
  }
  return { favorites: favorites as FavoriteItemReference[] };
}
