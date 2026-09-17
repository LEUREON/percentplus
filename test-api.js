const fs = require('fs');
let code = fs.readFileSync('apps/api/src/crm-catalog/crm-catalog.controller.ts', 'utf8');

code = code.replace(
  /@Get\("crm\/common-files"\)\n  @UseGuards\(CrmAuthGuard, PermissionsGuard\)\n  @RequirePermissions\("catalog\.bank\.write"\)/g,
  `@Get("crm/common-files")`
);

fs.writeFileSync('apps/api/src/crm-catalog/crm-catalog.controller.ts', code);
