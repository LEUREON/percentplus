const fs = require('fs');
let code = fs.readFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', 'utf8');

code = code.replace(
  `if (rows.length === 0) throw new NotFoundException("Bank logo was not found.");\n      const logoId = rows[0].id;`,
  `const row = rows[0];\n      if (row === undefined) throw new NotFoundException("Bank logo was not found.");\n      const logoId = row.id;`
);

fs.writeFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', code);
