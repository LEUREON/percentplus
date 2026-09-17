const fs = require('fs');
let code = fs.readFileSync('packages/database/src/schema/content.ts', 'utf8');

const newTable = `
export const commonFiles = contentSchema.table(
  "common_file",
  {
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    publicId: uuid("public_id").defaultRandom().notNull(),
    originalName: text("original_name").notNull(),
    mimeType: text("mime_type").notNull(),
    byteSize: bigint("byte_size", { mode: "number" }).notNull(),
    content: bytea("content").notNull(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true }).defaultNow().notNull(),
    createdBy: bigint("created_by", { mode: "bigint" }).references(() => crmUsers.id, {
      onDelete: "set null"
    })
  },
  (table) => [
    uniqueIndex("common_file_public_id_uidx").on(table.publicId),
    index("common_file_created_by_idx").on(table.createdBy)
  ]
);
`;

code = code + newTable;
fs.writeFileSync('packages/database/src/schema/content.ts', code);
