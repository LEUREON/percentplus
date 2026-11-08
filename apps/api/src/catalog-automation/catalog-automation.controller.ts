import { Body, Controller, Get, Inject, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { CrmAuthGuard } from "../auth/crm-auth.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { RequirePermissions } from "../auth/require-permissions.decorator.js";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import { CatalogAutomationService } from "./catalog-automation.service.js";
@Controller("crm/catalog-automation")
@UseGuards(CrmAuthGuard, PermissionsGuard)
export class CatalogAutomationController {
  constructor(
    @Inject(CatalogAutomationService) private readonly service: CatalogAutomationService
  ) {}
  @Get("status")
  @RequirePermissions("catalog.read")
  status() {
    return this.service.getStatus();
  }
  @Get("runs/:id/report")
  @RequirePermissions("catalog.read")
  report(@Param("id") id: string) {
    return this.service.getRunReport(id);
  }
  @Get("runs/:id/diagnostics")
  @RequirePermissions("catalog.read")
  diagnostics(@Param("id") id: string) {
    return this.service.getRunDiagnostics(id);
  }
  @Patch("settings")
  @UseGuards(CsrfGuard)
  @RequirePermissions(
    "site.settings.manage",
    "catalog.offer.write",
    "catalog.product.write",
    "catalog.version.publish"
  )
  settings(@Body() body: unknown, @Req() request: CrmAuthenticatedRequest) {
    return this.service.updateSettings(body, request);
  }
  @Post("run")
  @UseGuards(CsrfGuard)
  @RequirePermissions(
    "site.settings.manage",
    "catalog.offer.write",
    "catalog.product.write",
    "catalog.version.publish"
  )
  run(@Req() request: CrmAuthenticatedRequest) {
    return this.service.start(request);
  }
  @Post("pause")
  @UseGuards(CsrfGuard)
  @RequirePermissions("site.settings.manage")
  pause(@Req() request: CrmAuthenticatedRequest) {
    return this.service.pause(request);
  }
  @Post("tasks/:id/retry")
  @UseGuards(CsrfGuard)
  @RequirePermissions(
    "site.settings.manage",
    "catalog.offer.write",
    "catalog.product.write",
    "catalog.version.publish"
  )
  retry(@Param("id") id: string, @Req() request: CrmAuthenticatedRequest) {
    return this.service.retry(id, request);
  }
}
