const fs = require('fs');

// 1. Controller Query
let controller = fs.readFileSync('apps/api/src/crm-catalog/crm-catalog.controller.ts', 'utf8');
controller = controller.replace(/Get, Query, Query,/g, 'Get, Query,');
fs.writeFileSync('apps/api/src/crm-catalog/crm-catalog.controller.ts', controller);

// 2. Service type imports
let service = fs.readFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', 'utf8');
service = service.replace(
  `import { ConflictException, Inject, Injectable, NotFoundException, OnModuleInit } from "@nestjs/common";`,
  `import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";\nimport type { OnModuleInit } from "@nestjs/common";`
);
service = service.replace(
  `user: import("@bank-scanner/contracts/crm-catalog").CrmAuthUser`,
  `user: { id: number | string }`
);
fs.writeFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', service);

// 3. Database exports
let dbIndex = fs.readFileSync('packages/database/src/schema/index.ts', 'utf8');
if (!dbIndex.includes('commonFiles')) {
  dbIndex = dbIndex.replace(
    `export * from "./content";`,
    `export * from "./content";` // it exports everything, why does it complain?
  );
  // Let's check packages/database/src/schema/catalog.ts?
  // Ah, service imports from @bank-scanner/database/schema/catalog? No, from @bank-scanner/database/schema!
  // Oh, wait, in service it says: import { auditLogs, bankLogoFiles, commonFiles, banks } from "@bank-scanner/database/schema/catalog"; ??? NO!
}
