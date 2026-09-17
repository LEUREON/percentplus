const fs = require('fs');
let code = fs.readFileSync('apps/api/src/crm-catalog/crm-catalog.controller.ts', 'utf8');

// 1. Add Query to imports
code = code.replace(/Get,/g, 'Get, Query,');
code = code.replace(/import\("@nestjs\/common"\)\.BadRequestException/g, 'BadRequestException');

// 2. Add parseCommonUpload before @Controller("crm/banks")
const parserCode = `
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
`;
code = code.replace(`@Controller("crm/banks")`, parserCode + `\n@Controller("crm/banks")`);

// 3. Add methods to BankLogoController
const newControllerMethods = `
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
`;

code = code.replace(`export class BankLogoController {\n  constructor(@Inject(CrmCatalogService) private readonly service: CrmCatalogService) {}`, `export class BankLogoController {\n  constructor(@Inject(CrmCatalogService) private readonly service: CrmCatalogService) {}\n` + newControllerMethods);
fs.writeFileSync('apps/api/src/crm-catalog/crm-catalog.controller.ts', code);
