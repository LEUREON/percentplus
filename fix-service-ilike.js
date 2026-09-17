const fs = require('fs');
let code = fs.readFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', 'utf8');

code = code.replace(
  `import { and, asc, desc, eq, inArray, isNull, isNotNull, sql } from "drizzle-orm";`,
  `import { and, asc, desc, eq, ilike, inArray, isNull, isNotNull, sql } from "drizzle-orm";`
);

code = code.replace(
  `baseQuery = baseQuery.where(sql\`"original_name" ILIKE \${'%' + query + '%'}\`) as any;`,
  `baseQuery = baseQuery.where(ilike(commonFiles.originalName, '%' + query + '%')) as any;`
);

code = code.replace(
  `baseQuery = baseQuery.where(sql\`"original_name" ILIKE \${'%' + query + '%'}\`) as any;`,
  `baseQuery = baseQuery.where(ilike(bankLogoFiles.originalName, '%' + query + '%')) as any;`
);

fs.writeFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', code);
