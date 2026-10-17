import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import { CrmAuthGuard } from "../auth/crm-auth.guard.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { RequirePermissions } from "../auth/require-permissions.decorator.js";
import { ProductDraftAiService } from "./product-draft-ai.service.js";

@Controller("crm/ai-product-drafts")
@UseGuards(CrmAuthGuard, PermissionsGuard)
@RequirePermissions("catalog.read", "catalog.product.write")
export class ProductDraftAiController {
  constructor(@Inject(ProductDraftAiService) private readonly service: ProductDraftAiService) {}
  @Post()
  @UseGuards(CsrfGuard)
  start(@Body() body: unknown, @Req() request: CrmAuthenticatedRequest) {
    return this.service.start(body, request);
  }
  @Post(":jobId/cancel")
  @UseGuards(CsrfGuard)
  cancel(@Param("jobId") id: string, @Req() request: CrmAuthenticatedRequest) {
    return this.service.cancel(id, request.crmAuth!.user.publicId);
  }
  @Get(":jobId")
  get(@Param("jobId") id: string, @Req() request: CrmAuthenticatedRequest) {
    return this.service.get(id, request.crmAuth!.user.publicId);
  }
}
