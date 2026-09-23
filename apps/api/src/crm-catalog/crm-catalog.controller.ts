import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get, Query,
  Headers,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards
} from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import type {
  CrmBank,
  CrmBankLogoUpload,
  CrmDepositProduct,
  CrmListResponse
} from "@bank-scanner/contracts/crm-catalog";

import { CrmAuthGuard } from "../auth/crm-auth.guard.js";
import { CsrfGuard } from "../auth/csrf.guard.js";
import { PermissionsGuard } from "../auth/permissions.guard.js";
import { RequirePermissions } from "../auth/require-permissions.decorator.js";
import type { CrmAuthenticatedRequest } from "../auth/auth.types.js";
import {
  parseBankCreate,
  parseBankPatch,
  parseInvestmentReject,
  parseInvestmentProductCreate,
  parseInvestmentVersionNumber,
  parseInvestmentVersionPatch,
  parseProductCreate,
  parseProductPatch,
  parsePublicId,
  parseRevisionBody
} from "./crm-catalog.input.js";
import { CrmCatalogService } from "./crm-catalog.service.js";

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

function parseLogoUpload(body: unknown): {
  content: Buffer;
  fileName: string;
  mimeType: "image/png" | "image/webp";
} {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new BadRequestException("Logo upload must be a JSON object.");
  }
  const value = body as Record<string, unknown>;
  if (
    typeof value.fileName !== "string" ||
    value.fileName.trim().length === 0 ||
    value.fileName.length > 240 ||
    (value.mimeType !== "image/png" && value.mimeType !== "image/webp") ||
    typeof value.dataBase64 !== "string" ||
    value.dataBase64.length === 0 ||
    value.dataBase64.length > 720_000
  ) {
    throw new BadRequestException("Use a PNG or WebP logo up to 512 KB.");
  }
  const content = Buffer.from(value.dataBase64, "base64");
  if (content.byteLength === 0 || content.byteLength > 524_288) {
    throw new BadRequestException("The logo file must not exceed 512 KB.");
  }
  return { content, fileName: value.fileName.trim(), mimeType: value.mimeType };
}


function parseCommonUpload(body: unknown): {
  content: Buffer;
  fileName: string;
  mimeType: string;
} {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new BadRequestException("Upload must be a JSON object.");
  }
  const value = body as Record<string, unknown>;
  if (
    typeof value.fileName !== "string" ||
    value.fileName.trim().length === 0 ||
    value.fileName.length > 240 ||
    typeof value.mimeType !== "string" ||
    typeof value.dataBase64 !== "string" ||
    value.dataBase64.length === 0 ||
    value.dataBase64.length > 14_000_000
  ) {
    throw new BadRequestException("Invalid file or file too large (max 10MB).");
  }
  const content = Buffer.from(value.dataBase64, "base64");
  if (content.byteLength === 0 || content.byteLength > 10_485_760) {
    throw new BadRequestException("The file must not exceed 10 MB.");
  }
  return { content, fileName: value.fileName.trim(), mimeType: value.mimeType };
}

@Controller("crm/banks")
@UseGuards(CrmAuthGuard, PermissionsGuard)
export class CrmBankController {
  constructor(@Inject(CrmCatalogService) private readonly service: CrmCatalogService) {}

  @Get()
  @RequirePermissions("catalog.read")
  list(): Promise<CrmListResponse<CrmBank>> {
    return this.service.listBanks();
  }


  @Get("archived")
  @RequirePermissions("catalog.read")
  listArchived(): Promise<CrmListResponse<CrmBank>> {
    return this.service.listArchivedBanks();
  }

  @Get(":publicId")
  @RequirePermissions("catalog.read")
  get(@Param("publicId") publicId: string): Promise<CrmBank> {
    return this.service.getBank(parsePublicId(publicId));
  }

  @Post()
  @RequirePermissions("catalog.bank.write")
  @UseGuards(CsrfGuard)
  create(@Body() body: unknown, @Req() request: CrmAuthenticatedRequest): Promise<CrmBank> {
    return this.service.createBank(parseBankCreate(body), request.crmAuth!, metadata(request));
  }

