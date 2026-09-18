import type { CrmBankReviewPage } from "@bank-scanner/contracts/crm-reviews";
import { Body, Controller, Get, Param, Patch, Query, Req, UseGuards } from "@nestjs/common";

import { CrmAuthGuard } from "../auth/crm-auth.guard.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { RequirePermissions } from "../auth/require-permissions.decorator.js";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import { CrmReviewsService } from "./crm-reviews.service.js";
import { UnauthorizedException } from "@nestjs/common";

@Controller("crm/reviews")
@UseGuards(CrmAuthGuard, PermissionsGuard)
export class CrmReviewsController {
  constructor(private readonly reviewsService: CrmReviewsService) {}

  @Get()
  @RequirePermissions("catalog.read")
  async listReviews(
    @Query("cursor") cursor?: string,
    @Query("status") status?: string
  ): Promise<CrmBankReviewPage> {
    return this.reviewsService.listReviews(cursor, status);
  }

  @Patch(":publicId")
  @RequirePermissions("catalog.manage")
  async updateReview(
    @Param("publicId") publicId: string,
    @Body() input: { status?: "pending" | "published" | "rejected"; moderationNote?: string },
    @Req() request: CrmAuthenticatedRequest
  ): Promise<void> {
    if (!request.crmAuth) throw new UnauthorizedException();
    await this.reviewsService.updateReview(publicId, input, request.crmAuth);
  }
}
