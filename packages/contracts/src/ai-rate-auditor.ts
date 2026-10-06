export type AiAuditorProvider = "gemini" | "gemini_proxy" | "openai_compatible";

export type AiAuditStatus = "matched" | "mismatch" | "error" | "pending" | "not_checked";

export interface AiAuditorSchedule {
  enabled: boolean;
  timezone?: string;
  startDate?: string;
  endDate?: string;
  frequency: "daily" | "weekly" | "monthly";
  daysOfWeek: number[]; // 1 = Monday, 7 = Sunday
  dayOfMonth: number; // 1 - 31
  timeOfDay: string; // "04:00"
}

export interface AiAuditorSettings {
  provider: AiAuditorProvider;
  apiKey: string;
  apiKeyConfigured?: boolean;
  clearApiKey?: boolean;
  baseUrl: string;
  model: string;
  temperature: number;
  thinkingLevel?: "low" | "medium" | "high";
  maxOutputTokens?: number;
  maxInputChars?: number;
  concurrency?: number;
  schedule: AiAuditorSchedule;
  defaultPrompt: string;
  autoUpdateDrafts: boolean;
  autoApplyChanges?: boolean;
}

export interface AiAuditTarget {
  id: string;
  label: string;
  kind: "base_rate" | "conditional_rate" | "conditions";
  before: number | string;
  unit: "percent" | "text";
  context: string;
}
export interface AiAuditComparison extends AiAuditTarget {
  application?: { appliedAt: string; appliedBy: string };
  after: number | string | null;
  status: "matched" | "mismatch" | "unverified";
  sourceId: string | null;
  sourceQuote: string;
  explanation: string;
}
export interface AiAuditSource {
  id: string;
  url: string;
  title: string;
  status: "loaded" | "failed";
  error?: string;
}
export interface AiAuditRunTarget {
  offerPublicId: string;
  bankName: string;
  productName: string;
  state: "queued" | "running" | "completed" | "cancelled" | "interrupted";
}
export interface AiAuditProgress {
  runId: string;
  total: number;
  completed: number;
  matched: number;
  mismatched: number;
  errors: number;
  targets?: AiAuditRunTarget[];
  items?: AiAuditRunItem[];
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
  currencyCode?: string | null;
  rateBands?: Array<Record<string, unknown>>;
  auditTargets?: AiAuditTarget[];
  minAmount?: string | null;
  minTermDays?: number | null;
  maxTermDays?: number | null;
  lastVerifiedAt?: string | null;
  lastStatus?: AiAuditStatus;
  lastResult?: AiAuditVerdict | null;
}

export interface AiAuditVerdict {
  cardPlan?: AiCardPlan;
  status: "matched" | "mismatch" | "error";
  detectedRate: number | null;
  currentRate: number | null;
  difference: number | null;
  confidence: "high" | "medium" | "low";
  summary: string;
  sourceQuote: string;
  conditionsFound: string;
  recommendation: string;
  comparisons?: AiAuditComparison[];
  coverage?: { total: number; verified: number; changed: number; unverified: number };
  discoveries?: Array<{
    label: string;
    description: string;
    sourceId: string;
    sourceQuote: string;
  }>;
  sources?: AiAuditSource[];
  rawResponse?: string;
  usage?: { inputTokens: number; outputTokens: number; weightedTokens: number };
  sourceHash?: string;
  warnings?: string[];
  sourceType: "url" | "file" | "text";
  sourceName: string;
  checkedAt: string;
  durationMs: number;
  error?: string | null;
}

export type AiCardChange = {
  application?: { appliedAt: string; appliedBy: string };
  id: string;
  label: string;
  sourceId: string;
  sourceQuote: string;
} & (
  | { type: "text"; targetId: string; value: string }
  | { type: "add_condition"; rowId: string | null; title: string; description: string }
  | { type: "remove_condition"; rowId: string | null; conditionId: string }
  | {
      type: "add_rate";
      rateKind?: "base" | "conditional";
      templateRowId: string;
      title: string;
      ratePercent: number;
      bonusPercent: number | null;
      conditionTitle: string;
      conditionText: string;
      termDays: number | null;
      amountFrom: number | null;
      amountTo: number | null;
      openingChannel: "any" | "online" | "branch";
    }
  | { type: "archive" }
);
export interface AiCardPlan {
  snapshotHash: string;
  changes: AiCardChange[];
  complete: boolean;
  autoEligible: boolean;
  warnings: string[];
  application?: { appliedAt: string; appliedBy: string };
  applyError?: string;
}
export interface ApplyAiCardRequest {
  changeId?: string;
  runId: string;
  offerPublicId: string;
}

export interface AiAuditRunItem {
  offerPublicId: string;
  bankName: string;
  productName: string;
  verdict: AiAuditVerdict;
  customPrompt?: string;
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
  status: "running" | "completed" | "failed" | "cancelled";
  triggeredBy: "manual_batch" | "manual_single" | "schedule";
  configuration?: {
    provider: AiAuditorProvider;
    model: string;
    defaultPrompt: string;
    maxOutputTokens: number;
  };
  total: number;
  completed: number;
  matchedCount: number;
  mismatchCount: number;
  errorCount: number;
  targets?: AiAuditRunTarget[];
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

export interface ApplyAiRateRequest {
  runId: string;
  offerPublicId: string;
  targetId: string;
  value?: number | string | null;
}
export interface ApplyAiRateResponse {
  appliedAt: string;
  alreadyApplied: boolean;
}

export interface DismissAiComparisonRequest {
  runId: string;
  offerPublicId: string;
  targetId?: string;
  changeId?: string;
}
export interface DismissAiComparisonResponse {
  dismissedAt: string;
}

export interface RemoveAiConditionRequest {
  runId: string;
  offerPublicId: string;
  targetId: string;
}
export interface RemoveAiConditionResponse {
  removedAt: string;
}

