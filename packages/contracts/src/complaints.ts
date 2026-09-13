export interface BankComplaintAcceptedResponse {
  publicId: string;
  status: "accepted";
}

export interface CreateBankComplaintRequest {
  birthDate: string;
  body: string;
  fullName: string;
  personalDataConsent: true;
  phone: string;
}
