"use client";
import { useEffect, useId, useRef, useState } from "react";
import type {
  AiProductDraftJob,
  AiProductDraftResponse,
  ProductEditorValues
} from "@bank-scanner/contracts/product-editor";
import { productActionUrl } from "@bank-scanner/contracts/product-editor";
import { AI_AUDITOR_LIMITS } from "@bank-scanner/contracts/ai-rate-auditor";
import { paymentLabel, rowTitle } from "@bank-scanner/contracts/product-editor-public";
import { AI_DRAFT_SECTIONS, mergeAiProductDraft } from "../lib/ai-product-draft";
import { apiRequest, ApiRequestError } from "../lib/api";
import { ProductEditorIcon } from "./product-editor-icon";
import "./product-ai-fill.css";

function variantsLabel(count: number) {
  const tail = count % 100;
  return tail >= 11 && tail <= 14
    ? "вариантов ставок"
    : count % 10 === 1
      ? "вариант ставки"
      : count % 10 >= 2 && count % 10 <= 4
        ? "варианта ставок"
        : "вариантов ставок";
}

export function ProductAiFill({
  values,
  undoRevision,
  disabled,
  csrfToken,
  onBusy,
  onApply
}: {
  values: ProductEditorValues;
  undoRevision: number;
  disabled: boolean;
  csrfToken: string;
  onBusy: (busy: boolean) => void;
  onApply: (values: ProductEditorValues, baseline: string) => boolean;
}) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [sourceOverride, setSourceOverride] = useState<string | null>(null);
  const [instructions, setInstructions] = useState("");
  const [useExamples, setUseExamples] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [sourceText, setSourceText] = useState("");
  const [manualSourceOpen, setManualSourceOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [job, setJob] = useState<AiProductDraftJob | null>(null);
  const [storedResult, setResult] = useState<AiProductDraftResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>(
    AI_DRAFT_SECTIONS.map((section) => section.id)
  );
  const [reviewed, setReviewed] = useState(false);
  const [appliedAtRevision, setAppliedAtRevision] = useState<number | null>(null);
  const applied = appliedAtRevision !== null && appliedAtRevision === undoRevision;
  const result =
    appliedAtRevision !== null && appliedAtRevision !== undoRevision ? null : storedResult;
  const baseline = useRef("");
  const before = useRef(values);
  const startingRef = useRef(false);
  const stopRequested = useRef(false);
  const activeJobId = useRef<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const sourceUrl = sourceOverride ?? values.actionLinks.find((link) => link.url.trim())?.url ?? "";
  const running = starting || job?.status === "sources" || job?.status === "model";
  const ready = !!values.bankPublicId && !!values.name.trim() && !!productActionUrl(sourceUrl);
  function clearAttachment() {
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
  }
  useEffect(() => {
    if (!job || (job.status !== "sources" && job.status !== "model")) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let failures = 0;
    async function poll() {
      try {
        const next = await apiRequest<AiProductDraftJob>(`/crm/ai-product-drafts/${job!.jobId}`);
        if (stopped) return;
        if (stopRequested.current) {
          timer = setTimeout(() => void poll(), 800);
          return;
        }
        failures = 0;
        setJob(next);
        if (["completed", "failed", "cancelled"].includes(next.status)) {
          clearAttachment();
          activeJobId.current = null;
        }
        if (next.status === "cancelled") {
          setNotice("Подготовка остановлена. Карточка не изменена.");
          onBusy(false);
          return;
        }
        if (next.status === "completed") {
          setResult(next.result ?? null);
          setOpen(false);
          onBusy(false);
          return;
        }
        if (next.status === "failed") {
          setError(next.error ?? "Не удалось заполнить карточку.");
          if (next.errorCode === "HTTP_403" || /HTTP\s+403/.test(next.error ?? "")) {
            setManualSourceOpen(true);
            setOpen(true);
          }
          onBusy(false);
          return;
        }
      } catch (error) {
        if (stopped) return;
        if (error instanceof ApiRequestError || ++failures >= 3) {
          setError(error instanceof Error ? error.message : "Не удалось получить результат.");
          setJob(null);
          onBusy(false);
          return;
        }
      }
      if (!stopped) timer = setTimeout(() => void poll(), 2000);
    }
    timer = setTimeout(() => void poll(), 800);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
    // Status transitions continue the same owned job; polling never starts a paid generation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.jobId, job?.status, onBusy]);
  async function cancelJob(id: string) {
    try {
      const next = await apiRequest<AiProductDraftJob>(
        `/crm/ai-product-drafts/${id}/cancel`,
        { method: "POST" },
        csrfToken
      );
      setJob(next);
      setResult(next.status === "completed" ? (next.result ?? null) : null);
      clearAttachment();
      activeJobId.current = null;
      setNotice(
        next.status === "completed"
          ? "Черновик успел подготовиться до остановки. Результат доступен для проверки."
          : "Подготовка остановлена. Карточка не изменена."
      );
      onBusy(false);
    } catch (error) {
      stopRequested.current = false;
      setError(
        `Не удалось подтвердить остановку. ${error instanceof Error ? error.message : "Повторите попытку."}`
      );
    } finally {
      setStopping(false);
    }
  }
  function stop() {
    if (!running || stopRequested.current) return;
    stopRequested.current = true;
    setStopping(true);
    setError(null);
    if (activeJobId.current) void cancelJob(activeJobId.current);
    // If file reading or the start request is still pending, generate cancels before polling.
  }
  async function generate() {
    if (!ready || disabled || startingRef.current || running) return;
    startingRef.current = true;
    stopRequested.current = false;
    activeJobId.current = null;
    setStopping(false);
    setJob(null);
    setNotice(null);
    setStarting(true);
    onBusy(true);
    setError(null);
    setResult(null);
    setAppliedAtRevision(null);
    setReviewed(false);
    baseline.current = JSON.stringify(values);
    before.current = structuredClone(values);
    try {
      if (sourceText.trim() && sourceText.trim().length < 40)
        throw new Error("Вставьте полный текст условий — не менее 40 символов.");
      let attachment;
      if (file) {
        if (file.size > AI_AUDITOR_LIMITS.maxDocumentBytes)
          throw new Error("Документ должен быть не больше 25 МБ.");
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
          reader.onerror = () => reject(new Error("Не удалось прочитать документ."));
          reader.readAsDataURL(file);
        });
        const extensions: Record<string, string> = {
          pdf: "application/pdf",
          docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          txt: "text/plain",
          csv: "text/csv"
        };
        attachment = {
          name: file.name,
          mimeType: extensions[file.name.split(".").at(-1)?.toLowerCase() ?? ""] ?? file.type,
          base64
        };
      }
      if (stopRequested.current) {
        clearAttachment();
        setNotice("Подготовка остановлена. Карточка не изменена.");
        onBusy(false);
        return;
      }
      const started = await apiRequest<{ jobId: string }>(
        "/crm/ai-product-drafts",
        {
          method: "POST",
          body: JSON.stringify({
            values,
            sourceUrl,
            instructions,
            useExamples,
            ...(sourceText.trim() ? { sourceText } : {}),
            ...(attachment ? { attachment } : {})
          })
        },
        csrfToken,
        120000
      );
      activeJobId.current = started.jobId;
      setJob({ jobId: started.jobId, status: "sources" });
      if (stopRequested.current) await cancelJob(started.jobId);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Не удалось запустить заполнение.");
      onBusy(false);
    } finally {
      startingRef.current = false;
      setStarting(false);
      setStopping(false);
    }
  }
  function apply() {
    if (!result || !reviewed || !selected.length) return;
    const next = mergeAiProductDraft(before.current, result.values, selected);
    if (onApply(next, baseline.current)) {
      setAppliedAtRevision(undoRevision);
      setJob(null);
      setOpen(false);
    } else
      setError(
        "Карточка изменилась после запуска ИИ. Подготовьте новый результат, чтобы сохранить ваши правки."
      );
  }
  function discard() {
    setResult(null);
    setJob(null);
    setError(null);
    setNotice(null);
    setOpen(!applied);
  }
  const resultActions = result && (
    <div className={`product-ai-fill__actions${open ? "" : " product-ai-fill__actions--compact"}`}>
      <button type="button" className="secondary-button" onClick={discard}>
        {applied ? "Скрыть отчёт" : "Отбросить результат"}
      </button>
      <button
        type="button"
        className="primary-button"
        disabled={applied || !reviewed || !selected.length || disabled}
        title={
          !reviewed ? "Разверните результат и подтвердите проверку перед применением" : undefined
        }
        onClick={apply}
      >
        {applied ? "Применено к черновику" : "Применить к черновику"}
      </button>
    </div>
  );
  return (
    <section className="product-ai-fill" aria-label="ИИ-заполнение карточки">
      <div className="product-ai-fill__heading">
        <div>
          <h2>ИИ-заполнение</h2>
          <p role={result ? "status" : undefined}>
            {result
              ? `${applied ? "Применено к черновику" : "Результат готов"} · ${result.values.rates.length} ${variantsLabel(result.values.rates.length)}${result.warnings.length ? ` · Проверить: ${result.warnings.length}` : ""}${!applied && !reviewed ? ". Разверните для проверки." : ""}`
              : "Подготовить ставки и параметры по странице банка или официальному документу."}
          </p>
        </div>
        <div className="product-ai-fill__heading-actions">
          {running && (
            <button
              className="secondary-button product-ai-fill__stop"
              type="button"
              disabled={stopping}
              onClick={stop}
            >
              <ProductEditorIcon name="close" />
              {stopping ? "Останавливаем…" : "Остановить"}
            </button>
          )}
          <button
            className="secondary-button"
            type="button"
            disabled={running}
            aria-expanded={open}
            aria-controls={`${panelId}-body`}
            onClick={() => setOpen(!open)}
          >
            <ProductEditorIcon name="sparkles" />
            {result
              ? open
                ? "Свернуть результат"
                : "Развернуть результат"
              : open
                ? "Свернуть"
                : "Подготовить черновик"}
          </button>
          {!open && resultActions}
        </div>
      </div>
      {notice && (
        <p className="product-ai-fill__progress" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="product-editor-error" role="alert">
          {error}
        </p>
      )}
      {open && (
        <div className="product-ai-fill__body" id={`${panelId}-body`}>
          {!result && (
            <>
              <p className="product-ai-fill__hint">
                Банк, название и ваши ссылки сохранятся. ИИ определит валюту и тип продукта по
                источнику. Перед применением можно выбрать разделы. Публикация — после вашей
                проверки.
              </p>
              <div className="product-ai-fill__inputs">
                <label className="deposit-field">
                  <span>Источник информации</span>
                  <input
                    type="url"
                    maxLength={8000}
                    value={sourceUrl}
                    disabled={running || disabled}
                    placeholder="Ссылка на страницу продукта или тариф"
                    onChange={(event) => setSourceOverride(event.target.value)}
                  />
                </label>
                <label className="deposit-field">
                  <span id={`${panelId}-instructions`}>Указания по оформлению</span>
                  <textarea
                    aria-labelledby={`${panelId}-instructions`}
                    rows={2}
                    maxLength={4000}
                    value={instructions}
                    disabled={running || disabled}
                    placeholder="Например: разделить обычные и премиальные условия, сохранить короткие описания"
                    onChange={(event) => setInstructions(event.target.value)}
                  />
                  <small>
                    Здесь также можно указать дополнительную официальную ссылку на тариф.
                  </small>
                </label>
              </div>
              <div className="product-ai-fill__settings">
                <label>
                  <input
                    type="checkbox"
                    checked={useExamples}
                    disabled={running || disabled}
                    onChange={(event) => setUseExamples(event.target.checked)}
                  />
                  Ориентироваться на оформление моих опубликованных карточек
                </label>
                <div>
                  <input
                    ref={fileInput}
                    type="file"
                    accept=".pdf,.docx,.txt,.csv"
                    disabled={running || disabled || !!sourceText.trim()}
                    onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                  />
                  <small>
                    Вместо страницы можно загрузить официальный документ. До 25 МБ, PDF с текстом,
                    DOCX, TXT или CSV. После завершения обработки документ автоматически снимается.
                    Если вставлен текст ниже, используется он.
                  </small>
                  {file && <small>Выбран документ: {file.name}</small>}
                  {file && (
                    <button
                      type="button"
                      disabled={running}
                      onClick={() => {
                        setFile(null);
                        if (fileInput.current) fileInput.current.value = "";
                      }}
                    >
                      Убрать документ
                    </button>
                  )}
                </div>
                <details
                  className="product-ai-fill__manual-source"
                  open={manualSourceOpen}
                  onToggle={(event) => setManualSourceOpen(event.currentTarget.open)}
                >
                  <summary>
                    {sourceText.trim()
                      ? `Используется вставленный текст · ${sourceText.trim().length.toLocaleString("ru-RU")} символов`
                      : "Вставить текст страницы, если банк блокирует загрузку"}
                  </summary>
                  <p className="product-ai-fill__hint">
                    Откройте страницу банка, скопируйте условия и таблицы ставок и вставьте их сюда.
                    ИИ обработает этот текст без повторной загрузки страницы.
                  </p>
                  {!!productActionUrl(sourceUrl) && (
                    <a href={productActionUrl(sourceUrl)!} target="_blank" rel="noreferrer">
                      Открыть страницу банка
                    </a>
                  )}
                  <label className="deposit-field">
                    <span id={`${panelId}-source-text`}>Текст условий со страницы банка</span>
                    <textarea
                      aria-labelledby={`${panelId}-source-text`}
                      rows={6}
                      maxLength={AI_AUDITOR_LIMITS.maxInputChars}
                      value={sourceText}
                      disabled={running || disabled || !!file}
                      placeholder="Вставьте полный текст условий, включая ставки, сроки, суммы и требования к клиенту"
                      onChange={(event) => {
                        setSourceText(event.target.value);
                        setError(null);
                      }}
                    />
                  </label>
                  {file && (
                    <small>Уберите выбранный документ, чтобы использовать текст страницы.</small>
                  )}
                  {!!sourceText && (
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={running || disabled}
                      onClick={() => setSourceText("")}
                    >
                      Убрать вставленный текст
                    </button>
                  )}
                </details>
              </div>
              {!ready && (
                <p className="product-ai-fill__hint">
                  Выберите банк, заполните название и укажите ссылку.
                </p>
              )}
              {running && (
                <p className="product-ai-fill__progress" role="status">
                  {job?.status === "model"
                    ? "ИИ составляет варианты ставок и параметры карточки…"
                    : "Загружаем источники и изучаем оформление карточек…"}
                </p>
              )}
              <button
                className="primary-button"
                type="button"
                disabled={!ready || running || disabled}
                onClick={() => void generate()}
              >
                {running ? "Готовим черновик…" : "ИИ заполнение"}
              </button>
            </>
          )}
          {applied && (
            <p role="status" className="product-ai-fill__progress">
              Разделы перенесены в черновик. Проверьте ставки, условия и параметры перед
              публикацией.
            </p>
          )}
          {result && (
            <div className="product-ai-fill__result">
              <div className="product-ai-fill__result-heading">
                <h3>
                  Предложение ИИ · {result.values.rates.length}{" "}
                  {variantsLabel(result.values.rates.length)}
                </h3>
                <span>Предварительный просмотр</span>
              </div>
              <div className="product-ai-fill__summary">
                <span>
                  Тип продукта
                  <strong>
                    {result.values.productType === "deposit" ? "Вклад" : "Накопительный счёт"}
                  </strong>
                </span>
                <span>
                  Валюта<strong>{result.values.currencyCode || "Не определена"}</strong>
                </span>
                <span>
                  Минимум онлайн
                  <strong>
                    {result.values.minAmountOnline?.toLocaleString("ru-RU") ?? "Не определён"}
                  </strong>
                </span>
                <span>
                  Минимум в отделении
                  <strong>
                    {result.values.minAmountBranch?.toLocaleString("ru-RU") ?? "Не определён"}
                  </strong>
                </span>
                {result.values.minAmountAtm != null && (
                  <span>
                    Минимум в банкомате
                    <strong>{result.values.minAmountAtm.toLocaleString("ru-RU")}</strong>
                  </span>
                )}
                <span>
                  Выплата процентов<strong>{paymentLabel(result.values)}</strong>
                </span>
              </div>
              <details className="product-ai-fill__details" open>
                <summary>Ставки и периоды</summary>
                <div className="product-ai-fill__table">
                  <table>
                    <thead>
                      <tr>
                        <th>Вариант</th>
                        <th>Ставка</th>
                        <th>Сумма и срок</th>
                        <th>Условия и периоды</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.values.rates.map((row) => (
                        <tr key={row.id}>
                          <td data-label="Вариант">
                            {row.sectionTitle && <small>{row.sectionTitle}</small>}
                            <strong>{rowTitle(row)}</strong>
                            <p>{row.variantDescription}</p>
                          </td>
                          <td data-label="Ставка">
                            {row.ratePercent === null ? "Не определена" : `${row.ratePercent}%`}
                            {row.durationMode === "cbr" && (
                              <p>Надбавка ЦБ: {row.cbrOffset ?? "проверить"}</p>
                            )}
                          </td>
                          <td data-label="Сумма и срок">
                            От {row.amountFrom?.toLocaleString("ru-RU") ?? "—"}
                            {row.amountTo !== null
                              ? ` до ${row.amountTo.toLocaleString("ru-RU")}`
                              : ""}
                            <p>
                              {row.termFromDays ?? "—"}
                              {row.termToDays && row.termToDays !== row.termFromDays
                                ? `–${row.termToDays}`
                                : ""}{" "}
                              дн.
                            </p>
                          </td>
                          <td data-label="Условия и периоды">
                            {row.periods?.map((period) => (
                              <p key={period.id}>
                                {period.unit === "remainder"
                                  ? "Далее"
                                  : `${period.duration ?? "—"} ${period.unit === "days" ? "дн." : period.unit === "calendar_months" ? "календарных мес." : "мес."}`}
                                :{" "}
                                {period.rateSource === "row"
                                  ? `ставка «${rowTitle(result.values.rates.find((rate) => rate.id === period.sourceRowId) ?? row)}»`
                                  : period.rateSource === "base"
                                    ? "базовая ставка"
                                    : `${period.ratePercent ?? "—"}%`}
                              </p>
                            ))}
                            {row.conditions?.map((condition) => (
                              <p key={condition.id}>
                                <b>{condition.title}</b>: {condition.description}
                              </p>
                            ))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
              <details className="product-ai-fill__details">
                <summary>Операции и досрочное закрытие</summary>
                {(
                  [
                    ["replenishment", "Пополнение"],
                    ["withdrawal", "Частичное снятие"],
                    ["renewal", "Продление"]
                  ] as const
                ).map(([key, label]) => (
                  <p key={key}>
                    <b>{label}:</b>{" "}
                    {result.values.operations[key].enabled ? "Доступно" : "Не предусмотрено"}.{" "}
                    {result.values.operations[key].text} {result.values.operations[key].conditions}
                  </p>
                ))}
                <p>
                  <b>Досрочное закрытие:</b>{" "}
                  {result.values.earlyClosure.descriptions[result.values.earlyClosure.kind] ||
                    "Требует проверки"}
                </p>
                {result.values.conditions.items.map((condition) => (
                  <p key={condition.id}>
                    <b>{condition.title}:</b> {condition.description}
                  </p>
                ))}
              </details>
              {result.warnings.length > 0 && (
                <div className="product-ai-fill__warnings">
                  <h4>Проверить вручную · {result.warnings.length}</h4>
                  <ul>
                    {result.warnings.map((warning, index) => (
                      <li key={index}>{warning}</li>
                    ))}
                  </ul>
                </div>
              )}
              <details className="product-ai-fill__details">
                <summary>Источники и подтверждения · {result.evidence.length}</summary>
                {result.sources.map((source) => (
                  <p key={source.id}>
                    <b>{source.id}:</b>{" "}
                    {source.kind === "file" ? (
                      source.title
                    ) : (
                      <a href={source.url} target="_blank" rel="noreferrer">
                        {source.title}
                      </a>
                    )}
                  </p>
                ))}
                {result.evidence.map((proof, index) => (
                  <blockquote key={index}>
                    <small>
                      {proof.sourceId} ·{" "}
                      {proof.section.startsWith("rates:")
                        ? rowTitle(
                            result.values.rates.find((row) => row.id === proof.section.slice(6)) ??
                              result.values.rates[0]!
                          )
                        : (AI_DRAFT_SECTIONS.find((section) => section.id === proof.section)
                            ?.label ?? "Параметры карточки")}
                    </small>
                    {proof.quote}
                  </blockquote>
                ))}
              </details>
              {result.styleExamples.length > 0 && (
                <p className="product-ai-fill__hint">
                  Образцы оформления:{" "}
                  {result.styleExamples
                    .map((example) => `${example.bankName} — ${example.productName}`)
                    .join("; ")}
                  .
                </p>
              )}
              <fieldset className="product-ai-fill__sections">
                <legend>Какие разделы перенести в черновик</legend>
                {AI_DRAFT_SECTIONS.map((section) => (
                  <label key={section.id}>
                    <input
                      type="checkbox"
                      checked={selected.includes(section.id)}
                      onChange={() =>
                        setSelected(
                          selected.includes(section.id)
                            ? selected.filter((id) => id !== section.id)
                            : [...selected, section.id]
                        )
                      }
                    />
                    {section.label}
                  </label>
                ))}
              </fieldset>
              <label className="product-ai-fill__review">
                <input
                  type="checkbox"
                  checked={reviewed}
                  onChange={(event) => setReviewed(event.target.checked)}
                />
                Я просмотрел предложение и отмеченные для проверки поля
              </label>
              {resultActions}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
