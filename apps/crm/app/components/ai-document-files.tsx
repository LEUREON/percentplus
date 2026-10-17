"use client";

import { useEffect, useRef, useState } from "react";
import type { AiAuditorDocumentFile } from "@bank-scanner/contracts/ai-rate-auditor";
import { apiRequest } from "../lib/api";
import { ProductEditorIcon } from "./product-editor-icon";
import "./ai-document-files.css";

const ROOT = "/crm/ai-rate-auditor/documents";
const bytes = (value: number) =>
  value < 1024 * 1024
    ? `${(value / 1024).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} КБ`
    : `${(value / 1024 / 1024).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} МБ`;

export function AiDocumentFiles({ csrfToken, query }: { csrfToken: string; query: string }) {
  const [files, setFiles] = useState<AiAuditorDocumentFile[]>([]);
  const [loaded, setLoaded] = useState<{ query: string; revision: number } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<AiAuditorDocumentFile | null>(null);
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const loading = loaded?.query !== query || loaded?.revision !== revision;
  useEffect(() => {
    let current = true;
    apiRequest<{ items: AiAuditorDocumentFile[] }>(`${ROOT}?q=${encodeURIComponent(query)}`)
      .then((result) => {
        if (current) {
          setFiles(result.items);
          setError("");
        }
      })
      .catch((err: unknown) => {
        if (current)
          setError(err instanceof Error ? err.message : "Не удалось загрузить документы.");
      })
      .finally(() => {
        if (current) setLoaded({ query, revision });
      });
    return () => {
      current = false;
    };
  }, [query, revision]);
  useEffect(() => {
    if (selected) dialog.current?.showModal();
  }, [selected]);
  const remove = async () => {
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`${ROOT}/${selected.publicId}`, { method: "DELETE" }, csrfToken);
      setNotice(`Документ «${selected.originalName}» удалён из базы данных.`);
      setSelected(null);
      setRevision((value) => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось удалить документ.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="ai-document-files" aria-label="Документы ИИ">
      <div className="ai-document-files__intro">
        <div>
          <h2>Источники ИИ-проверок</h2>
          <p>
            Документы из настроек источника хранятся в базе данных и автоматически отвязываются
            после обработки. Удаление освобождает место, занятое файлом.
          </p>
          <p>
            Для используемого документа сначала откройте <a href="#ai_analysis">ИИ-анализ</a> →
            Источник → Убрать документ → Сохранить источник.
          </p>
          <p>Файлы разового ИИ-заполнения карточек здесь не сохраняются.</p>
        </div>
        <button
          className="secondary-button"
          onClick={() => setRevision((value) => value + 1)}
          disabled={loading}
        >
          Обновить
        </button>
      </div>
      {notice && (
        <p role="status" className="ai-document-files__notice">
          {notice}
        </p>
      )}
      {error && !selected && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status">Загрузка документов…</p>
      ) : (
        !error && (
          <>
            <p className="ai-document-files__totals">
              Найдено файлов: {files.length} · Размер:{" "}
              {bytes(files.reduce((sum, file) => sum + file.byteSize, 0))}
            </p>
            {!files.length ? (
              <p className="ai-document-files__empty">
                {query
                  ? "Документы по этому запросу не найдены."
                  : "Сохранённых документов для ИИ-проверок пока нет."}
              </p>
            ) : (
              <div className="ai-document-files__list">
                {files.map((file) => (
                  <article key={file.publicId} className="ai-document-files__row">
                    <span className="ai-document-files__icon">
                      <ProductEditorIcon name="archive" />
                    </span>
                    <div className="ai-document-files__info">
                      <h3>{file.originalName}</h3>
                      <p>
                        {bytes(file.byteSize)} ·{" "}
                        {new Date(file.createdAt).toLocaleDateString("ru-RU")} · {file.mimeType}
                      </p>
                      <p
                        className={
                          file.usedBy.length
                            ? "ai-document-files__used"
                            : "ai-document-files__unused"
                        }
                      >
                        {file.usedBy.length
                          ? `Используется: ${file.usedBy.join("; ")}`
                          : "Не используется — можно удалить"}
                      </p>
                    </div>
                    <button
                      className="secondary-button"
                      disabled={file.usedBy.length > 0}
                      title={
                        file.usedBy.length
                          ? "Сначала уберите документ из источников ИИ-анализа"
                          : undefined
                      }
                      onClick={() => {
                        setError("");
                        setSelected(file);
                      }}
                    >
                      Удалить
                    </button>
                  </article>
                ))}
              </div>
            )}
          </>
        )
      )}
      {selected && (
        <dialog
          ref={dialog}
          className="ai-document-files__dialog"
          aria-labelledby="delete-ai-document-title"
          onCancel={(event) => {
            if (busy) event.preventDefault();
            else setSelected(null);
          }}
        >
          <h2 id="delete-ai-document-title">Удалить документ?</h2>
          <p>
            «{selected.originalName}» ({bytes(selected.byteSize)}) будет удалён из базы данных.
            Восстановить файл через CRM нельзя. Сохранённые отчёты останутся.
          </p>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <footer>
            <button className="secondary-button" disabled={busy} onClick={() => setSelected(null)}>
              Отмена
            </button>
            <button className="danger-button" disabled={busy} onClick={() => void remove()}>
              {busy ? "Удаляем…" : "Удалить документ"}
            </button>
          </footer>
        </dialog>
      )}
    </section>
  );
}
