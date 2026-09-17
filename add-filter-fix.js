const fs = require('fs');
let code = fs.readFileSync('apps/api/src/main.ts', 'utf8');

code = code.replace(
  `import { Catch, ArgumentsHost } from '@nestjs/common';`,
  `import { Catch } from '@nestjs/common';\nimport type { ArgumentsHost } from '@nestjs/common';`
);

code = code.replace(
  `catch(exception: unknown, host: ArgumentsHost) {`,
  `override catch(exception: unknown, host: ArgumentsHost) {`
);

fs.writeFileSync('apps/api/src/main.ts', code);
