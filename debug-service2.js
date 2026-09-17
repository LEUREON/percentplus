const fs = require('fs');
let code = fs.readFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', 'utf8');

code = code.replace(
  `async uploadCommonFile(`,
  `async uploadCommonFile(\n    upload: { content: Buffer; fileName: string; mimeType: string },\n    user: import("../auth/auth.types.js").CrmAuthContext\n  ): Promise<{ publicId: string; url: string }> {\n    try {`
);

code = code.replace(
  `    upload: { content: Buffer; fileName: string; mimeType: string },\n    user: import("../auth/auth.types.js").CrmAuthContext\n  ): Promise<{ publicId: string; url: string }> {\n    try {\n    try {`,
  `async uploadCommonFile(upload: { content: Buffer; fileName: string; mimeType: string }, user: import("../auth/auth.types.js").CrmAuthContext): Promise<{ publicId: string; url: string }> {\n    try {`
);

code = code.replace(
  `url: \`/media/uploads/\${rows[0].publicId}\`\n    };`,
  `url: \`/media/uploads/\${rows[0].publicId}\`\n    };\n    } catch(e) { console.error("UPLOAD ERROR", e); throw e; }`
);

fs.writeFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', code);
