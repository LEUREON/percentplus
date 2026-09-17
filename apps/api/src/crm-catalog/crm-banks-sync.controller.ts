import { Body, Controller, Get, Inject, Post, Req, UseGuards } from "@nestjs/common";
import { CrmAuthGuard } from "../auth/crm-auth.guard.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { RequirePermissions } from "../auth/require-permissions.decorator.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import { CrmBanksSyncService } from "./crm-banks-sync.service.js";

@Controller("crm/banks-sync")
@UseGuards(CrmAuthGuard, PermissionsGuard)
export class CrmBanksSyncController {
  constructor(@Inject(CrmBanksSyncService) private readonly syncService: CrmBanksSyncService) {}

  @Get("export")
  @RequirePermissions("catalog.read")
  async exportBanks() {
    return this.syncService.exportBanks();
  }

  @Post("import")
  @RequirePermissions("catalog.bank.write")
  @UseGuards(CsrfGuard)
  async importBanks(@Body() body: unknown, @Req() request: CrmAuthenticatedRequest) {
    return this.syncService.importBanks(body, request.crmAuth!);
  }
}
