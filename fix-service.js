const fs = require('fs');
let code = fs.readFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', 'utf8');

code = code.replace(
  `import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";`,
  `import { ConflictException, Inject, Injectable, NotFoundException, OnModuleInit } from "@nestjs/common";`
);

code = code.replace(
  `export class CrmCatalogService {`,
  `export class CrmCatalogService implements OnModuleInit {\n  async onModuleInit() {\n    await this.connection.database.execute(sql\`\n      CREATE TABLE IF NOT EXISTS "content"."common_file" (\n        "id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY,\n        "public_id" uuid NOT NULL DEFAULT gen_random_uuid(),\n        "original_name" text NOT NULL,\n        "mime_type" text NOT NULL,\n        "byte_size" bigint NOT NULL,\n        "content" bytea NOT NULL,\n        "created_at" timestamp with time zone NOT NULL DEFAULT now(),\n        "created_by" bigint REFERENCES "identity"."crm_user"("id") ON DELETE SET NULL\n      );\n      CREATE UNIQUE INDEX IF NOT EXISTS "common_file_public_id_uidx" ON "content"."common_file"("public_id");\n    \`);\n  }`
);

const newMethods = `
  async uploadCommonFile(
    upload: { content: Buffer; fileName: string; mimeType: string },
    user: import("@bank-scanner/contracts/crm-catalog").CrmAuthUser
  ): Promise<{ publicId: string; url: string }> {
    const rows = await this.connection.database
      .insert(commonFiles)
      .values({
        content: upload.content,
        byteSize: upload.content.byteLength,
        mimeType: upload.mimeType,
        originalName: upload.fileName,
        createdBy: BigInt(user.id)
      })
      .returning({ publicId: commonFiles.publicId });
    if (rows[0] === undefined) throw new Error("Insert failed");
    return {
      publicId: rows[0].publicId,
      url: \`/media/uploads/\${rows[0].publicId}\`
    };
  }

  async readCommonFile(publicId: string): Promise<{ content: Buffer; mimeType: string }> {
    const rows = await this.connection.database
      .select({ content: commonFiles.content, mimeType: commonFiles.mimeType })
      .from(commonFiles)
      .where(eq(commonFiles.publicId, publicId))
      .limit(1);
    const row = rows[0];
    if (row === undefined) throw new NotFoundException("File was not found.");
    return row;
  }

  async listCommonFiles(query?: string): Promise<import("@bank-scanner/contracts/crm-catalog").CrmListResponse<import("@bank-scanner/contracts/crm-catalog").CrmCommonFile>> {
    const db = this.connection.database;
    let baseQuery = db.select().from(commonFiles);
    if (query) {
      baseQuery = baseQuery.where(sql\`"original_name" ILIKE \${'%' + query + '%'}\`) as any;
    }
    const rows = await baseQuery.orderBy(desc(commonFiles.createdAt)).limit(500);
    return {
      items: rows.map(r => ({
        publicId: r.publicId,
        originalName: r.originalName,
        mimeType: r.mimeType,
        byteSize: r.byteSize,
        createdAt: r.createdAt.toISOString()
      }))
    };
  }

  async renameCommonFile(publicId: string, newName: string): Promise<void> {
    const rows = await this.connection.database
      .update(commonFiles)
      .set({ originalName: newName })
      .where(eq(commonFiles.publicId, publicId))
      .returning({ id: commonFiles.id });
    if (rows.length === 0) throw new NotFoundException("File was not found.");
  }

  async deleteCommonFile(publicId: string): Promise<void> {
    await this.connection.database.execute(
      sql\`DELETE FROM "content"."common_file" WHERE "public_id" = \${publicId}\`
    );
  }
`;

code = code.replace(`  async listBanks()`, newMethods + `\n  async listBanks()`);
fs.writeFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', code);
