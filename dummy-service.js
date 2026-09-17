const fs = require('fs');
let code = fs.readFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', 'utf8');

const newMethod = `async listCommonFiles(query?: string): Promise<import("@bank-scanner/contracts/crm-catalog").CrmListResponse<import("@bank-scanner/contracts/crm-catalog").CrmCommonFile>> {
    return { items: [] };
  }`;

code = code.replace(/async listCommonFiles[\s\S]*?catch \(err: any\) {[\s\S]*?throw err;\n    }\n  }/m, newMethod);
fs.writeFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', code);
