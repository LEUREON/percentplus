const fs = require('fs');
let code = fs.readFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', 'utf8');

code = code.replace(
  `import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";\nimport type { OnModuleInit } from "@nestjs/common";`,
  `import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";`
);

const initBlock = `export class CrmCatalogService implements OnModuleInit {
  async onModuleInit() {
    await this.connection.database.execute(sql\`
      CREATE TABLE IF NOT EXISTS "content"."common_file" (
        "id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
        "public_id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "original_name" text NOT NULL,
        "mime_type" text NOT NULL,
        "byte_size" bigint NOT NULL,
        "content" bytea NOT NULL,
        "created_at" timestamp with time zone NOT NULL DEFAULT now(),
        "created_by" bigint REFERENCES "identity"."crm_user"("id") ON DELETE SET NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS "common_file_public_id_uidx" ON "content"."common_file"("public_id");
    \`);
  }`;

code = code.replace(initBlock, `export class CrmCatalogService {`);

fs.writeFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', code);
