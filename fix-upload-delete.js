const fs = require('fs');

// 1. Fix Workspace
let code = fs.readFileSync('apps/crm/app/components/files-workspace.tsx', 'utf8');

code = code.replace(
  `await apiRequest(\n        "/crm/bank-logos",\n        {\n          body: JSON.stringify({\n            dataBase64: base64,\n            mimeType: file.type,\n            fileName: file.name\n          }),\n          method: "POST"\n        },\n        csrfToken\n      );`,
  `await apiRequest(\n        tab === "logos" ? "/crm/bank-logos" : "/crm/common-files",\n        {\n          body: JSON.stringify({\n            dataBase64: base64,\n            mimeType: file.type,\n            fileName: file.name\n          }),\n          method: "POST"\n        },\n        csrfToken\n      );`
);

code = code.replace(
  `await apiRequest(\n        \`/crm/bank-logos/\${publicId}\`,\n        {\n          body: JSON.stringify({ originalName: newName }),\n          method: "PATCH"\n        },\n        csrfToken\n      );`,
  `await apiRequest(\n        tab === "logos" ? \`/crm/bank-logos/\${publicId}\` : \`/crm/common-files/\${publicId}\`,\n        {\n          body: JSON.stringify({ originalName: newName }),\n          method: "PATCH"\n        },\n        csrfToken\n      );`
);

fs.writeFileSync('apps/crm/app/components/files-workspace.tsx', code);

// 2. Fix Service Delete
let service = fs.readFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', 'utf8');

service = service.replace(
  `await this.connection.database.execute(\n      sql\`DELETE FROM "content"."common_file" WHERE "public_id" = \${publicId}\`\n    );`,
  `await this.connection.database\n      .delete(commonFiles)\n      .where(eq(commonFiles.publicId, publicId));`
);

fs.writeFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', service);
