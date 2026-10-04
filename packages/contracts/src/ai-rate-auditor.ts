export type AiAuditorProvider = "gemini" | "gemini_proxy" | "openai_compatible";

export type AiAuditStatus = "matched" | "mismatch" | "error" | "pending" | "not_checked";

export interface AiAuditorSchedule {
  enabled: boolean;
  frequency: "daily" | "weekly" | "monthly";
  daysOfWeek: number[]; // 1 = Monday, 7 = Sunday
  dayOfMonth: number; // 1 - 31
  timeOfDay: string; // "04:00"
}

export interface AiAuditorSettings {
  provider: AiAuditorProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
  temperature: number;
  schedule: AiAuditorSchedule;
  defaultPrompt: string;
  autoUpdateDrafts: boolean;
}

export interface DepositAiConfig {
  offerPublicId: string;
  productPublicId: string;
  bankName: string;
  productName: string;
  slug: string;
  sourceUrl: string;
  fileId?: string | null;
  fileName?: string | null;
  customPrompt: string;
  enabled: boolean;
  currentRate: number | null;
  minAmount?: string | null;
  minTermDays?: number | null;
  maxTermDays?: number | null;
  lastVerifiedAt?: string | null;
  lastStatus?: AiAuditStatus;
  lastResult?: AiAuditVerdict | null;
}

export interface AiAuditVerdict {
  status: "matched" | "mismatch" | "error";
  detectedRate: number | null;
  currentRate: number | null;
  difference: number | null;
  confidence: "high" | "medium" | "low";
  summary: string;
  sourceQuote: string;
  conditionsFound: string;
  recommendation: string;
  rawResponse?: string;
  sourceType: "url" | "file" | "text";
  sourceName: string;
  checkedAt: string;
  durationMs: number;
  error?: string | null;
}

export interface AiAuditRunItem {
  offerPublicId: string;
  bankName: string;
  productName: string;
  verdict: AiAuditVerdict;
}

export interface AiAuditLogEntry {
  timestamp: string;
  level: "info" | "warn" | "error";
  message: string;
  context?: Record<string, unknown> | undefined;
}

export interface AiAuditRunRecord {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  status: "running" | "completed" | "failed";
  triggeredBy: "manual_batch" | "manual_single" | "schedule";
  total: number;
  completed: number;
  matchedCount: number;
  mismatchCount: number;
  errorCount: number;
  items: AiAuditRunItem[];
  logs: AiAuditLogEntry[];
}

export type AiAuditStatusResponse = AiAuditorStatusResponse;

export interface AiAuditorStatusResponse {
  settings: AiAuditorSettings;
  scheduleStatus: {
    nextRunAt: string | null;
    lastRunAt: string | null;
    isRunning: boolean;
    currentRunId: string | null;
  };
  stats: {
    totalConfigured: number;
    matched: number;
    mismatched: number;
    errors: number;
    notChecked: number;
  };
  history: AiAuditRunRecord[];
  deposits: DepositAiConfig[];
  recentLogs: AiAuditLogEntry[];
}

export interface TestConnectionRequest {
  provider: AiAuditorProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
}

export interface TestConnectionResponse {
  success: boolean;
  message: string;
  latencyMs: number;
  modelDetails?: string;
  error?: string;
}

export interface VerifySingleDepositRequest {
  offerPublicId: string;
  customPrompt?: string;
  sourceUrl?: string;
  fileId?: string | null;
}

export interface UpdateDepositAiConfigRequest {
  offerPublicId: string;
  customPrompt?: string;
  sourceUrl?: string;
  fileId?: string | null;
  fileName?: string | null;
  enabled?: boolean;
}
