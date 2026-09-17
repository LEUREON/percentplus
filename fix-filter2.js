const fs = require('fs');
let code = fs.readFileSync('apps/api/src/main.ts', 'utf8');

code = code.replace(
  `import { AppModule } from "./app.module.js";`,
  `import * as fs from 'fs';\nimport { AppModule } from "./app.module.js";`
);

code = code.replace(
  `require('fs').appendFileSync('/tmp/api-global-error.log',`,
  `fs.appendFileSync('/tmp/api-global-error.log',`
);

fs.writeFileSync('apps/api/src/main.ts', code);
