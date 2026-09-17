const fs = require('fs');
let code = fs.readFileSync('apps/api/src/crm-catalog/crm-catalog.controller.ts', 'utf8');

code = code.replace(
  `  @Get("crm/common-files")\n  @UseGuards(CrmAuthGuard, PermissionsGuard)\n  @RequirePermissions("catalog.bank.write")\n  listCommon(`,
  `  @Get("crm/common-files")\n  listCommon(`
);

fs.writeFileSync('apps/api/src/crm-catalog/crm-catalog.controller.ts', code);
