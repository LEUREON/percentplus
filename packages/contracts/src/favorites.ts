export type FavoriteKind = "deposit" | "investment";

export interface FavoriteItemReference {
  kind: FavoriteKind;
  publicId: string;
}

export interface FavoriteItem extends FavoriteItemReference {
  bankName: string;
  href: string;
  name: string;
}

export interface CustomerFavoritesResponse {
  favorites: FavoriteItem[];
}

export interface MergeCustomerFavoritesRequest {
  favorites: FavoriteItemReference[];
}
