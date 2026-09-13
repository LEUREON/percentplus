import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { PoolConfig } from "pg";

export interface DatabaseConnectionConfig {
  applicationName: string;
  connectionString: string;
  connectionTimeoutMillis: number;
  idleTimeoutMillis: number;
  maxConnections: number;
  onPoolError?: (error: Error) => void;
}

export function createDatabaseConnection(config: DatabaseConnectionConfig) {
  const poolConfig: PoolConfig = {
    application_name: config.applicationName,
    connectionString: config.connectionString,
    connectionTimeoutMillis: config.connectionTimeoutMillis,
    idleTimeoutMillis: config.idleTimeoutMillis,
    max: config.maxConnections
  };

  const pool = new Pool(poolConfig);

  pool.on("error", (error) => {
    config.onPoolError?.(error);
  });

  const database = drizzle({ client: pool });

  return {
    check: async (): Promise<void> => {
      const result = await pool.query<{ ready: number }>("select 1::int as ready");

      if (result.rows[0]?.ready !== 1) {
        throw new Error("PostgreSQL readiness probe returned an unexpected result.");
      }
    },
    close: async (): Promise<void> => {
      await pool.end();
    },
    database,
    pool
  };
}

export type DatabaseConnection = ReturnType<typeof createDatabaseConnection>;
