const fs = require('fs');
let code = fs.readFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', 'utf8');

code = code.replace(
  `async listCommonFiles(query?: string): Promise<import("@bank-scanner/contracts/crm-catalog").CrmListResponse<import("@bank-scanner/contracts/crm-catalog").CrmCommonFile>> {\n    const db = this.connection.database;`,
  `async listCommonFiles(query?: string): Promise<import("@bank-scanner/contracts/crm-catalog").CrmListResponse<import("@bank-scanner/contracts/crm-catalog").CrmCommonFile>> {\n    try {\n    const db = this.connection.database;`
);

code = code.replace(
  `    };\n  }`,
  `    };\n    } catch (e) { require('fs').writeFileSync('/tmp/api-error.log', e.stack || e.message || String(e)); throw e; }\n  }`
);

fs.writeFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', code);
