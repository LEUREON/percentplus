import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CrmBankLogoFile,
  CrmCommonFile,
  CrmListResponse
} from "@bank-scanner/contracts/crm-catalog";
import { apiRequest } from "../lib/api";
import { AiDocumentFiles } from "./ai-document-files";

type ManagedFile = CrmCommonFile &
  Partial<Pick<CrmBankLogoFile, "width" | "height" | "relatedBanks">>;

function formatBytes(bytes: number) {
  if (bytes === 0) return "0 Б";
  const k = 1024;
  const sizes = ["Б", "КБ", "МБ", "ГБ"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

export function FilesWorkspace({ csrfToken }: { csrfToken: string }) {
  const [files, setFiles] = useState<ManagedFile[]>([]);
  const [tab, setTab] = useState<"logos" | "common" | "documents">("logos");
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [deleteModal, setDeleteModal] = useState<string | null>(null);
  const [renameModal, setRenameModal] = useState<{ id: string; name: string } | null>(null);
  const [renameInput, setRenameInput] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadFiles = useCallback(async () => {
    if (tab === "documents") return;
    try {
      const res = await apiRequest<CrmListResponse<ManagedFile>>(
        `${tab === "logos" ? "/crm/bank-logos" : "/crm/common-files"}${query ? `?q=${encodeURIComponent(query)}` : ""}`
      );
      setFiles(res.items);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [query, tab]);

  useEffect(() => {
    if (tab === "documents") return;
    let current = true;
    apiRequest<CrmListResponse<ManagedFile>>(
      `${tab === "logos" ? "/crm/bank-logos" : "/crm/common-files"}${query ? `?q=${encodeURIComponent(query)}` : ""}`
    )
      .then((result) => {
        if (current) setFiles(result.items);
      })
      .catch((err: unknown) => console.error(err))
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [query, tab]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && tab === "common" && file.size > 10_485_760) {
      alert("Файл слишком большой (макс. 10МБ)");
      return;
    }
    if (file && tab === "logos" && file.size > 524_288) {
      alert("Логотип слишком большой (макс. 512КБ)");
      return;
    }
    if (!file) return;
    try {
      setLoading(true);
      const buffer = await file.arrayBuffer();
      const base64 = Buffer.from(buffer).toString("base64");
      await apiRequest(
        tab === "logos" ? "/crm/bank-logos" : "/crm/common-files",
        {
          body: JSON.stringify({
            dataBase64: base64,
            mimeType: file.type,
            fileName: file.name
          }),
          method: "POST"
        },
        csrfToken
      );
      await loadFiles();
    } catch (err: unknown) {
      alert("Ошибка загрузки: " + (err instanceof Error ? err.message : "Неизвестная ошибка"));
      setLoading(false);
    }
  };

  const handleDelete = async (publicId: string) => {
    try {
      await apiRequest(
        tab === "logos" ? `/crm/bank-logos/${publicId}` : `/crm/common-files/${publicId}`,
        { method: "DELETE" },
        csrfToken
      );
      setDeleteModal(null);
      await loadFiles();
    } catch (err: unknown) {
      alert("Ошибка удаления: " + (err instanceof Error ? err.message : "Неизвестная ошибка"));
    }
  };

  const handleRename = async () => {
    if (!renameModal || !renameInput || renameInput === renameModal.name) {
      setRenameModal(null);
      return;
    }
    try {
      await apiRequest(
        tab === "logos"
          ? `/crm/bank-logos/${renameModal.id}`
          : `/crm/common-files/${renameModal.id}`,
        {
          body: JSON.stringify({ originalName: renameInput }),
          method: "PATCH"
        },
        csrfToken
      );
      setRenameModal(null);
      await loadFiles();
    } catch (err: unknown) {
      alert(
        "Ошибка переименования: " + (err instanceof Error ? err.message : "Неизвестная ошибка")
      );
    }
  };

  return (
    <div
      className="crm-content catalog-admin-content"
      style={{
        padding: "32px 40px",
        background: "#f9fafb",
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        gap: "24px"
      }}
    >
      <div
        style={{
          background: "#fff",
          borderRadius: "24px",
          padding: "24px 32px",
          boxShadow: "0 4px 20px rgba(0,0,0,0.03)",
          display: "flex",
          flexDirection: "column",
          gap: "24px"
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <h1
              style={{
                fontSize: "28px",
                fontWeight: 700,
                color: "#111",
                margin: "0 0 8px 0",
                letterSpacing: "-0.02em"
              }}
            >
              Менеджер файлов
            </h1>
            <div style={{ display: "flex", gap: "16px", marginTop: "16px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => setTab("logos")}
                style={{
                  background: "none",
                  border: "none",
                  padding: 0,
                  fontSize: "15px",
                  fontWeight: tab === "logos" ? 600 : 400,
                  color: tab === "logos" ? "#111" : "#6b7280",
                  cursor: "pointer",
                  borderBottom: tab === "logos" ? "2px solid #111" : "2px solid transparent",
                  paddingBottom: "4px"
                }}
              >
                Логотипы банков
              </button>
              <button
                type="button"
                onClick={() => setTab("common")}
                style={{
                  background: "none",
                  border: "none",
                  padding: 0,
                  fontSize: "15px",
                  fontWeight: tab === "common" ? 600 : 400,
                  color: tab === "common" ? "#111" : "#6b7280",
                  cursor: "pointer",
                  borderBottom: tab === "common" ? "2px solid #111" : "2px solid transparent",
                  paddingBottom: "4px"
                }}
              >
                Общие файлы
              </button>
              <button
                type="button"
                onClick={() => setTab("documents")}
                style={{
                  background: "none",
                  border: "none",
                  padding: 0,
                  fontSize: "15px",
                  fontWeight: tab === "documents" ? 600 : 400,
                  color: tab === "documents" ? "#111" : "#6b7280",
                  cursor: "pointer",
                  borderBottom: tab === "documents" ? "2px solid #111" : "2px solid transparent",
                  paddingBottom: "4px"
                }}
              >
                Документы ИИ
              </button>
            </div>
            {tab !== "documents" && (
              <span style={{ fontSize: "14px", color: "#6b7280" }}>
                Всего файлов: {files.length}
              </span>
            )}
          </div>

          {tab !== "documents" && (
            <div style={{ display: "flex", gap: "12px" }}>
              <input
                type="file"
                ref={fileInputRef}
                style={{ display: "none" }}
                accept={tab === "logos" ? "image/png, image/webp" : undefined}
                onChange={handleUpload}
              />
              <button
                className="primary-button"
                onClick={() => fileInputRef.current?.click()}
                type="button"
              >
                Загрузить файл
              </button>
            </div>
          )}
        </div>

        <div style={{ position: "relative" }}>
          <input
            placeholder="Поиск по названию..."
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{
              width: "100%",
              padding: "12px 16px 12px 42px",
              borderRadius: "12px",
              border: "1px solid #e5e7eb",
              fontSize: "15px",
              background: "#f9fafb",
              outline: "none",
              transition: "all 0.2s"
            }}
          />
          <svg
            style={{
              position: "absolute",
              left: "14px",
              top: "50%",
              transform: "translateY(-50%)",
              opacity: 0.4
            }}
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
        </div>
      </div>

      {tab === "documents" ? (
        <AiDocumentFiles csrfToken={csrfToken} query={query} />
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
            gap: "20px"
          }}
        >
          {loading && files.length === 0 ? (
            <div
              style={{ gridColumn: "1/-1", textAlign: "center", padding: "40px", color: "#6b7280" }}
            >
              Загрузка...
            </div>
          ) : files.length === 0 ? (
            <div
              style={{ gridColumn: "1/-1", textAlign: "center", padding: "40px", color: "#6b7280" }}
            >
              Файлы не найдены
            </div>
          ) : (
            files.map((file) => (
              <article
                key={file.publicId}
                style={{
                  background: "#fff",
                  borderRadius: "16px",
                  overflow: "hidden",
                  boxShadow: "0 4px 12px rgba(0,0,0,0.03)",
                  border: "1px solid #f3f4f6",
                  display: "flex",
                  flexDirection: "column"
                }}
              >
                <div
                  style={{
                    height: "140px",
                    background: "#f9fafb",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    borderBottom: "1px solid #f3f4f6",
                    padding: "16px"
                  }}
                >
                  <Image
                    unoptimized
                    width={200}
                    height={108}
                    src={
                      tab === "logos"
                        ? `/media/bank-logos/${file.publicId}`
                        : `/media/uploads/${file.publicId}`
                    }
                    alt=""
                    style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }}
                  />
                </div>
                <div
                  style={{
                    padding: "16px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                    flexGrow: 1
                  }}
                >
                  <div
                    style={{
                      fontWeight: 600,
                      fontSize: "14px",
                      wordBreak: "break-all",
                      lineHeight: 1.3
                    }}
                  >
                    {file.originalName}
                  </div>
                  {tab === "common" && (
                    <div
                      style={{
                        fontSize: "11px",
                        color: "#16a34a",
                        background: "#f0fdf4",
                        padding: "4px 8px",
                        borderRadius: "6px",
                        cursor: "pointer",
                        wordBreak: "break-all",
                        marginTop: "8px"
                      }}
                      onClick={() =>
                        navigator.clipboard.writeText(
                          `https://procentplus.ru/media/uploads/${file.publicId}`
                        )
                      }
                    >
                      Копировать ссылку
                    </div>
                  )}
                  <div
                    style={{
                      fontSize: "12px",
                      color: "#6b7280",
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px"
                    }}
                  >
                    <span>
                      {file.width && file.height ? `${file.width} × ${file.height} px • ` : ""}
                      {formatBytes(file.byteSize)}
                    </span>
                    <span>{new Date(file.createdAt).toLocaleDateString("ru-RU")}</span>
                  </div>
                  {file.relatedBanks && file.relatedBanks.length > 0 && (
                    <div
                      style={{
                        fontSize: "12px",
                        background: "#f0fdf4",
                        color: "#16a34a",
                        padding: "4px 8px",
                        borderRadius: "6px",
                        alignSelf: "flex-start",
                        marginTop: "4px"
                      }}
                    >
                      Используется: {file.relatedBanks.join(", ")}
                    </div>
                  )}
                </div>
                <div
                  style={{
                    padding: "12px 16px",
                    background: "#f9fafb",
                    borderTop: "1px solid #f3f4f6",
                    display: "flex",
                    justifyContent: "space-between"
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setRenameModal({ id: file.publicId, name: file.originalName });
                      setRenameInput(file.originalName);
                    }}
                    style={{
                      fontSize: "13px",
                      color: "#3b82f6",
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      padding: "4px 8px",
                      borderRadius: "6px"
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "#eff6ff")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
                  >
                    Переименовать
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteModal(file.publicId)}
                    style={{
                      fontSize: "13px",
                      color: "#ef4444",
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      padding: "4px 8px",
                      borderRadius: "6px"
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "#fef2f2")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
                  >
                    Удалить
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {deleteModal && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.55)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px"
          }}
        >
          <div
            style={{
              backgroundColor: "#fff",
              borderRadius: "16px",
              padding: "28px",
              maxWidth: "400px",
              width: "100%",
              boxShadow: "0 10px 30px rgba(0,0,0,0.1)"
            }}
          >
            <h3 style={{ margin: "0 0 12px 0", fontSize: "20px", color: "#111" }}>Удалить файл?</h3>
            <p style={{ margin: "0", color: "#666", fontSize: "15px" }}>
              Это действие нельзя отменить.
            </p>
            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: "12px",
                marginTop: "24px"
              }}
            >
              <button
                type="button"
                className="secondary-button"
                onClick={() => setDeleteModal(null)}
              >
                Отмена
              </button>
              <button
                type="button"
                className="danger-button"
                onClick={() => handleDelete(deleteModal)}
              >
                Удалить
              </button>
            </div>
          </div>
        </div>
      )}

      {renameModal && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0,0,0,0.55)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px"
          }}
        >
          <div
            style={{
              backgroundColor: "#fff",
              borderRadius: "16px",
              padding: "28px",
              maxWidth: "400px",
              width: "100%",
              boxShadow: "0 10px 30px rgba(0,0,0,0.1)"
            }}
          >
            <h3 style={{ margin: "0 0 16px 0", fontSize: "20px", color: "#111" }}>
              Переименовать файл
            </h3>
            <input
              type="text"
              className="form-control"
              style={{
                width: "100%",
                padding: "10px 14px",
                borderRadius: "8px",
                border: "1px solid #ddd",
                fontSize: "15px"
              }}
              value={renameInput}
              onChange={(e) => setRenameInput(e.target.value)}
              autoFocus
            />
            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: "12px",
                marginTop: "24px"
              }}
            >
              <button
                type="button"
                className="secondary-button"
                onClick={() => setRenameModal(null)}
              >
                Отмена
              </button>
              <button type="button" className="primary-button" onClick={handleRename}>
                Сохранить
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
