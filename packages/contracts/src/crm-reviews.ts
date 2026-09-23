
import type { BankReviewStatus, CreateBankReviewRequest } from "./reviews.js";

export interface CrmReviewBank { publicId: string; name: string }
export interface UpdateCrmReviewRequest extends CreateBankReviewRequest { updatedAt: string }
export type UpdatedCrmReview = Pick<CrmBankReviewListItem,
  "title" | "body" | "pros" | "cons" | "openingRating" | "productRating" | "serviceRating" |
  "digitalRating" | "transparencyRating" | "rating" | "updatedAt">;

export interface CrmBankReviewListItem {
  publicId: string;
  bankName: string;
  bankPublicId: string;
  customer: { displayName: string; email: string };
  rating: number;
  title: string;
  body: string;
  pros: string | null;
  cons: string | null;
  openingRating: number;
  productRating: number;
  serviceRating: number;
  digitalRating: number;
  transparencyRating: number;
  isNew: boolean;
  status: BankReviewStatus;
  createdAt: string;
  updatedAt: string;
  likes: number;
  dislikes: number;
}

export interface CrmBankReviewPage {
  items: CrmBankReviewListItem[];
  nextCursor: string | null;
}
