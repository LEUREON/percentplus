import { BadRequestException } from "@nestjs/common";
import {
  DEFAULT_AUTOMATION_SETTINGS,
  type AutomationSettings
} from "@bank-scanner/contracts/catalog-automation";

export function automationSettings(
  raw: unknown,
  previous = DEFAULT_AUTOMATION_SETTINGS
): AutomationSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new BadRequestException("Некорректные настройки автоматизации.");
  const input = raw as Record<string, unknown>;
  const next = { ...previous };
  for (const key of [
    "enabled",
    "discoverProducts",
    "updateRates",
    "updateConditions",
    "archiveProducts",
    "documentFallbackEnabled"
  ] as const) {
    if (input[key] === undefined) continue;
    if (typeof input[key] !== "boolean")
      throw new BadRequestException(`Некорректное значение ${key}.`);
    next[key] = input[key];
  }
  if (input.mode !== undefined) {
    if (input.mode !== "review" && input.mode !== "automatic")
      throw new BadRequestException("Выберите режим автоматизации.");
    next.mode = input.mode;
  }
  if (input.documentFallbackModel !== undefined) {
    if (
      typeof input.documentFallbackModel !== "string" ||
      !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,199}$/.test(input.documentFallbackModel.trim())
    )
      throw new BadRequestException("Укажите ID резервной модели без адреса шлюза.");
    next.documentFallbackModel = input.documentFallbackModel.trim();
  }
  if (input.timeOfDay !== undefined) {
    if (typeof input.timeOfDay !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.timeOfDay))
      throw new BadRequestException("Укажите время в формате ЧЧ:ММ.");
    next.timeOfDay = input.timeOfDay;
  }
  if (input.timezone !== undefined) {
    if (typeof input.timezone !== "string" || input.timezone.length > 80)
      throw new BadRequestException("Некорректный часовой пояс.");
    try {
      new Intl.DateTimeFormat("en", { timeZone: input.timezone });
    } catch {
      throw new BadRequestException("Неизвестный часовой пояс.");
    }
    next.timezone = input.timezone;
  }
  for (const [key, maximum] of [
    ["maxTasksPerDay", 2000],
    ["maxAttempts", 5],
    ["maxProductsPerBank", 500],
    ["maxModelCallsPerDay", 10000]
  ] as const) {
    if (input[key] === undefined) continue;
    if (
      typeof input[key] !== "number" ||
      !Number.isInteger(input[key]) ||
      input[key] < 1 ||
      input[key] > maximum
    )
      throw new BadRequestException(`Допустимый диапазон ${key}: 1–${maximum}.`);
    next[key] = input[key];
  }
  if (input.excludedBankIds !== undefined) {
    if (
      !Array.isArray(input.excludedBankIds) ||
      input.excludedBankIds.length > 2000 ||
      input.excludedBankIds.some(
        (id) =>
          typeof id !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
      )
    )
      throw new BadRequestException("Некорректный список банков.");
    next.excludedBankIds = [...new Set(input.excludedBankIds as string[])];
  }
  if (next.updateConditions && !next.updateRates)
    throw new BadRequestException(
      "Для изменения условий включите обновление ставок: условия и таблица проверяются вместе."
    );
  if ((next.discoverProducts || next.updateConditions) && next.maxModelCallsPerDay < 8)
    throw new BadRequestException(
      "Для поиска продуктов и проверки условий установите минимум 8 запросов в день, чтобы завершить сверку одного продукта."
    );
  return next;
}

export function automationRetryDelay(attempt: number): number {
  return Math.min(60 * 60_000, 60_000 * 2 ** Math.max(0, attempt - 1));
}
