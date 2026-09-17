import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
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
  ConsultationAcceptedResponse,
  ConsultationAssigneeOption,
  ConsultationIntakeConfigResponse,
  CrmConsultationComment,
  CrmConsultationDetail,
  CrmConsultationPage,
  RevealedConsultationContact
} from "@bank-scanner/contracts/consultations";

import { CrmAuthGuard } from "../auth/crm-auth.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { RequirePermissions } from "../auth/require-permissions.decorator.js";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import {
  parseAssign,
  parseComment,
  parseFlags,
  parseIdempotencyKey,
  parseListQuery,
  parsePublicConsultation,
  parsePublicId,
  parseRevision,
  parseStatus
} from "./consultations.input.js";
import { CrmConsultationsService } from "./crm-consultations.service.js";
import { PublicConsultationsService } from "./public-consultations.service.js";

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

@Controller("consultation-requests")
export class PublicConsultationsController {
  constructor(
    @Inject(PublicConsultationsService) private readonly service: PublicConsultationsService
  ) {}

  @Get("config")
  config(): ConsultationIntakeConfigResponse {
    return this.service.config();
  }

  @Post()
  @HttpCode(202)
  submit(
    @Body() body: unknown,
    @Headers("idempotency-key") idempotencyKey: string | undefined,
    @Req() request: FastifyRequest
  ): Promise<ConsultationAcceptedResponse> {
    return this.service.submit(
      parsePublicConsultation(body),
      parseIdempotencyKey(idempotencyKey),
      metadata(request)
    );
  }
}

@Controller("crm/consultation-requests")
@UseGuards(CrmAuthGuard, PermissionsGuard)
export class CrmConsultationsController {
  constructor(@Inject(CrmConsultationsService) private readonly service: CrmConsultationsService) {}

  @Get()
  @RequirePermissions("consultations.read")
  list(
    @Query() query: Record<string, unknown>,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmConsultationPage> {
    return this.service.list(request.crmAuth!, parseListQuery(query));
  }

  @Get("assignees")
  @RequirePermissions("consultations.manage")
  listAssignees(@Req() request: CrmAuthenticatedRequest): Promise<ConsultationAssigneeOption[]> {
    return this.service.listAssignees(request.crmAuth!);
  }

  @Get(":publicId")
  @RequirePermissions("consultations.read")
  get(
    @Param("publicId") publicId: string,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmConsultationDetail> {
    return this.service.get(parsePublicId(publicId), request.crmAuth!);
  }

  @Post(":publicId/assign")
  @HttpCode(200)
  @RequirePermissions("consultations.manage")
  @UseGuards(CsrfGuard)
  assign(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmConsultationDetail> {
    return this.service.assign(
      parsePublicId(publicId),
      parseAssign(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Patch(":publicId/status")
  @RequirePermissions("consultations.manage")
  @UseGuards(CsrfGuard)
  
  @Patch(":publicId/flags")
  @RequirePermissions("consultations.manage")
  @UseGuards(CsrfGuard)
  updateFlags(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmConsultationDetail> {
    return this.service.updateFlags(
      parsePublicId(publicId),
      parseFlags(body),
      request.crmAuth!
    );
  }

  updateStatus(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmConsultationDetail> {
    return this.service.updateStatus(
      parsePublicId(publicId),
      parseStatus(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Post(":publicId/close")
  @HttpCode(200)
  @RequirePermissions("consultations.manage")
  @UseGuards(CsrfGuard)
  close(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmConsultationDetail> {
    return this.service.updateStatus(
      parsePublicId(publicId),
      parseStatus(body, true),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Post(":publicId/comments")
  @RequirePermissions("consultations.manage")
  @UseGuards(CsrfGuard)
  addComment(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmConsultationComment> {
    return this.service.addComment(
      parsePublicId(publicId),
      parseComment(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Post(":publicId/reveal-contact")
  @HttpCode(200)
  @RequirePermissions("consultations.contact.reveal")
  @UseGuards(CsrfGuard)
  revealContact(
    @Param("publicId") publicId: string,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<RevealedConsultationContact> {
    return this.service.revealContact(parsePublicId(publicId), request.crmAuth!, metadata(request));
  }

  @Post(":publicId/anonymize")
  @HttpCode(200)
  @RequirePermissions("consultations.manage")
  @UseGuards(CsrfGuard)
  anonymize(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmConsultationDetail> {
    return this.service.anonymize(
      parsePublicId(publicId),
      parseRevision(body),
      request.crmAuth!,
      metadata(request)
    );
  }


  @Post(":publicId/archive")
  @RequirePermissions("consultations.manage")
  @UseGuards(CsrfGuard)
  async archive(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmConsultationDetail> {
    return this.service.archive(
      parsePublicId(publicId),
      parseRevision(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Delete(":publicId")
  @HttpCode(204)
  @RequirePermissions("consultations.manage")
  @UseGuards(CsrfGuard)
  async delete(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<void> {
    await this.service.delete(
      parsePublicId(publicId),
      parseRevision(body),
      request.crmAuth!,
      metadata(request)
    );
  }
}
