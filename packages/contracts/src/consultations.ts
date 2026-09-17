export type ConsultationKind = "financial" | "financial_selection" | "legal";

export type ConsultationTopic =
  | "claim_assistance"
  | "contract_review"
  | "deposit_selection"
  | "fees_and_charges"
  | "financial_plan"
  | "investment_products"
  | "portfolio_review"
  | "savings_strategy";

export type ConsultationStatus =
  "new" | "assigned" | "contacted" | "scheduled" | "completed" | "declined" | "spam";

export interface ConsultationAcceptedResponse {
  publicId: string;
  requestNumber: string;
  status: "accepted";
}

export interface ConsultationIntakeConfigResponse {
  consentVersion: string;
  enabled: boolean;
  operatorName: string;
}

export interface MaskedConsultationContact {
  email: string | null;
  name: string | null;
  phone: string | null;
}

export interface ConsultationAssignee {
  displayName: string;
  publicId: string;
}

export interface ConsultationAssigneeOption extends ConsultationAssignee {
  roleCodes: string[];
}

export interface CrmConsultationListItem {
  anonymizedAt: string | null;
  archivedAt: string | null;
  assignedTo: ConsultationAssignee | null;
  contact: MaskedConsultationContact;
  createdAt: string;
  desiredAmount: string | null;
  desiredTermDays: number | null;
  kind: ConsultationKind;
  nextContactAt: string | null;
  publicId: string;
  requestNumber: string;
  revision: string;
  status: ConsultationStatus;
  topics: ConsultationTopic[];
  flags: string[];
}

export type ConsultationActivityType =
  | "anonymized"
  | "assigned"
  | "closed"
  | "comment_added"
  | "contact_revealed"
  | "created"
  | "status_changed";

export interface CrmConsultationActivity {
  actor: ConsultationAssignee | null;
  createdAt: string;
  nextContactAt: string | null;
  publicId: string;
  status: ConsultationStatus | null;
  type: ConsultationActivityType;
}

export interface CrmConsultationComment {
  anonymizedAt: string | null;
  author: ConsultationAssignee | null;
  body: string | null;
  createdAt: string;
  publicId: string;
}

export interface CrmConsultationDetail extends CrmConsultationListItem {
  activity: CrmConsultationActivity[];
  closedAt: string | null;
  comments: CrmConsultationComment[];
  currencyCode: string | null;
  offerPublicId: string | null;
  preferredContactMethod: "email" | "phone";
  preferredContactTime: string | null;
  regionCode: string | null;
  visitorComment: string | null;
}

export interface CrmConsultationPage {
  items: CrmConsultationListItem[];
  nextCursor: string | null;
}

export interface RevealedConsultationContact {
  email: string | null;
  name: string;
  phone: string;
  preferredContactMethod: "email" | "phone";
  preferredContactTime: string | null;
}

export interface ConsultationFlagsInput {
  flags: string[];
  revision: string;
}
