import { BadRequestException } from "@nestjs/common";
import type { AiAuditorSettings } from "@bank-scanner/contracts/ai-rate-auditor";
import { AI_AUDITOR_LIMITS } from "@bank-scanner/contracts/ai-rate-auditor";

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new BadRequestException("Ожидается объект настроек");
  return value as Record<string, unknown>;
}
export function boundedText(value: unknown, name: string, max: number): string {
  if (typeof value !== "string" || value.length > max)
    throw new BadRequestException(`Некорректное поле ${name} (не более ${max} символов)`);
  return value.trim();
}
export function publicId(value: unknown): string {
  const id = boundedText(value, "ID", 36);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))
    throw new BadRequestException("Некорректный ID");
  return id;
}
export function httpUrl(value: string, httpsOnly = false) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new BadRequestException("Некорректный URL");
  }
  if (
    !(httpsOnly ? ["https:"] : ["http:", "https:"]).includes(url.protocol) ||
    url.username ||
    url.password ||
    url.hash
  )
    throw new BadRequestException("Укажите HTTP(S) URL без пароля и фрагмента");
  return url;
}
export function sourceHttpUrl(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new BadRequestException("Некорректный URL");
  }
  // Page anchors only affect browser scrolling; they are never sent to the source server.
  url.hash = "";
  return httpUrl(url.href);
}
export function validateSettings(settings: AiAuditorSettings) {
  if (!["gemini", "gemini_proxy", "openai_compatible"].includes(settings.provider))
    throw new BadRequestException("Неизвестный провайдер");
  const url = httpUrl(boundedText(settings.baseUrl, "URL шлюза", 2000), true);
  if (url.search) throw new BadRequestException("Ключ и параметры нельзя указывать в URL шлюза");
  if (settings.provider === "gemini" && url.origin !== "https://generativelanguage.googleapis.com")
    throw new BadRequestException("Для другого адреса выберите сторонний шлюз");
  const reserveBaseUrl = boundedText(settings.reserveBaseUrl ?? "", "Адрес резервного шлюза", 2000);
  const reserveKey = boundedText(settings.reserveApiKey ?? "", "Ключ резервного шлюза", 2000);
  if (reserveBaseUrl) {
    const reserveUrl = httpUrl(reserveBaseUrl, true);
    if (reserveUrl.origin === url.origin || reserveUrl.search || reserveUrl.pathname.includes(":generateContent"))
      throw new BadRequestException("Резервному шлюзу нужен отдельный HTTPS-адрес без ключа, параметров и имени модели.");
    if (!reserveKey) throw new BadRequestException("Введите ключ резервного шлюза.");
  }
  if (!boundedText(settings.model, "Модель", 200)) throw new BadRequestException("Укажите модель");
  if (
    settings.thinkingLevel !== undefined &&
    !["low", "medium", "high"].includes(settings.thinkingLevel)
  )
    throw new BadRequestException("Неизвестный уровень рассуждения");
  boundedText(settings.apiKey, "API ключ", 2000);
  boundedText(settings.defaultPrompt, "Общий промпт", 16000);
  if (settings.autoApplyChanges !== undefined && typeof settings.autoApplyChanges !== "boolean")
    throw new BadRequestException("Некорректный режим автоматического применения");
  if (settings.checkConditions !== undefined && typeof settings.checkConditions !== "boolean")
    throw new BadRequestException("Некорректный режим проверки условий");
  for (const [name, value, min, max] of [
    ["Температура", settings.temperature, 0, 2],
    ["Лимит ответа", settings.maxOutputTokens ?? 8192, 256, AI_AUDITOR_LIMITS.maxOutputTokens],
    ["Лимит документа", settings.maxInputChars ?? 120000, 1000, AI_AUDITOR_LIMITS.maxInputChars],
    ["Параллельность", settings.concurrency ?? 2, 1, 4],
    [
      "Ожидание модели",
      settings.modelTimeoutSeconds ?? 180,
      30,
      AI_AUDITOR_LIMITS.maxModelTimeoutSeconds
    ]
  ] as const) {
    if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < min ||
      value > max ||
      (name !== "Температура" && !Number.isInteger(value))
    )
      throw new BadRequestException(`${name}: допустимо ${min}–${max}`);
  }
  if (settings.autoUpdateDrafts !== false)
    throw new BadRequestException(
      "Автоматическое изменение ставок не поддерживается: результаты требуют проверки"
    );
  const s = record(settings.schedule);
  if (
    typeof s.enabled !== "boolean" ||
    !["daily", "weekly", "monthly"].includes(String(s.frequency))
  )
    throw new BadRequestException("Некорректное расписание");
  if (typeof s.timeOfDay !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(s.timeOfDay))
    throw new BadRequestException("Время должно быть ЧЧ:ММ");
  if (
    !Array.isArray(s.daysOfWeek) ||
    s.daysOfWeek.some((d) => !Number.isInteger(d) || d < 1 || d > 7) ||
    (s.frequency === "weekly" && !s.daysOfWeek.length)
  )
    throw new BadRequestException("Выберите дни недели");
  if (!Number.isInteger(s.dayOfMonth) || Number(s.dayOfMonth) < 1 || Number(s.dayOfMonth) > 31)
    throw new BadRequestException("День месяца: 1–31");
  try {
    new Intl.DateTimeFormat("en", { timeZone: String(s.timezone ?? "Europe/Moscow") }).format();
  } catch {
    throw new BadRequestException("Неизвестный часовой пояс");
  }
  for (const name of ["startDate", "endDate"]) {
    const date = s[name];
    if (
      date !== undefined &&
      date !== "" &&
      (typeof date !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !Number.isFinite(Date.parse(`${date}T00:00:00Z`)) ||
        new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date)
    )
      throw new BadRequestException("Некорректная дата расписания");
  }
  if (s.startDate && s.endDate && String(s.startDate) > String(s.endDate))
    throw new BadRequestException("Дата окончания раньше начала");
}
