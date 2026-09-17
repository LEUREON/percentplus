const { Pool } = require('pg');

async function main() {
  const connectionString = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("No DATABASE_URL found in env!");
    process.exit(1);
  }
  
  const pool = new Pool({ connectionString });
  
  try {
    console.log("Adding flags column to consultation_request...");
    await pool.query(`ALTER TABLE consultation_request ADD COLUMN IF NOT EXISTS flags text[] DEFAULT '{}' NOT NULL;`);
    console.log("Success! Database is now in sync.");
  } catch (err) {
    console.error("Migration error:", err);
  } finally {
    await pool.end();
  }
}

main();
