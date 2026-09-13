import { describe, expect, it, vi } from "vitest";

import { createDatabaseConnection } from "./connection.js";

describe("database connection", () => {
  it("creates a bounded PostgreSQL pool", async () => {
    const connection = createDatabaseConnection({
      applicationName: "database-unit-test",
      connectionString: "postgresql://app:secret@127.0.0.1:1/unreachable",
      connectionTimeoutMillis: 100,
      idleTimeoutMillis: 1_000,
      maxConnections: 10,
      onPoolError: vi.fn()
    });

    expect(connection.pool.options.max).toBe(10);
    expect(connection.pool.options.connectionTimeoutMillis).toBe(100);

    await connection.close();
  });
});
