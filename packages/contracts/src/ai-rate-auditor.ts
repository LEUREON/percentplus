import type { ProductOpeningChannel } from "./product-editor.js";
export { cbrOffsetEvidence, cbrOffsetDefinition } from "./cbr-offset.js";
export const AI_AUDITOR_LIMITS = {
  maxOutputTokens: 65_536,
  maxInputChars: 1_000_000,
  maxModelTimeoutSeconds: 1200,
  maxDocumentBytes: 25 * 1024 * 1024
} as const;
export const AI_DOCUMENT_BASE64_LIMIT = Math.ceil(AI_AUDITOR_LIMITS.maxDocumentBytes / 3) * 4;
export const AI_DOCUMENT_BODY_LIMIT = AI_DOCUMENT_BASE64_LIMIT + 1_000_000;
export const AI_LONG_DOCUMENT_SETTINGS = {
  maxOutputTokens: AI_AUDITOR_LIMITS.maxOutputTokens,
  maxInputChars: AI_AUDITOR_LIMITS.maxInputChars,
  modelTimeoutSeconds: 900
} as const;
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
  reserveBaseUrl?: string;
  reserveApiKey?: string;
  reserveApiKeyConfigured?: boolean;
  model: string;
  temperature: number;
  thinkingLevel?: "low" | "medium" | "high";
  maxOutputTokens?: number;
  maxInputChars?: number;
  modelTimeoutSeconds?: number;
  concurrency?: number;
  schedule: AiAuditorSchedule;
  defaultPrompt: string;
  autoUpdateDrafts: boolean;
  autoApplyChanges?: boolean;
  /** Legacy setting, retained for saved configurations. Run mode now controls review. */
  checkConditions?: boolean;
}

export interface AiAuditTarget {
  id: string;
  label: string;
  kind: "base_rate" | "conditional_rate" | "cbr_offset" | "conditions";
  before: number | string;
  unit: "percent" | "text";
  context: string;
}
export interface AiAuditComparison extends AiAuditTarget {
  confidence?: "high" | "medium" | "low";
  comparable?: boolean;
  evidenceVerified?: boolean;
  /** Independently matched source text defining how the signed table value is added to CBR. */
  cbrFormulaEvidence?: { sourceId: string; sourceQuote: string };
  notAppliedReason?: string;
  applicationError?: string;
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
  durationMs?: number;
  diagnostics?: AiAuditDiagnostics;
  error?: string;
}
export interface AiAuditRunTarget {
  offerPublicId: string;
  bankName: string;
  productName: string;
  state: "queued" | "running" | "completed" | "cancelled" | "interrupted";
  stage?: "sources" | "model";
  stageStartedAt?: string;
  stageTimeoutMs?: number;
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
  bankPublicId?: string;
  offerPublicId: string;
  productPublicId: string;
  bankName: string;
  productName: string;
  slug: string;
  sourceUrl: string;
  /** Empty means automatic selection from the product button or publication source. */
  sourceUrlOverride?: string;
  automaticSourceUrl?: string;
  sourceUrlOrigin?: "manual" | "button" | "published" | "none";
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

export interface AiAuditDiagnostics {
  stage: "sources" | "model";
  code?: string;
  networkPhase?: "dns" | "connect" | "headers" | "body";
  timeoutMs?: number;
  elapsedMs?: number;
}

export interface AiAuditVerdict {
  scope?: "rates_only";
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
  conditionReview?: {
    checks: AiAuditConditionCheck[];
    total: number;
    matched: number;
    changed: number;
    unverified: number;
    skipped: number;
  };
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
  timings?: { sourcesMs: number; modelMs: number };
  diagnostics?: AiAuditDiagnostics;
  error?: string | null;
}

export interface AiAuditConditionCheck {
  id: string;
  label: string;
  before: string;
  rateIds: string[];
  status: "matched" | "mismatch" | "unverified";
  sourceId: string | null;
  sourceQuote: string;
  additionalEvidence?: Array<{ sourceId: string; quote: string }>;
  explanation: string;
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
      openingChannel: ProductOpeningChannel;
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
  triggeredBy: "manual_batch" | "manual_single" | "manual_bank" | "schedule";
  bankPublicId?: string;
  bankName?: string;
  configuration?: {
    provider: AiAuditorProvider;
    model: string;
    defaultPrompt: string;
    maxOutputTokens: number;
    modelTimeoutSeconds?: number;
    checkConditions?: boolean;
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
  dailyStats?: {
    date: string;
    timezone: "Europe/Moscow";
    manual: AiAuditDaySummary;
    automatic: AiAuditDaySummary;
  };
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

export interface AiAuditDaySummary {
  products: number;
  checks: number;
  matched: number;
  changed: number;
  attention: number;
  applied: number;
  inputTokens: number;
  outputTokens: number;
}

const auditDayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Moscow",
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});
export function auditDayKey(value: string | Date = new Date()): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return auditDayFormatter.format(date);
}

