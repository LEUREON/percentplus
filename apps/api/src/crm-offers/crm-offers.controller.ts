import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards
} from "@nestjs/common";
import type { FastifyRequest } from "fastify";
import type {
  CrmDepositOffer,
  CrmDepositOfferVersion,
  CrmListResponse
} from "@bank-scanner/contracts/crm-catalog";

import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import { CrmAuthGuard } from "../auth/crm-auth.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { RequirePermissions } from "../auth/require-permissions.decorator.js";
import { CrmOfferVersionsService } from "./crm-offer-versions.service.js";
import {
  parseOfferCreate,
  parseOfferPatch,
  parseRateBandCreate,
  parseRateBandPatch,
  parseReject,
  parseTransition,
  parseUuid,
  parseVersionCreate,
  parseVersionNumber,
  parseVersionPatch
} from "./crm-offers.input.js";
import { CrmOffersService } from "./crm-offers.service.js";

function metadata(request: FastifyRequest): {
  ipAddress: string;
  requestId: string;
  userAgent?: string;
} {
  const value = request.headers["user-agent"];

  return {
    ipAddress: request.ip,
    requestId: request.id,
    ...(typeof value === "string" ? { userAgent: value.slice(0, 2_000) } : {})
  };
}

@Controller("crm/deposit-offers")
@UseGuards(CrmAuthGuard, PermissionsGuard)
export class CrmOffersController {
  constructor(
    @Inject(CrmOffersService)
    private readonly offers: CrmOffersService,
    @Inject(CrmOfferVersionsService)
    private readonly versions: CrmOfferVersionsService
  ) {}

  @Get()
  @RequirePermissions("catalog.read")
  listOffers(@Query("cursor") cursor?: string): Promise<CrmListResponse<CrmDepositOffer>> {
    return this.offers.list(cursor === undefined ? undefined : parseUuid(cursor));
  }

