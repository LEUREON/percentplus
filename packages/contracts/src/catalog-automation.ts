export type AutomationMode = "review" | "automatic";
export type AutomationTaskKind = "discover" | "refresh";
export interface AutomationSettings {
  revision: number;
  enabled: boolean;
  mode: AutomationMode;
  timeOfDay: string;
  timezone: string;
  discoverProducts: boolean;
  updateRates: boolean;
  updateConditions: boolean;
  archiveProducts: boolean;
  excludedBankIds: string[];
  maxTasksPerDay: number;
  maxAttempts: number;
  maxProductsPerBank: number;
  maxModelCallsPerDay: number;
  documentFallbackEnabled: boolean;
  documentFallbackModel: string;
}
export const DEFAULT_AUTOMATION_SETTINGS: AutomationSettings = {
  revision: 0,
  enabled: false,
  mode: "review",
  timeOfDay: "06:00",
  timezone: "Europe/Moscow",
  discoverProducts: true,
  updateRates: true,
  updateConditions: true,
  archiveProducts: true,
  excludedBankIds: [],
  maxTasksPerDay: 200,
  maxAttempts: 3,
  maxProductsPerBank: 50,
  maxModelCallsPerDay: 500,
  documentFallbackEnabled: false,
  documentFallbackModel: "gemini-3.1-pro"
};
export interface AutomationEvent {
  at: string;
  level: "info" | "warning" | "error";
  action: string;
  message: string;
  productName?: string;
  productPublicId?: string;
  sourceUrl?: string;
  details?: Record<string, unknown>;
}
export interface AutomationBank {
  publicId: string;
  name: string;
  websiteUrl: string | null;
}
export interface AutomationRun {
  id: string;
  trigger: "manual" | "schedule";
  status: "queued" | "running" | "completed" | "attention";
  createdAt: string;
  finishedAt: string | null;
  total: number;
  completed: number;
  failed: number;
}
export interface AutomationTask {
  id: string;
  runId: string;
  bankPublicId: string;
  bankName: string;
  kind: AutomationTaskKind;
  status: "queued" | "running" | "retry" | "completed" | "attention";
  attempts: number;
  nextAttemptAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  lastError: string | null;
  events: AutomationEvent[];
}
export interface AutomationStatus {
  settings: AutomationSettings;
  banks: AutomationBank[];
  runs: AutomationRun[];
  tasks: AutomationTask[];
  summary: {
    queued: number;
    running: number;
    attention: number;
    modelCallsToday: number;
    nextRunAt: string | null;
  };
}
