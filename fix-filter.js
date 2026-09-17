const fs = require('fs');
let code = fs.readFileSync('apps/api/src/main.ts', 'utf8');

code = code.replace(
  `import { BaseExceptionFilter } from '@nestjs/core';`,
  `import { BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core';`
);

code = code.replace(
  `const { HttpAdapterHost } = require('@nestjs/core');\n  const { httpAdapter } = app.get(HttpAdapterHost);`,
  `const { httpAdapter } = app.get(HttpAdapterHost);`
);

fs.writeFileSync('apps/api/src/main.ts', code);
