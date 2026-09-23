export interface PublicBankReviewComment {
  publicId: string;
  replyTo?: { publicId: string | null; displayName: string } | null;
  author: {
    displayName: string;
    avatarUrl?: string | null;
    isBankEmployee?: boolean;
  };
  body: string;
  createdAt: string;
  likes: number;
  dislikes: number;
  userReaction: "like" | "dislike" | null;
  replies: PublicBankReviewComment[];
}
export type BankReviewStatus = "pending" | "published" | "rejected";
export const bankReviewSortOptions = ["newest", "positive", "negative", "most_rated"] as const;
export type BankReviewSort = (typeof bankReviewSortOptions)[number];

export interface PublicBankReview {
  author: {
    displayName: string;
    avatarUrl?: string | null;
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
  criteria?: Record<
    "productRating" | "openingRating" | "serviceRating" | "digitalRating" | "transparencyRating",
    number | null
  >;
  averageRating: string | null;
  distribution: Record<"1" | "2" | "3" | "4" | "5", number>;
  totalCount: number;
}

export interface BankReviewsResponse {
  items: PublicBankReview[];
  summary: BankReviewSummary;
}

export interface BankReviewActivity {
  ownedCommentIds: string[];
  reviews: Record<string, "like" | "dislike">;
  comments: Record<string, "like" | "dislike">;
}

export interface SetReactionRequest {
  type: "like" | "dislike" | "none";
}

export interface AddCommentRequest {
  body: string;
  parentId?: string;
}

export interface CustomerBankReview {
  updatedAt: string;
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

export interface UpdateCustomerBankReviewRequest extends CreateBankReviewRequest {
  updatedAt: string;
}
