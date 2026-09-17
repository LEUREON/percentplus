const fs = require('fs');
let code = fs.readFileSync('apps/api/src/main.ts', 'utf8');

const filter = `
import { Catch } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';

@Catch()
class AllExceptionsFilter extends BaseExceptionFilter {
  override catch(exception: unknown, host: ArgumentsHost) {
    require('fs').appendFileSync('/tmp/api-global-error.log', String((exception as any)?.stack || exception) + '\\n');
    super.catch(exception, host);
  }
}
`;

code = code.replace(`import { AppModule } from "./app.module.js";`, filter + `\nimport { AppModule } from "./app.module.js";`);

code = code.replace(
  `app.setGlobalPrefix("api/v1");`,
  `app.setGlobalPrefix("api/v1");\n  const { HttpAdapterHost } = require('@nestjs/core');\n  const { httpAdapter } = app.get(HttpAdapterHost);\n  app.useGlobalFilters(new AllExceptionsFilter(httpAdapter));`
);

fs.writeFileSync('apps/api/src/main.ts', code);
