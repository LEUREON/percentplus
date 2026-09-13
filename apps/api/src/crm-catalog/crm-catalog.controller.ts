import {
  BadRequestException,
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
  Req,
  Res,
  UseGuards
} from "@nestjs/common";
import type { FastifyReply, FastifyRequest } from "fastify";
import type {
  CrmBank,
  CrmBankLogoUpload,
  CrmDepositProduct,
  CrmInvestmentProduct,
  CrmInvestmentProductVersion,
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
import { CrmInvestmentProductsService } from "./crm-investment-products.service.js";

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

@Controller("crm/banks")
@UseGuards(CrmAuthGuard, PermissionsGuard)
export class CrmBankController {
  constructor(@Inject(CrmCatalogService) private readonly service: CrmCatalogService) {}

  @Get()
  @RequirePermissions("catalog.read")
  list(): Promise<CrmListResponse<CrmBank>> {
    return this.service.listBanks();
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
}

@Controller("crm/deposit-products")
@UseGuards(CrmAuthGuard, PermissionsGuard)
export class CrmDepositProductController {
  constructor(@Inject(CrmCatalogService) private readonly service: CrmCatalogService) {}

  @Get()
  @RequirePermissions("catalog.read")
  list(): Promise<CrmListResponse<CrmDepositProduct>> {
    return this.service.listProducts();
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

  @Post("crm/bank-logos")
  @UseGuards(CrmAuthGuard, PermissionsGuard, CsrfGuard)
  @RequirePermissions("catalog.bank.write")
  upload(
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmBankLogoUpload> {
    return this.service.uploadBankLogo(parseLogoUpload(body), request.crmAuth!, metadata(request));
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

@Controller("crm/investment-products")
@UseGuards(CrmAuthGuard, PermissionsGuard)
export class CrmInvestmentProductController {
  constructor(
    @Inject(CrmInvestmentProductsService)
    private readonly service: CrmInvestmentProductsService
  ) {}

  @Get()
  @RequirePermissions("catalog.read")
  list(): Promise<CrmListResponse<CrmInvestmentProduct>> {
    return this.service.list();
  }

  @Get(":publicId")
  @RequirePermissions("catalog.read")
  get(@Param("publicId") publicId: string): Promise<CrmInvestmentProduct> {
    return this.service.get(parsePublicId(publicId));
  }

  @Post()
  @RequirePermissions("catalog.product.write")
  @UseGuards(CsrfGuard)
  create(
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmInvestmentProduct> {
    return this.service.create(
      parseInvestmentProductCreate(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Get(":publicId/versions")
  @RequirePermissions("catalog.read")
  listVersions(
    @Param("publicId") publicId: string
  ): Promise<CrmListResponse<CrmInvestmentProductVersion>> {
    return this.service.listVersions(parsePublicId(publicId));
  }

  @Post(":publicId/versions")
  @RequirePermissions("catalog.version.create")
  @UseGuards(CsrfGuard)
  createVersion(
    @Param("publicId") publicId: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmInvestmentProductVersion> {
    return this.service.createVersion(
      parsePublicId(publicId),
      parseRevisionBody(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Get(":publicId/versions/:version")
  @RequirePermissions("catalog.read")
  getVersion(
    @Param("publicId") publicId: string,
    @Param("version") version: string
  ): Promise<CrmInvestmentProductVersion> {
    return this.service.getVersion(parsePublicId(publicId), parseInvestmentVersionNumber(version));
  }

  @Patch(":publicId/versions/:version")
  @RequirePermissions("catalog.version.create")
  @UseGuards(CsrfGuard)
  updateVersion(
    @Param("publicId") publicId: string,
    @Param("version") version: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmInvestmentProductVersion> {
    return this.service.updateVersion(
      parsePublicId(publicId),
      parseInvestmentVersionNumber(version),
      parseInvestmentVersionPatch(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Post(":publicId/versions/:version/submit")
  @RequirePermissions("catalog.version.submit")
  @UseGuards(CsrfGuard)
  submitVersion(
    @Param("publicId") publicId: string,
    @Param("version") version: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmInvestmentProductVersion> {
    return this.service.submit(
      parsePublicId(publicId),
      parseInvestmentVersionNumber(version),
      parseRevisionBody(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Post(":publicId/versions/:version/approve")
  @RequirePermissions("catalog.version.approve")
  @UseGuards(CsrfGuard)
  approveVersion(
    @Param("publicId") publicId: string,
    @Param("version") version: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmInvestmentProductVersion> {
    return this.service.approve(
      parsePublicId(publicId),
      parseInvestmentVersionNumber(version),
      parseRevisionBody(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Post(":publicId/versions/:version/reject")
  @RequirePermissions("catalog.version.approve")
  @UseGuards(CsrfGuard)
  rejectVersion(
    @Param("publicId") publicId: string,
    @Param("version") version: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmInvestmentProductVersion> {
    const input = parseInvestmentReject(body);
    return this.service.reject(
      parsePublicId(publicId),
      parseInvestmentVersionNumber(version),
      input.revision,
      input.comment,
      request.crmAuth!,
      metadata(request)
    );
  }

  @Post(":publicId/versions/:version/publish")
  @RequirePermissions("catalog.version.publish")
  @UseGuards(CsrfGuard)
  publishVersion(
    @Param("publicId") publicId: string,
    @Param("version") version: string,
    @Headers("idempotency-key") idempotencyKey: string | undefined,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmInvestmentProductVersion> {
    if (
      idempotencyKey === undefined ||
      idempotencyKey.trim().length === 0 ||
      idempotencyKey.length > 200
    ) {
      throw new BadRequestException("A non-empty Idempotency-Key header is required.");
    }
    return this.service.publish(
      parsePublicId(publicId),
      parseInvestmentVersionNumber(version),
      parseRevisionBody(body),
      request.crmAuth!,
      metadata(request)
    );
  }

  @Post(":publicId/versions/:version/archive")
  @RequirePermissions("catalog.version.archive")
  @UseGuards(CsrfGuard)
  archiveVersion(
    @Param("publicId") publicId: string,
    @Param("version") version: string,
    @Body() body: unknown,
    @Req() request: CrmAuthenticatedRequest
  ): Promise<CrmInvestmentProductVersion> {
    return this.service.archiveVersion(
      parsePublicId(publicId),
      parseInvestmentVersionNumber(version),
      parseRevisionBody(body),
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
  ): Promise<CrmInvestmentProduct> {
    return this.service.archiveProduct(
      parsePublicId(publicId),
      parseRevisionBody(body),
      request.crmAuth!,
      metadata(request)
    );
  }
}
