import { NotFoundException } from "@nestjs/common";
import type {
  AiAuditorSettings,
  AiAuditRunRecord,
  DepositAiConfig
} from "@bank-scanner/contracts/ai-rate-auditor";
import { promptUrls } from "./source-discovery.js";

export function settingsForRun(
  settings: AiAuditorSettings,
  trigger: AiAuditRunRecord["triggeredBy"]
): AiAuditorSettings {
  return {
    ...settings,
    checkConditions: trigger !== "schedule",
    ...(trigger === "schedule" ? { thinkingLevel: "low" as const } : {})
  };
}

export function selectRunDeposits(
  deposits: DepositAiConfig[],
  trigger: AiAuditRunRecord["triggeredBy"],
  onlyErrors = false,
  bankPublicId?: string
): DepositAiConfig[] {
  if (
    trigger === "manual_bank" &&
    (!bankPublicId || !deposits.some((deposit) => deposit.bankPublicId === bankPublicId))
  )
    throw new NotFoundException("Банк или его опубликованные вклады не найдены");
  return deposits.filter(
    (deposit) =>
      (trigger !== "manual_bank" || deposit.bankPublicId === bankPublicId) &&
      (trigger !== "schedule" ||
        (deposit.enabled &&
          !!(deposit.sourceUrl || deposit.fileId || promptUrls(deposit.customPrompt).length))) &&
      (!onlyErrors || deposit.lastStatus === "error")
  );
}
