const fs = require('fs');
let Pool;
try {
  Pool = require('pg').Pool;
} catch (e) {
  try {
    Pool = require(process.cwd() + '/node_modules/pg').Pool;
  } catch (e2) {
    try {
      Pool = require('/api-runtime/node_modules/pg').Pool;
    } catch (e3) {
       console.error("Could not find pg module.");
       process.exit(1);
    }
  }
}

async function main() {
  const connectionString = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("No DATABASE_URL found in env!");
    process.exit(1);
  }
  
  const pool = new Pool({ connectionString });
  
  try {
    console.log("Adding flags column to consultations.consultation_request...");
    await pool.query(`ALTER TABLE consultations.consultation_request ADD COLUMN IF NOT EXISTS flags text[] DEFAULT '{}' NOT NULL;`);
    console.log("Success! Database is now in sync.");
  } catch (err) {
    console.error("Migration error:", err);
  } finally {
    await pool.end();
  }
}

main();
