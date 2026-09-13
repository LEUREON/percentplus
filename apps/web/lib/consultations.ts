import type { ConsultationIntakeConfigResponse } from "@bank-scanner/contracts/consultations";

const apiBaseUrl = process.env.API_INTERNAL_URL ?? "http://127.0.0.1:4000/api/v1";

export async function getConsultationIntakeConfig(): Promise<ConsultationIntakeConfigResponse> {
  try {
    const response = await fetch(`${apiBaseUrl}/consultation-requests/config`, {
      cache: "no-store"
    });
    if (!response.ok) throw new Error("Consultation intake config is unavailable.");
    return (await response.json()) as ConsultationIntakeConfigResponse;
  } catch {
    return { consentVersion: "unavailable", enabled: false, operatorName: "" };
  }
}
