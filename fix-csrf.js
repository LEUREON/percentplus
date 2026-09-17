const fs = require('fs');
let code = fs.readFileSync('apps/api/src/crm-catalog/crm-catalog.controller.ts', 'utf8');

code = code.replace(
  `@Get("crm/bank-logos")\n  @UseGuards(CrmAuthGuard, PermissionsGuard, CsrfGuard)`,
  `@Get("crm/bank-logos")\n  @UseGuards(CrmAuthGuard, PermissionsGuard)`
);

fs.writeFileSync('apps/api/src/crm-catalog/crm-catalog.controller.ts', code);
