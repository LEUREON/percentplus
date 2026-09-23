import type { CrmBankReviewPage } from "@bank-scanner/contracts/crm-reviews";
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Post, Query, Req, UnauthorizedException, UseGuards } from "@nestjs/common";
import { parseReviewUpdate } from "./crm-reviews.input.js";
import { CrmAuthGuard } from "../auth/crm-auth.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { RequirePermissions } from "../auth/require-permissions.decorator.js";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import { CrmReviewsService } from "./crm-reviews.service.js";

@Controller("crm/reviews")
@UseGuards(CrmAuthGuard, PermissionsGuard)
export class CrmReviewsController {
  constructor(@Inject(CrmReviewsService) private readonly reviewsService: CrmReviewsService) {}

  @Get("unread-count")
  @RequirePermissions("catalog.read")
  unreadCount(@Req() request: CrmAuthenticatedRequest): Promise<{ count: number }> {
    if (!request.crmAuth) throw new UnauthorizedException();
    return this.reviewsService.unreadCount(request.crmAuth.user.id);
  }

  @Get()
  @RequirePermissions("catalog.read")
  listReviews(@Req() request: CrmAuthenticatedRequest, @Query("cursor") cursor?: string, @Query("filter") filter?: string, @Query("bankPublicId") bankPublicId?: string): Promise<CrmBankReviewPage> {
    if (!request.crmAuth) throw new UnauthorizedException();
    return this.reviewsService.listReviews(request.crmAuth.user.id, cursor, filter, bankPublicId);
  }

  @Get("banks")
  @RequirePermissions("catalog.read")
  reviewBanks() { return this.reviewsService.reviewBanks(); }

  @Patch(":publicId")
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.bank.write")
  async update(@Param("publicId", new ParseUUIDPipe()) publicId: string, @Body() body: unknown, @Req() request: CrmAuthenticatedRequest) {
    if (!request.crmAuth) throw new UnauthorizedException();
    return this.reviewsService.update(publicId, parseReviewUpdate(body), request.crmAuth, request.id);
  }

  @Post(":publicId/read")
  @HttpCode(204)
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.read")
  async markRead(@Param("publicId", new ParseUUIDPipe()) publicId: string, @Req() request: CrmAuthenticatedRequest): Promise<void> {
    if (!request.crmAuth) throw new UnauthorizedException();
    await this.reviewsService.markRead(publicId, request.crmAuth.user.id);
  }

  @Delete(":publicId")
  @HttpCode(204)
  @UseGuards(CsrfGuard)
  @RequirePermissions("catalog.bank.write")
  async archive(@Param("publicId", new ParseUUIDPipe()) publicId: string, @Req() request: CrmAuthenticatedRequest): Promise<void> {
    if (!request.crmAuth) throw new UnauthorizedException();
    await this.reviewsService.archive(publicId, request.crmAuth, request.id);
  }
}
