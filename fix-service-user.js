const fs = require('fs');
let code = fs.readFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', 'utf8');

code = code.replace(
  `user: { id: number | string }`,
  `user: import("../auth/auth.types.js").CrmAuthContext`
);

code = code.replace(
  `createdBy: BigInt(user.id)`,
  `createdBy: user.user.id`
);

fs.writeFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', code);
