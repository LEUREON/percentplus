export interface CustomerUser {
  avatarUrl: string | null;
  displayName: string;
  email: string;
  publicId: string;
}

export interface CustomerAuthResponse {
  expiresAt: string;
  user: CustomerUser;
}

export type CustomerMeResponse = CustomerAuthResponse;

export interface CustomerRegisterRequest {
  displayName: string;
  email: string;
  password: string;
}

export interface CustomerLoginRequest {
  email: string;
  password: string;
}

export interface CustomerProfileUpdateRequest {
  displayName: string;
  email: string;
}

export interface CustomerPasswordUpdateRequest {
  currentPassword: string;
  newPassword: string;
}

export interface CustomerAvatarUploadRequest {
  dataBase64: string;
  fileName: string;
  mimeType: "image/png" | "image/webp";
}
