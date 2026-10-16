import type { AiAuditVerdict } from "@bank-scanner/contracts/ai-rate-auditor";
import { canApplyComparison } from "./ai-rate-application";

export function rateReportSummary(verdict: AiAuditVerdict) {
  const rows = (verdict.comparisons ?? []).filter((row) => row.unit === "percent");
  const total = Math.max(
    rows.length,
    verdict.scope === "rates_only" ? (verdict.coverage?.total ?? 0) : 0
  );
  const counts = { total, matched: 0, changed: 0, applied: 0, unverified: 0 };
  const recommendations: { title: string; text: string; tone: "info" | "warning" | "success" }[] =
    [];
  if (verdict.scope !== "rates_only") {
    counts.unverified = total;
    recommendations.push({
      title: "Запустите новую проверку",
      text: "Этот отчёт создан в старом режиме. Применять изменения из него нельзя.",
      tone: "warning"
    });
    return { counts, recommendations };
  }
  counts.unverified = total - rows.length;
  for (const row of rows) {
    if (row.status === "matched") counts.matched++;
    if (row.status === "mismatch") counts.changed++;
    if (row.status === "unverified") counts.unverified++;
    if (row.application) counts.applied++;
    if (row.applicationError) {
      recommendations.push({
        title: `${row.label}: применение не завершено`,
        text: row.applicationError,
        tone: "warning"
      });
    } else if (!row.application && row.status !== "matched") {
      const eligible = !verdict.error && verdict.status !== "error" && canApplyComparison(row);
      recommendations.push({
        title: `${row.label}: ${eligible ? "проверьте изменение" : "проверьте вручную"}`,
        text: eligible
          ? row.kind === "cbr_offset"
            ? "Надбавка подтверждена формулой или таблицей банка. Применение обновит надбавку и пересчитает итоговую ставку, сохранив остальные поля карточки."
            : "Ставка в источнике подтверждена. Сверьте значения в таблице и примените изменение, если оно актуально."
          : row.notAppliedReason ||
            row.explanation ||
            "Недостаточно данных для безопасного применения ставки.",
        tone: "warning"
      });
    }
  }
  if (verdict.error) {
    recommendations.unshift({
      title: "Проверка завершилась с ошибкой",
      text: "Изучите причину ошибки ниже и повторите проверку после её устранения.",
      tone: "warning"
    });
  } else if (
    !rows.length ||
    (verdict.status === "error" && !counts.unverified) ||
    counts.unverified > rows.filter((row) => row.status === "unverified").length
  ) {
    recommendations.unshift({
      title: "Проверка неполная",
      text: "Не для всех строк получено сравнение. Проверьте источник и повторите проверку.",
      tone: "warning"
    });
  } else if (!recommendations.length) {
    recommendations.push(
      counts.applied
        ? {
            title: "Подтверждённые изменения применены",
            text: "Отметки о публикации и исходные значения сохранены в таблице.",
            tone: "success"
          }
        : {
            title: "Изменения не требуются",
            text: "Проверенные ставки совпадают с источником и оставлены без изменений.",
            tone: "success"
          }
    );
  }
  const failedSources = verdict.sources?.filter((source) => source.status === "failed").length ?? 0;
  for (const condition of verdict.conditionReview?.checks ?? []) {
    if (condition.status !== "matched")
      recommendations.push({
        title: `${condition.label}: ${condition.status === "mismatch" ? "расхождение в условии" : "условие не подтверждено"}`,
        text: condition.explanation,
        tone: "warning"
      });
  }
  if (conditionReviewNeedsAttention(verdict)) {
    for (let index = recommendations.length - 1; index >= 0; index--)
      if (recommendations[index]?.title === "Изменения не требуются")
        recommendations.splice(index, 1);
  }
  if (failedSources || verdict.warnings?.length) {
    recommendations.push({
      title: "Обратите внимание на источники",
      text: failedSources
        ? `Не удалось прочитать источники: ${failedSources}. Подробности — в разделе «Проверенные источники».`
        : "Есть замечания к источникам. Ознакомьтесь с ними перед применением изменений.",
      tone: "info"
    });
  }
  return { counts, recommendations };
}

export const formatAuditTime = (value?: string | null) =>
  value
    ? new Date(value).toLocaleString("ru-RU", {
        timeZone: "Europe/Moscow",
        dateStyle: "short",
        timeStyle: "short"
      })
    : "Ещё не проверялся";
export function auditResultName(verdict?: AiAuditVerdict | null) {
  if (!verdict) return "Не проверен";
  if (verdict.scope !== "rates_only") return "Нужна новая проверка";
  if (verdict.error) return "Ошибка";
  if (conditionReviewNeedsAttention(verdict)) return "Проверьте условия";
  if (verdict.comparisons?.some((c) => c.status === "unverified" || c.applicationError))
    return "Требует внимания";
  if (verdict.comparisons?.some((c) => c.status === "mismatch" && !c.application))
    return "Ставка изменилась";
  if (verdict.comparisons?.some((c) => c.application)) return "Ставка обновлена";
  return verdict.status === "matched"
    ? "Без изменений"
    : verdict.status === "mismatch"
      ? "Ставка изменилась"
      : "Требует внимания";
}
export function conditionReviewNeedsAttention(verdict?: AiAuditVerdict | null): boolean {
  return (
    !!verdict?.conditionReview &&
    (verdict.conditionReview.changed > 0 || verdict.conditionReview.unverified > 0)
  );
}
export function downloadAuditReport(name: string, value: unknown) {
  const text = JSON.stringify(
    value,
    (key, item) =>
      /apiKey|authorization|password|secret|customPrompt/i.test(key) ? undefined : item,
    2
  );
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  URL.revokeObjectURL(url);
}
