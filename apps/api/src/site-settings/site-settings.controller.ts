import { Body, Controller, Get, Inject, Patch, Req, UseGuards } from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type { PublicSiteSettings, SiteSettings } from "@bank-scanner/contracts/site-settings";

import { CrmAuthGuard } from "../auth/crm-auth.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { RequirePermissions } from "../auth/require-permissions.decorator.js";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import { parseSiteSettingsUpdate } from "./site-settings.input.js";
import { SiteSettingsService } from "./site-settings.service.js";

function metadata(request: FastifyRequest): {
  ipAddress: string;
  requestId: string;
  userAgent?: string;
} {
  const userAgent = request.headers["user-agent"];
  return {
    ipAddress: request.ip,
    requestId: request.id,
    ...(typeof userAgent === "string" ? { userAgent: userAgent.slice(0, 2_000) } : {})
  };
}

@Controller("site-settings")
export class PublicSiteSettingsController {
  constructor(@Inject(SiteSettingsService) private readonly service: SiteSettingsService) {}

  @Get("public")
  getPublic(): Promise<PublicSiteSettings> {
    return this.service.getPublic();
  }
}

@Controller("crm/site-settings")
@UseGuards(CrmAuthGuard, PermissionsGuard)
export class CrmSiteSettingsController {
  constructor(@Inject(SiteSettingsService) private readonly service: SiteSettingsService) {}

  @Get()
  @RequirePermissions("site.settings.manage")
  get(): Promise<SiteSettings> {
    return this.service.get();
  }

  @Patch()
  @RequirePermissions("site.settings.manage")
  @UseGuards(CsrfGuard)
  update(@Body() body: unknown, @Req() request: CrmAuthenticatedRequest): Promise<SiteSettings> {
    return this.service.update(parseSiteSettingsUpdate(body), request.crmAuth!, metadata(request));
  }
}