  @Post()
  @RequirePermissions("catalog.offer.write")
  @UseGuards(CsrfGuard)
  createOffer(
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmDepositOffer> {
    return this.offers.create(parseOfferCreate(body), request.crmAuth!, metadata(request));
  }

  @Get(":offerPublicId")
  @RequirePermissions("catalog.read")
  getOffer(@Param("offerPublicId") offerPublicId: string): Promise<CrmDepositOffer> {
    return this.offers.get(parseUuid(offerPublicId));
  }

  @Patch(":offerPublicId")
  @RequirePermissions("catalog.offer.write")
  @UseGuards(CsrfGuard)
  updateOffer(
    @Param("offerPublicId") offerPublicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmDepositOffer> {
    return this.offers.update(
      parseUuid(offerPublicId),
      parseOfferPatch(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Post(":offerPublicId/archive")
  @RequirePermissions("catalog.offer.write")
  @UseGuards(CsrfGuard)
  archiveOffer(
    @Param("offerPublicId") offerPublicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmDepositOffer> {
    return this.offers.archive(
      parseUuid(offerPublicId),
      parseTransition(body).revision,
      request.crmAuth!,
      metadata(request)
    );
  }

  @Get(":offerPublicId/versions")
  @RequirePermissions("catalog.read")
  listVersions(
    @Param("offerPublicId") offerPublicId: string
  ): Promise<CrmListResponse<CrmDepositOfferVersion>> {
    return this.versions.list(parseUuid(offerPublicId));
  }

  @Post(":offerPublicId/versions")
  @RequirePermissions("catalog.version.create")
  @UseGuards(CsrfGuard)
  createVersion(
    @Param("offerPublicId") offerPublicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmDepositOfferVersion> {
    return this.versions.create(
      parseUuid(offerPublicId),
      parseVersionCreate(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Get(":offerPublicId/versions/:version")
  @RequirePermissions("catalog.read")
  getVersion(
    @Param("offerPublicId") offerPublicId: string,
    @Param("version") version: string
  ): Promise<CrmDepositOfferVersion> {
    return this.versions.get(parseUuid(offerPublicId), parseVersionNumber(version));
  }

  @Patch(":offerPublicId/versions/:version")
  @RequirePermissions("catalog.version.create")
  @UseGuards(CsrfGuard)
  updateVersion(
    @Param("offerPublicId") offerPublicId: string,
    @Param("version") version: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmDepositOfferVersion> {
    return this.versions.update(
      parseUuid(offerPublicId),
      parseVersionNumber(version),
      parseVersionPatch(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Post(":offerPublicId/versions/:version/rate-bands")
  @RequirePermissions("catalog.version.create")
  @UseGuards(CsrfGuard)
  createRateBand(
    @Param("offerPublicId") offerPublicId: string,
    @Param("version") version: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmDepositOfferVersion> {
    const { versionRevision, ...input } = parseRateBandCreate(body);

    return this.versions.createRateBand(
      parseUuid(offerPublicId),
      parseVersionNumber(version),
      versionRevision,
      input,
      request.crmAuth!,
      metadata(request)
    );
  }

  @Patch(":offerPublicId/versions/:version/rate-bands/:bandPublicId")
  @RequirePermissions("catalog.version.create")
  @UseGuards(CsrfGuard)
  updateRateBand(
    @Param("offerPublicId") offerPublicId: string,
    @Param("version") version: string,
    @Param("bandPublicId") bandPublicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmDepositOfferVersion> {
    return this.versions.updateRateBand(
      parseUuid(offerPublicId),
      parseVersionNumber(version),
      parseUuid(bandPublicId, "Path bandPublicId"),
      parseRateBandPatch(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Delete(":offerPublicId/versions/:version/rate-bands/:bandPublicId")
  @RequirePermissions("catalog.version.create")
  @UseGuards(CsrfGuard)
  deleteRateBand(
    @Param("offerPublicId") offerPublicId: string,
    @Param("version") version: string,
    @Param("bandPublicId") bandPublicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmDepositOfferVersion> {
    const input = parseRateBandPatch(body);

    return this.versions.deleteRateBand(
      parseUuid(offerPublicId),
      parseVersionNumber(version),
      parseUuid(bandPublicId, "Path bandPublicId"),
      input.versionRevision,
      input.revision,
      request.crmAuth!,
      metadata(request)
    );
  }

  @Post(":offerPublicId/versions/:version/submit")
  @RequirePermissions("catalog.version.submit")
  @UseGuards(CsrfGuard)
  submitVersion(
    @Param("offerPublicId") offerPublicId: string,
    @Param("version") version: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmDepositOfferVersion> {
    return this.versions.submit(
      parseUuid(offerPublicId),
      parseVersionNumber(version),
      parseTransition(body).revision,
      request.crmAuth!,
      metadata(request)
    );
  }

  @Post(":offerPublicId/versions/:version/approve")
  @RequirePermissions("catalog.version.approve")
  @UseGuards(CsrfGuard)
  approveVersion(
    @Param("offerPublicId") offerPublicId: string,
    @Param("version") version: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmDepositOfferVersion> {
    return this.versions.approve(
      parseUuid(offerPublicId),
      parseVersionNumber(version),
      parseTransition(body).revision,
      request.crmAuth!,
      metadata(request)
    );
  }

  @Post(":offerPublicId/versions/:version/reject")
  @RequirePermissions("catalog.version.approve")
  @UseGuards(CsrfGuard)
  rejectVersion(
    @Param("offerPublicId") offerPublicId: string,
    @Param("version") version: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmDepositOfferVersion> {
    const input = parseReject(body);

    return this.versions.reject(
      parseUuid(offerPublicId),
      parseVersionNumber(version),
      input.revision,
      input.comment,
      request.crmAuth!,
      metadata(request)
    );
  }

  @Post(":offerPublicId/versions/:version/publish")
  @RequirePermissions("catalog.version.publish")
  @UseGuards(CsrfGuard)
  publishVersion(
    @Param("offerPublicId") offerPublicId: string,
    @Param("version") version: string,
    @Headers("idempotency-key") idempotencyKey: string | undefined,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmDepositOfferVersion> {
    if (
      idempotencyKey === undefined ||
      idempotencyKey.trim().length === 0 ||
      idempotencyKey.length > 200
    ) {
      throw new BadRequestException("A non-empty Idempotency-Key header is required.");
    }

    return this.versions.publish(
      parseUuid(offerPublicId),
      parseVersionNumber(version),
      parseTransition(body).revision,
      request.crmAuth!,
      metadata(request)
    );
  }

  @Post(":offerPublicId/versions/:version/archive")
  @RequirePermissions("catalog.version.archive")
  @UseGuards(CsrfGuard)
  archiveVersion(
    @Param("offerPublicId") offerPublicId: string,
    @Param("version") version: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmDepositOfferVersion> {
    return this.versions.archive(
      parseUuid(offerPublicId),
      parseVersionNumber(version),
      parseTransition(body).revision,
      request.crmAuth!,
      metadata(request)
    );
  }
}
