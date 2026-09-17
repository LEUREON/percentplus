const { drizzle } = require('drizzle-orm/node-postgres');
const { migrate } = require('drizzle-orm/node-postgres/migrator');
const { Pool } = require('pg');

async function run() {
  console.log("Starting manual migration...");
  const connectionString = process.env.MIGRATION_DATABASE_URL;
  if (!connectionString) {
    console.error("MIGRATION_DATABASE_URL is not set!");
    process.exit(1);
  }
  const pool = new Pool({ connectionString });
  const db = drizzle(pool);
  
  try {
    await migrate(db, { migrationsFolder: './migrations' });
    console.log("Migration successful!");
  } catch (err) {
    console.error("MIGRATION ERROR:");
    console.error(err);
    process.exit(1);
  } finally {
    pool.end();
  }
}
run();
