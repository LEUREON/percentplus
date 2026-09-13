import { Global, Logger, Module } from "@nestjs/common";
import { parseDatabaseEnvironment } from "@bank-scanner/config/runtime";
import { createDatabaseConnection } from "@bank-scanner/database/connection";

import { DatabaseLifecycleService } from "./database-lifecycle.service.js";
import { DATABASE_CONNECTION } from "./database.tokens.js";

const databaseLogger = new Logger("DatabasePool");

@Global()
@Module({
  exports: [DATABASE_CONNECTION],
  providers: [
    {
      provide: DATABASE_CONNECTION,
      useFactory: () => {
        const environment = parseDatabaseEnvironment(process.env);

        return createDatabaseConnection({
          applicationName: "bank-scanner-api",
          connectionString: environment.DATABASE_URL,
          connectionTimeoutMillis: environment.DB_CONNECTION_TIMEOUT_MS,
          idleTimeoutMillis: environment.DB_IDLE_TIMEOUT_MS,
          maxConnections: environment.DB_POOL_MAX,
          onPoolError: (error) => {
            databaseLogger.error(`Unexpected idle pool error: ${error.message}`);
          }
        });
      }
    },
    DatabaseLifecycleService
  ]
})
export class DatabaseModule {}
