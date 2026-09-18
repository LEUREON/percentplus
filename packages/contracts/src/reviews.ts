
export interface PublicBankReviewComment {
  publicId: string;
  author: {
    displayName: string;
    isBankEmployee?: boolean;
  };
  body: string;
  createdAt: string;
  likes: number;
  dislikes: number;
  userReaction: "like" | "dislike" | null;
}
export type BankReviewStatus = "pending" | "published" | "rejected";

export interface PublicBankReview {
  author: {
    displayName: string;
  };
  body: string;
  cons: string | null;
  createdAt: string;
  digitalRating: number;
  openingRating: number;
  publicId: string;
  productRating: number;
  pros: string | null;
  rating: number;
  serviceRating: number;
  title: string;
  likes: number;
  dislikes: number;
  userReaction: "like" | "dislike" | null;
  comments: PublicBankReviewComment[];
  transparencyRating: number;
}

export interface BankReviewSummary {
  averageRating: string | null;
  distribution: Record<"1" | "2" | "3" | "4" | "5", number>;
  totalCount: number;
}

export interface BankReviewsResponse {
  items: PublicBankReview[];
  summary: BankReviewSummary;
}

export interface CustomerBankReview {
  body: string;
  cons: string | null;
  createdAt: string;
  digitalRating: number;
  moderationNote: string | null;
  openingRating: number;
  publicId: string;
  productRating: number;
  pros: string | null;
  rating: number;
  serviceRating: number;
  status: BankReviewStatus;
  title: string;
  transparencyRating: number;
}

export interface CreateBankReviewRequest {
  body: string;
  cons?: string;
  digitalRating: number;
  openingRating: number;
  productRating: number;
  pros?: string;
  serviceRating: number;
  title: string;
  transparencyRating: number;
}
