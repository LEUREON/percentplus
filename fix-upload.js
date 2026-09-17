const fs = require('fs');
let code = fs.readFileSync('apps/crm/app/components/files-workspace.tsx', 'utf8');

code = code.replace(
  `            content: \`data:\${file.type};base64,\${base64}\`,\n            fileName: file.name`,
  `            dataBase64: base64,\n            mimeType: file.type,\n            fileName: file.name`
);

fs.writeFileSync('apps/crm/app/components/files-workspace.tsx', code);
