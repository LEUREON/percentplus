const fs = require('fs');
let code = fs.readFileSync('apps/api/src/main.ts', 'utf8');

code = code.replace(
  `String((exception as any)?.stack || exception) + '\\n'`,
  `String((exception as any)?.stack || exception) + '\\nCaused by: ' + String((exception as any)?.cause?.stack || (exception as any)?.cause) + '\\n'`
);

fs.writeFileSync('apps/api/src/main.ts', code);
