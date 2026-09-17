const { Pool } = require('pg');
const pool = new Pool({ connectionString: 'postgresql://bank_scanner_migrator:change_me_migrator_local@localhost:5432/bank_scanner' });

async function run() {
  await pool.query('DROP TABLE IF EXISTS "content"."common_file" CASCADE');
  console.log("Dropped");
  pool.end();
}
run();
