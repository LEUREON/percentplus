import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { commonFiles } from './packages/database/src/schema/content';
import { desc } from 'drizzle-orm';

const pool = new Pool({ connectionString: 'postgresql://bank_scanner_migrator:change_me_migrator_local@localhost:5432/bank_scanner' });
const db = drizzle(pool);

async function run() {
  try {
    const rows = await db.select().from(commonFiles).orderBy(desc(commonFiles.createdAt)).limit(10);
    console.log("ROWS:", rows);
    const mapped = rows.map(r => ({
      publicId: r.publicId,
      originalName: r.originalName,
      mimeType: r.mimeType,
      byteSize: r.byteSize,
      createdAt: r.createdAt.toISOString()
    }));
    console.log("MAPPED:", mapped);
  } catch (err) {
    console.error("ERROR:", err);
  } finally {
    pool.end();
  }
}
run();
