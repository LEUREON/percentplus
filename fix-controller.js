const fs = require('fs');
let code = fs.readFileSync('apps/api/src/crm-catalog/crm-catalog.controller.ts', 'utf8');

const newMethods = `
  @Get("crm/bank-logos")
  @UseGuards(CrmAuthGuard, PermissionsGuard, CsrfGuard)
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
      throw new import("@nestjs/common").BadRequestException("originalName is required");
    }
    return this.service.renameBankLogo(parsePublicId(publicId), body.originalName.trim());
  }
`;

code = code.replace(`  @Get("media/bank-logos/:publicId")`, newMethods + `\n  @Get("media/bank-logos/:publicId")`);
fs.writeFileSync('apps/api/src/crm-catalog/crm-catalog.controller.ts', code);
