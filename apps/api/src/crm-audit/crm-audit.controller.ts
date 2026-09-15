import { AuditLogPage } from "@bank-scanner/contracts";
import { Controller, Get, Query, UseGuards } from "@nestjs/common";

import { CrmSessionGuard } from "../auth/crm-session.guard.js";
import { PermissionGuard, RequirePermissions } from "../auth/permission.guard.js";
import { CrmAuditService } from "./crm-audit.service.js";

@Controller("v1/crm/audit-logs")
@UseGuards(CrmSessionGuard, PermissionGuard)
export class CrmAuditController {
  constructor(private readonly auditService: CrmAuditService) {}

  @Get()
  @RequirePermissions("identity.users.manage")
  async getLogs(
    @Query("limit") limit?: string,
    @Query("cursor") cursor?: string
  ): Promise<AuditLogPage> {
    const parsedLimit = limit ? parseInt(limit, 10) : 50;
    return this.auditService.getLogs(
      parsedLimit > 100 ? 100 : parsedLimit,
      cursor ? BigInt(cursor) : undefined
    );
  }
}
