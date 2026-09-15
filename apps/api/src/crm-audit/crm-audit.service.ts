import type { AuditLogPage } from "@bank-scanner/contracts/audit";
import { Inject, Injectable } from "@nestjs/common";
import { desc, lt } from "drizzle-orm";
import { eq } from "drizzle-orm";
import type { DatabaseConnection } from "@bank-scanner/database/connection";
import { auditLogs, crmUsers } from "@bank-scanner/database/schema";
import { DATABASE_CONNECTION } from "../database/database.tokens.js";

@Injectable()
export class CrmAuditService {
  constructor(
    @Inject(DATABASE_CONNECTION)
    private readonly connection: DatabaseConnection
  ) {}

  async getLogs(limit: number, cursor?: bigint): Promise<AuditLogPage> {
    const query = this.connection.database
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        actorUserId: auditLogs.actorUserId,
        actorName: crmUsers.displayName,
        actorEmail: crmUsers.email,
        ipAddress: auditLogs.ipAddress,
        createdAt: auditLogs.createdAt
      })
      .from(auditLogs)
      .leftJoin(crmUsers, eq(auditLogs.actorUserId, crmUsers.id))
      .orderBy(desc(auditLogs.id))
      .limit(limit + 1);

    if (cursor) {
      query.where(lt(auditLogs.id, cursor));
    }

    const items = await query;
    let nextCursor: string | null = null;
    if (items.length > limit) {
      const nextItem = items.pop();
      nextCursor = nextItem!.id.toString();
    }

    return {
      items: items.map(item => ({
        id: item.id.toString(),
        action: item.action,
        entityType: item.entityType,
        entityId: item.entityId?.toString() ?? null,
        actorUserId: item.actorUserId?.toString() ?? null,
        actorName: item.actorName ?? "Система",
        actorEmail: item.actorEmail ?? "system@internal",
        ipAddress: item.ipAddress ?? null,
        createdAt: item.createdAt.toISOString()
      })),
      nextCursor
    };
  }
}
