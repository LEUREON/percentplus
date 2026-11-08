"use client";
import { useEffect, useRef, useState } from "react";
import type {
  AiAuditorSettings,
  TestConnectionResponse
} from "@bank-scanner/contracts/ai-rate-auditor";
import { apiRequest } from "../lib/api";
import {
  AI_AUDITOR_LIMITS,
  AI_CONNECTION_TEST_TIMEOUT_MS,
  AI_LONG_DOCUMENT_SETTINGS
} from "@bank-scanner/contracts/ai-rate-auditor";
type Props = {
  initial: AiAuditorSettings;
  csrfToken: string;
  canAutoApply: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
};
export function AiRateSettings({ initial, csrfToken, canAutoApply, onClose, onSaved }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const patch = (value: Partial<AiAuditorSettings>) => setForm((old) => ({ ...old, ...value }));
  const schedule = (value: Partial<AiAuditorSettings["schedule"]>) =>
    setForm((old) => ({ ...old, schedule: { ...old.schedule, ...value } }));
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const { autoApplyChanges, ...settings } = form;
      delete settings.checkConditions;
      await apiRequest(
        "/crm/ai-rate-auditor/settings",
        {
          method: "PATCH",
          body: JSON.stringify({
            ...settings,
            ...(canAutoApply ? { autoApplyChanges } : {}),
            autoUpdateDrafts: false
          })
        },
        csrfToken
      );
      await onSaved();
      onClose();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Не удалось сохранить настройки");
    } finally {
      setBusy(false);
    }
  };
  const test = async (reserve = false) => {
    setBusy(true);
    setMessage("");
    try {
      const result = await apiRequest<TestConnectionResponse>(
        "/crm/ai-rate-auditor/test-connection",
        {
          method: "POST",
          body: JSON.stringify({
            provider: form.provider,
            apiKey: reserve ? form.reserveApiKey ?? "" : form.apiKey,
            baseUrl: reserve ? form.reserveBaseUrl ?? "" : form.baseUrl,
            model: form.model,
            ...(reserve ? { reserve: true } : {})
          })
        },
        csrfToken,
        AI_CONNECTION_TEST_TIMEOUT_MS + 10_000
      );
      setMessage(
        `${result.message}${result.error ? `: ${result.error}` : ""} · ${result.latencyMs} мс`
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Ошибка подключения");
    } finally {
      setBusy(false);
    }
  };
  return (
    <dialog
      ref={dialog}
      className="air-dialog"
      onCancel={onClose}
      aria-labelledby="air-settings-title"
    >
      <form onSubmit={save}>
        <header>
          <div>
            <h2 id="air-settings-title">Настройки проверки ставок</h2>
            <p>Подключение, сверка условий, расписание и применение подтверждённых ставок.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Закрыть настройки">
            Закрыть
          </button>
        </header>
        <fieldset disabled={busy}>
          <h3>Подключение</h3>
          <div className="air-fields">
            <label>
              Провайдер
              <select
                value={form.provider}
                onChange={(e) =>
                  patch({ provider: e.target.value as AiAuditorSettings["provider"] })
                }
              >
                <option value="gemini">Gemini</option>
                <option value="gemini_proxy">Прокси Gemini</option>
                <option value="openai_compatible">Совместимый API</option>
              </select>
            </label>
            <label>
              Модель
              <input
                required
                value={form.model}
                onChange={(e) => patch({ model: e.target.value })}
              />
            </label>
            <label className="air-wide">
              Адрес API
              <input
                type="url"
                required
                value={form.baseUrl}
                onChange={(e) => patch({ baseUrl: e.target.value })}
              />
            </label>
            <label className="air-wide">
              API-ключ
              <input
                type="password"
                autoComplete="new-password"
                value={form.apiKey}
                placeholder={
                  form.apiKeyConfigured
                    ? "Ключ сохранён. Пустое поле сохраняет его."
                    : "Введите ключ"
                }
                onChange={(e) => patch({ apiKey: e.target.value })}
              />
            </label>
          </div>
          <button type="button" onClick={() => void test()}>
            Проверить подключение
          </button>
          <h3>Отдельный шлюз для резерва</h3>
          <p>Автономный каталог сможет переключиться на этот адрес, если основной шлюз не отвечает. Модель задаётся в разделе «Резервная модель».</p>
          <div className="air-fields">
            <label className="air-wide">
              HTTPS-адрес резервного Gemini API
              <input type="url" value={form.reserveBaseUrl ?? ""}
                onChange={(e) => patch({ reserveBaseUrl: e.target.value })}
                placeholder="Пустое поле использует основной шлюз" />
            </label>
            {!!form.reserveBaseUrl?.trim() && (
              <label className="air-wide">
                API-ключ резервного шлюза
                <input type="password" autoComplete="new-password" value={form.reserveApiKey ?? ""}
                  onChange={(e) => patch({ reserveApiKey: e.target.value })}
                  placeholder={form.reserveApiKeyConfigured ? "Ключ сохранён" : "Введите отдельный ключ"} />
              </label>
            )}
          </div>
          {!!form.reserveBaseUrl?.trim() && (
            <button type="button" onClick={() => void test(true)}>Проверить резервное подключение</button>
          )}
          <h3>Режимы проверки</h3>
          <div className="air-mode-cards">
            <article>
              <strong>Автоматически · Только ставки</strong>
              <p>
                Один запрос на продукт, короткий ответ и низкая глубина анализа Gemini. Условия
                учитываются для сопоставления ставок, но отдельно не проверяются.
              </p>
            </article>
            <article>
              <strong>Вручную · Все ставки и условия</strong>
              <p>
                Проверка продукта, банка или всего каталога сверяет все заполненные условия в том же
                запросе. Одинаковые условия объединяются. Расхождения и сомнения попадут в отчёт;
                текст условий не меняется.
              </p>
            </article>
          </div>
          <h3>Применение</h3>
          <label className="air-check">
            <input
              type="checkbox"
              checked={!!form.autoApplyChanges}
              disabled={!canAutoApply}
              onChange={(e) => patch({ autoApplyChanges: e.target.checked })}
            />
            Автоматически применять подтверждённые изменения ставок
          </label>
          <p>
            При сомнении ставка остаётся прежней. Надбавка к ЦБ обновляется только по явно
            подтверждённой формуле или таблице фиксированных значений банка; итог пересчитывается по
            ставке ЦБ, используемой в карточке. Текст условий, названия, суммы, сроки и вид формулы
            не меняются.
          </p>
          <h3>Автоматическая проверка</h3>
          <label className="air-check">
            <input
              type="checkbox"
              checked={form.schedule.enabled}
              onChange={(e) => schedule({ enabled: e.target.checked })}
            />
            Проверять по расписанию
          </label>
          <div className="air-fields">
            <label>
              Периодичность
              <select
                value={form.schedule.frequency}
                onChange={(e) =>
                  schedule({
                    frequency: e.target.value as AiAuditorSettings["schedule"]["frequency"]
                  })
                }
              >
                <option value="daily">Ежедневно</option>
                <option value="weekly">В выбранные дни недели</option>
                <option value="monthly">Ежемесячно</option>
              </select>
            </label>
            <label>
              Время
              <input
                type="time"
                required
                value={form.schedule.timeOfDay}
                onChange={(e) => schedule({ timeOfDay: e.target.value })}
              />
            </label>
            <label>
              Часовой пояс
              <input
                required
                value={form.schedule.timezone ?? "Europe/Moscow"}
                onChange={(e) => schedule({ timezone: e.target.value })}
              />
            </label>
            {form.schedule.frequency === "monthly" && (
              <label>
                День месяца
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={form.schedule.dayOfMonth}
                  onChange={(e) => schedule({ dayOfMonth: Number(e.target.value) })}
                />
              </label>
            )}
            {form.schedule.frequency === "weekly" && (
              <fieldset className="air-weekdays air-wide">
                <legend>Дни проверки (можно выбрать несколько)</legend>
                {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((day, i) => (
                  <label className="air-check" key={day}>
                    <input
                      type="checkbox"
                      checked={form.schedule.daysOfWeek.includes(i + 1)}
                      onChange={(e) =>
                        schedule({
                          daysOfWeek: e.target.checked
                            ? [...new Set([...form.schedule.daysOfWeek, i + 1])].sort(
                                (a, b) => a - b
                              )
                            : form.schedule.daysOfWeek.filter((d) => d !== i + 1)
                        })
                      }
                    />
                    {day}
                  </label>
                ))}
                {!form.schedule.daysOfWeek.length && (
                  <p role="alert">Выберите хотя бы один день недели.</p>
                )}
              </fieldset>
            )}
            <label>
              Начало периода
              <input
                type="date"
                value={form.schedule.startDate ?? ""}
                onChange={(e) => schedule({ startDate: e.target.value })}
              />
            </label>
            <label>
              Конец периода
              <input
                type="date"
                value={form.schedule.endDate ?? ""}
                onChange={(e) => schedule({ endDate: e.target.value })}
              />
            </label>
          </div>
          <details>
            <summary>Дополнительные настройки</summary>
            <p>
              <button type="button" onClick={() => patch(AI_LONG_DOCUMENT_SETTINGS)}>
                Большие документы · PDF от 50 страниц
              </button>
            </p>
            <p>
              Установит ответ до 65 536 токенов, текст до 1 млн символов и ожидание 15 минут. Чтобы
              применить, сохраните настройки. PDF должен содержать распознанный текст; размер файла
              — до 25 МБ.
            </p>
            <div className="air-fields">
              <label>
                Лимит ответа
                <input
                  type="number"
                  min={256}
                  max={AI_AUDITOR_LIMITS.maxOutputTokens}
                  value={form.maxOutputTokens ?? 8192}
                  onChange={(e) => patch({ maxOutputTokens: Number(e.target.value) })}
                />
                <small>До 65 536 токенов. Доступный предел также зависит от модели и шлюза.</small>
              </label>
              <label>
                Лимит текста
                <input
                  type="number"
                  min={1000}
                  max={AI_AUDITOR_LIMITS.maxInputChars}
                  value={form.maxInputChars ?? 120000}
                  onChange={(e) => patch({ maxInputChars: Number(e.target.value) })}
                />
              </label>
              <label>
                Одновременных проверок
                <input
                  type="number"
                  min={1}
                  max={4}
                  value={form.concurrency ?? 2}
                  onChange={(e) => patch({ concurrency: Number(e.target.value) })}
                />
              </label>
              <label>
                Ожидание модели, секунд
                <input
                  type="number"
                  min={30}
                  max={AI_AUDITOR_LIMITS.maxModelTimeoutSeconds}
                  value={form.modelTimeoutSeconds ?? 180}
                  onChange={(e) => patch({ modelTimeoutSeconds: Number(e.target.value) })}
                />
                <small>
                  Общее время запроса и повторов: 30–1200 с (до 20 минут). После таймаута ставки
                  сохраняются.
                </small>
              </label>
              <label>
                Глубина ручного анализа
                <select
                  value={form.thinkingLevel ?? "medium"}
                  onChange={(e) =>
                    patch({ thinkingLevel: e.target.value as "low" | "medium" | "high" })
                  }
                >
                  <option value="low">Низкая</option>
                  <option value="medium">Средняя</option>
                  <option value="high">Высокая</option>
                </select>
              </label>
              <label className="air-wide">
                Общее дополнение к проверке (необязательно)
                <textarea
                  rows={4}
                  placeholder="Основной алгоритм уже встроен. При необходимости добавьте уточнение для всех продуктов."
                  value={form.defaultPrompt}
                  onChange={(e) => patch({ defaultPrompt: e.target.value })}
                />
                <small>
                  Проверка работает и с пустым полем. Дополнение уточняет поиск, не заменяя
                  встроенный алгоритм и ограничения.
                </small>
              </label>
            </div>
          </details>
        </fieldset>
        {message && (
          <p role="status" className="air-notice">
            {message}
          </p>
        )}
        <footer>
          <button type="button" onClick={onClose}>
            Отмена
          </button>
          <button
            className="air-primary"
            disabled={
              busy || (form.schedule.frequency === "weekly" && !form.schedule.daysOfWeek.length)
            }
            type="submit"
          >
            {busy ? "Подождите…" : "Сохранить настройки"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
