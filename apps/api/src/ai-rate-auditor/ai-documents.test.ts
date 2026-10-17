import { describe, expect, it, vi } from "vitest";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import { AiRateAuditorService } from "./ai-rate-auditor.service.js";
import { DocumentParserService } from "./document-parser.service.js";
import { GeminiClientService } from "./gemini-client.service.js";

const id = "00000000-0000-4000-8000-000000000001";
function setup(data: object = {}, exists = true) {
  const query = vi.fn(async (sql: string) => {
    if (sql.includes("FOR UPDATE")) return { rows: [{ data }] };
    if (sql.startsWith("DELETE")) return { rows: exists ? [{ public_id: id }] : [] };
    return { rows: [] };
  });
  const release = vi.fn();
  const connection = { pool: { connect: vi.fn(async () => ({ query, release })), query: vi.fn() } };
  const service = new AiRateAuditorService(
    connection as unknown as DatabaseConnection,
    new DocumentParserService(),
    new GeminiClientService()
  );
  return { service, query, release, connection };
}
describe("private AI document cleanup", () => {
  it("physically deletes an unused document within a locked transaction", async () => {
    const { service, query, release } = setup();
    await service.deleteDocument(id);
    expect(query).toHaveBeenCalledWith(expect.stringContaining("FOR UPDATE"));
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("DELETE FROM content.ai_auditor_document"),
      [id]
    );
    expect(query).toHaveBeenCalledWith("COMMIT");
    expect(release).toHaveBeenCalledOnce();
  });
  it("preserves documents referenced even by disabled or archived product configurations", async () => {
    const { service, query } = setup({
      depositConfigs: { archived: { fileId: id, enabled: false } }
    });
    await expect(service.deleteDocument(id)).rejects.toThrow("Сначала уберите");
    expect(query.mock.calls.some(([sql]) => sql.startsWith("DELETE"))).toBe(false);
    expect(query).toHaveBeenCalledWith("ROLLBACK");
  });
  it("preserves documents while an audit may still be reading a detached source", async () => {
    const { service, query } = setup({ history: [{ status: "running" }] });
    await expect(service.deleteDocument(id)).rejects.toThrow("Дождитесь завершения");
    expect(query.mock.calls.some(([sql]) => sql.startsWith("DELETE"))).toBe(false);
  });
  it("reports missing documents and rejects malformed identifiers", async () => {
    const { service, query } = setup({}, false);
    await expect(service.deleteDocument(id)).rejects.toThrow("Документ не найден");
    expect(query).toHaveBeenCalledWith("ROLLBACK");
    query.mockClear();
    await expect(service.deleteDocument("invalid")).rejects.toThrow();
    expect(query).not.toHaveBeenCalled();
  });
  it("lists metadata with product references without selecting file content", async () => {
    const { service, connection } = setup();
    const createdAt = new Date("2026-10-17T12:00:00Z");
    connection.pool.query.mockImplementation(async (sql: string) =>
      sql.includes("ai_auditor_document")
        ? {
            rows: [
              {
                publicId: id,
                originalName: "tariff.pdf",
                mimeType: "application/pdf",
                byteSize: 1024,
                createdAt
              }
            ]
          }
        : { rows: [{ data: { depositConfigs: { offer: { fileId: id } } } }] }
    );
    vi.spyOn(
      service as unknown as { deposits(data: unknown): Promise<unknown[]> },
      "deposits"
    ).mockResolvedValue([{ offerPublicId: "offer", bankName: "Банк", productName: "Вклад" }]);
    const result = await service.listDocuments("tariff");
    expect(result.items[0]).toMatchObject({
      byteSize: 1024,
      createdAt: createdAt.toISOString(),
      usedBy: ["Банк — Вклад"]
    });
    const sql = connection.pool.query.mock.calls[0]![0];
    expect(sql).toContain("octet_length(content)");
    expect(sql).not.toMatch(/SELECT\s+\*|,\s*content\s*(,|FROM)/i);
    expect(connection.pool.query.mock.calls[0]![1]).toEqual(["tariff"]);
  });
});
