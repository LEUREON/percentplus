
import type { BankReviewStatus } from "./reviews.js";

export interface CrmBankReviewListItem {
  publicId: string;
  bankName: string;
  customer: { displayName: string; email: string };
  rating: number;
  title: string;
  body: string;
  status: BankReviewStatus;
  createdAt: string;
  likes: number;
  dislikes: number;
}

export interface CrmBankReviewPage {
  items: CrmBankReviewListItem[];
  nextCursor: string | null;
}
