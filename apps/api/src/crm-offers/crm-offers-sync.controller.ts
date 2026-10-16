import { Body, Controller, Get, Inject, Post, Req, UseGuards } from "@nestjs/common";
import { CrmAuthGuard } from "../auth/crm-auth.guard.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { RequirePermissions } from "../auth/require-permissions.decorator.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import { CrmOffersSyncService } from "./crm-offers-sync.service.js";

@Controller("crm/offers-sync")
@UseGuards(CrmAuthGuard, PermissionsGuard)
export class CrmOffersSyncController {
  constructor(@Inject(CrmOffersSyncService) private readonly syncService: CrmOffersSyncService) {}

  @Get("export")
  @RequirePermissions("catalog.read")
  async exportRates() {
    return this.syncService.exportRates();
  }

  @Post("import")
  @RequirePermissions("catalog.offer.write")
  @UseGuards(CsrfGuard)
  async importRates(@Body() body: unknown, @Req() request: CrmAuthenticatedRequest) {
    return this.syncService.importRates(body, request.crmAuth!);
  }
}
