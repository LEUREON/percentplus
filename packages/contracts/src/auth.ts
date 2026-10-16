export const CRM_CSRF_COOKIE_NAME = "bank_scanner_crm_csrf";

export interface CrmAuthenticatedUser {
  displayName: string;
  email: string;
  permissions: string[];
  publicId: string;
  roles: string[];
}

export interface CrmLoginResponse {
  csrfToken: string;
  expiresAt: string;
  user: CrmAuthenticatedUser;
}

export interface CrmMeResponse {
  expiresAt: string;
  user: CrmAuthenticatedUser;
}

export interface CrmProfileUpdateRequest {
  currentPassword: string;
  displayName?: string;
  email?: string;
}

export interface CrmPasswordUpdateRequest {
  currentPassword: string;
  newPassword: string;
}
