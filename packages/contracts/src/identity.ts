export type CrmUserStatus = "active" | "archived" | "blocked";

export interface CrmRoleSummary {
  assignable: boolean;
  code: string;
  description: string | null;
  name: string;
  permissions: string[];
  restrictionReason: string | null;
}

export interface CrmPermissionSummary {
  assignable: boolean;
  code: string;
  description: string | null;
  name: string;
  restrictionReason: string | null;
}

export interface CrmUserSummary {
  displayName: string;
  email: string;
  lastLoginAt: string | null;
  publicId: string;
  revision: string;
  roles: Array<Pick<CrmRoleSummary, "code" | "name">>;
  status: CrmUserStatus;
  updatedAt: string;
}

export interface CrmUserPage {
  items: CrmUserSummary[];
  nextCursor: string | null;
}