/** Latest result per product; all actual requests contribute to the token totals. */
export function auditDaySummary(
  runs: AiAuditRunRecord[],
  day: string,
  mode: "manual" | "automatic" | "all"
): AiAuditDaySummary {
  const summary: AiAuditDaySummary = {
    products: 0,
    checks: 0,
    matched: 0,
    changed: 0,
    attention: 0,
    applied: 0,
    inputTokens: 0,
    outputTokens: 0
  };
  const latest = new Map<string, AiAuditVerdict>();
  const applications = new Set<string>();
  for (const run of runs) {
    if (mode !== "all" && (run.triggeredBy === "schedule") !== (mode === "automatic")) continue;
    for (const item of run.items) {
      const verdict = item.verdict;
      for (const comparison of verdict.comparisons ?? []) {
        if (comparison.application && auditDayKey(comparison.application.appliedAt) === day)
          applications.add(
            `${item.offerPublicId}:${comparison.id}:${comparison.application.appliedAt}`
          );
      }
      if (auditDayKey(verdict.checkedAt) !== day) continue;
      summary.checks++;
      summary.inputTokens += verdict.usage?.inputTokens ?? 0;
      summary.outputTokens += verdict.usage?.outputTokens ?? 0;
      const previous = latest.get(item.offerPublicId);
      if (!previous || Date.parse(verdict.checkedAt) > Date.parse(previous.checkedAt))
        latest.set(item.offerPublicId, verdict);
    }
  }
  summary.products = latest.size;
  for (const verdict of latest.values()) {
    const attention =
      verdict.scope !== "rates_only" ||
      !!verdict.error ||
      verdict.status === "error" ||
      !!verdict.conditionReview?.changed ||
      !!verdict.conditionReview?.unverified ||
      !!verdict.comparisons?.some(
        (comparison) => comparison.status === "unverified" || comparison.applicationError
      );
    if (attention) summary.attention++;
    if (
      verdict.comparisons?.some(
        (comparison) => comparison.status === "mismatch" && !comparison.application
      )
    )
      summary.changed++;
    if (verdict.status === "matched" && !attention) summary.matched++;
  }
  summary.applied = applications.size;
  return summary;
}

/** Keep today's complete statistics and separate automatic/manual report archives. */
export function retainedAuditRuns(
  runs: AiAuditRunRecord[],
  day = auditDayKey()
): AiAuditRunRecord[] {
  let manual = 0;
  let automatic = 0;
  return runs.filter((run) => {
    const position = run.triggeredBy === "schedule" ? ++automatic : ++manual;
    return (
      position <= 40 ||
      run.status === "running" ||
      auditDayKey(run.startedAt) === day ||
      run.items.some(
        (item) =>
          auditDayKey(item.verdict.checkedAt) === day ||
          item.verdict.comparisons?.some(
            (comparison) =>
              comparison.application && auditDayKey(comparison.application.appliedAt) === day
          )
      )
    );
  });
}

export const AI_CONNECTION_TEST_TIMEOUT_MS = 150_000;

export interface TestConnectionRequest {
  reserve?: boolean;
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
  errorCode?: string;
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

/** Private source documents retained for recurring AI checks. */
export interface AiAuditorDocumentFile {
  publicId: string;
  originalName: string;
  mimeType: string;
  byteSize: number;
  createdAt: string;
  usedBy: string[];
}
