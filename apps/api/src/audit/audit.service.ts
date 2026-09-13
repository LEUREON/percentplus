import { Inject, Injectable } from "@nestjs/common";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import { auditLogs } from "@bank-scanner/database/schema";

import { DATABASE_CONNECTION } from "../database/database.tokens.js";

export interface AppendAuditEntry {
  action: string;
  actorUserId?: bigint;
  afterState?: unknown;
  beforeState?: unknown;
  entityId?: bigint;
  entityPublicId?: string;
  entityType: string;
  ipAddress?: string;
  requestId: string;
  userAgent?: string;
}

@Injectable()
export class AuditService {
  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection
  ) {}

  async append(entry: AppendAuditEntry): Promise<void> {
    await this.connection.database.insert(auditLogs).values({
      action: entry.action,
      ...(entry.actorUserId === undefined ? {} : { actorUserId: entry.actorUserId }),
      ...(entry.afterState === undefined ? {} : { afterState: entry.afterState }),
      ...(entry.beforeState === undefined ? {} : { beforeState: entry.beforeState }),
      ...(entry.entityId === undefined ? {} : { entityId: entry.entityId }),
      ...(entry.entityPublicId === undefined ? {} : { entityPublicId: entry.entityPublicId }),
      entityType: entry.entityType,
      ...(entry.ipAddress === undefined ? {} : { ipAddress: entry.ipAddress }),
      requestId: entry.requestId,
      ...(entry.userAgent === undefined ? {} : { userAgent: entry.userAgent })
    });
  }
}
