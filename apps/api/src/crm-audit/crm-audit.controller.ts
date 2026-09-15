import type { AuditLogPage } from "@bank-scanner/contracts/audit";
import { Controller, Get, Inject, Query, UseGuards } from "@nestjs/common";

import { CrmAuthGuard } from "../auth/crm-auth.guard.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { RequirePermissions } from "../auth/require-permissions.decorator.js";
import { CrmAuditService } from "./crm-audit.service.js";

@Controller("crm/audit-logs")
@UseGuards(CrmAuthGuard, PermissionsGuard)
export class CrmAuditController {
  constructor(@Inject(CrmAuditService) private readonly auditService: CrmAuditService) {}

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
