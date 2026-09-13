import { Inject, Injectable, Logger } from "@nestjs/common";
import type { OnApplicationShutdown, OnModuleInit } from "@nestjs/common";
import type { DatabaseConnection } from "@bank-scanner/database/connection";

import { DATABASE_CONNECTION } from "./database.tokens.js";

@Injectable()
export class WorkerStartupService implements OnApplicationShutdown, OnModuleInit {
  private readonly logger = new Logger(WorkerStartupService.name);
  private keepAliveTimer: NodeJS.Timeout | undefined;

  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection
  ) {}

  async onModuleInit(): Promise<void> {
    await this.connection.check();
    this.keepAliveTimer = setInterval(() => undefined, 60_000);
    this.logger.log("Worker is ready; PostgreSQL connection verified.");
  }

  onApplicationShutdown(): void {
    if (this.keepAliveTimer) {
      clearInterval(this.keepAliveTimer);
    }
  }
}
