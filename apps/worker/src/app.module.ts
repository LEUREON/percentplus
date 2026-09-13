import { resolve } from "node:path";

import { Logger, Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { parseDatabaseEnvironment } from "@bank-scanner/config/runtime";
import { createDatabaseConnection } from "@bank-scanner/database/connection";

import { DATABASE_CONNECTION } from "./database.tokens.js";
import { WorkerLifecycleService } from "./worker-lifecycle.service.js";
import { WorkerStartupService } from "./worker-startup.service.js";

const databaseLogger = new Logger("WorkerDatabasePool");

@Module({
  imports: [
    ConfigModule.forRoot({
      envFilePath: [resolve(process.cwd(), "../../.env"), resolve(process.cwd(), ".env")],
      isGlobal: true
    })
  ],
  providers: [
    {
      provide: DATABASE_CONNECTION,
      useFactory: () => {
        const environment = parseDatabaseEnvironment(process.env);

        return createDatabaseConnection({
          applicationName: "bank-scanner-worker",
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
    WorkerLifecycleService,
    WorkerStartupService
  ]
})
export class AppModule {}