  @Patch(":publicId")
  @RequirePermissions("catalog.bank.write")
  @UseGuards(CsrfGuard)
  update(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmBank> {
    return this.service.updateBank(
      parsePublicId(publicId),
      parseBankPatch(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Post(":publicId/archive")
  @HttpCode(200)
  @RequirePermissions("catalog.bank.write")
  @UseGuards(CsrfGuard)
  archive(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmBank> {
    return this.service.archiveBank(
      parsePublicId(publicId),
      parseRevisionBody(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Post(":publicId/restore")
  @HttpCode(200)
  @RequirePermissions("catalog.bank.write")
  @UseGuards(CsrfGuard)
  restore(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmBank> {
    return this.service.restoreBank(
      parsePublicId(publicId),
      parseRevisionBody(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Delete(":publicId")
  @HttpCode(204)
  @RequirePermissions("catalog.bank.write")
  @UseGuards(CsrfGuard)
  async delete(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<void> {
    await this.service.deleteBank(
      parsePublicId(publicId),
      parseRevisionBody(body),
      request.crmAuth!,
      metadata(request)
    );
  }

}

@Controller("crm/deposit-products")
@UseGuards(CrmAuthGuard, PermissionsGuard)
export class CrmDepositProductController {
  constructor(@Inject(CrmCatalogService) private readonly service: CrmCatalogService) {}

  @Get()
  @RequirePermissions("catalog.read")
  list(@Query("cursor") cursor?: string): Promise<CrmListResponse<CrmDepositProduct>> {
    return this.service.listProducts(cursor === undefined ? undefined : parsePublicId(cursor));
  }

  @Get(":publicId")
  @RequirePermissions("catalog.read")
  get(@Param("publicId") publicId: string): Promise<CrmDepositProduct> {
    return this.service.getProduct(parsePublicId(publicId));
  }

  @Post()
  @RequirePermissions("catalog.product.write")
  @UseGuards(CsrfGuard)
  create(
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmDepositProduct> {
    return this.service.createProduct(
      parseProductCreate(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Patch(":publicId")
  @RequirePermissions("catalog.product.write")
  @UseGuards(CsrfGuard)
  update(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmDepositProduct> {
    return this.service.updateProduct(
      parsePublicId(publicId),
      parseProductPatch(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Post(":publicId/archive")
  @HttpCode(200)
  @RequirePermissions("catalog.product.write")
  @UseGuards(CsrfGuard)
  archive(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmDepositProduct> {
    return this.service.archiveProduct(
      parsePublicId(publicId),
      parseRevisionBody(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Delete(":publicId")
  @HttpCode(204)
  @RequirePermissions("catalog.product.write")
  @UseGuards(CsrfGuard)
  async delete(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<void> {
    await this.service.deleteProduct(
      parsePublicId(publicId),
      parseRevisionBody(body),
      request.crmAuth!,
      metadata(request)
    );
  }
}

@Controller()
export class BankLogoController {
  constructor(@Inject(CrmCatalogService) private readonly service: CrmCatalogService) {}

  @Post("crm/common-files")
  @UseGuards(CrmAuthGuard, PermissionsGuard, CsrfGuard)
  @RequirePermissions("catalog.bank.write")
  uploadCommon(
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<{ publicId: string; url: string }> {
    return this.service.uploadCommonFile(parseCommonUpload(body), request.crmAuth!);
  }

  @Get("media/uploads/:publicId")
  async readCommon(@Param("publicId") publicId: string, @Res() reply: FastifyReply): Promise<void> {
    const file = await this.service.readCommonFile(parsePublicId(publicId));
    reply
      .header("Cache-Control", "public, max-age=31536000, immutable")
      .header("Content-Type", file.mimeType)
      .send(file.content);
  }

  @Get("crm/common-files")
  @UseGuards(CrmAuthGuard, PermissionsGuard)
  @RequirePermissions("catalog.bank.write")
  listCommon(@Query("q") query?: string): Promise<CrmListResponse<import("@bank-scanner/contracts/crm-catalog").CrmCommonFile>> {
    return this.service.listCommonFiles(query);
  }

  @Delete("crm/common-files/:publicId")
  @UseGuards(CrmAuthGuard, PermissionsGuard, CsrfGuard)
  @RequirePermissions("catalog.bank.write")
  deleteCommon(@Param("publicId") publicId: string): Promise<void> {
    return this.service.deleteCommonFile(parsePublicId(publicId));
  }

  @Patch("crm/common-files/:publicId")
  @UseGuards(CrmAuthGuard, PermissionsGuard, CsrfGuard)
  @RequirePermissions("catalog.bank.write")
  renameCommon(@Param("publicId") publicId: string, @Body() body: any): Promise<void> {
    if (!body || typeof body.originalName !== "string" || !body.originalName.trim()) {
      throw new BadRequestException("originalName is required");
    }
    return this.service.renameCommonFile(parsePublicId(publicId), body.originalName.trim());
  }


  @Post("crm/bank-logos")
  @UseGuards(CrmAuthGuard, PermissionsGuard, CsrfGuard)
  @RequirePermissions("catalog.bank.write")
  upload(
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmBankLogoUpload> {
    return this.service.uploadBankLogo(parseLogoUpload(body), request.crmAuth!, metadata(request));
  }


  @Get("crm/bank-logos")
  @UseGuards(CrmAuthGuard, PermissionsGuard)
  @RequirePermissions("catalog.bank.write")
  list(@Query("q") query?: string): Promise<CrmListResponse<import("@bank-scanner/contracts/crm-catalog").CrmBankLogoFile>> {
    return this.service.listBankLogos(query);
  }

  @Delete("crm/bank-logos/:publicId")
  @UseGuards(CrmAuthGuard, PermissionsGuard, CsrfGuard)
  @RequirePermissions("catalog.bank.write")
  delete(@Param("publicId") publicId: string): Promise<void> {
    return this.service.deleteBankLogo(parsePublicId(publicId));
  }

  @Patch("crm/bank-logos/:publicId")
  @UseGuards(CrmAuthGuard, PermissionsGuard, CsrfGuard)
  @RequirePermissions("catalog.bank.write")
  rename(@Param("publicId") publicId: string, @Body() body: any): Promise<void> {
    if (!body || typeof body.originalName !== "string" || !body.originalName.trim()) {
      throw new BadRequestException("originalName is required");
    }
    return this.service.renameBankLogo(parsePublicId(publicId), body.originalName.trim());
  }

  @Get("media/bank-logos/:publicId")
  async read(@Param("publicId") publicId: string, @Res() reply: FastifyReply): Promise<void> {
    const file = await this.service.readBankLogo(parsePublicId(publicId));
    reply
      .header("Cache-Control", "public, max-age=31536000, immutable")
      .header("Content-Type", file.mimeType)
      .send(file.content);
  }
}
