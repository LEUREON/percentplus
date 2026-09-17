const { Pool } = require('pg');
const pool = new Pool({ connectionString: 'postgresql://bank_scanner_migrator:change_me_migrator_local@localhost:5432/bank_scanner' });

async function run() {
  const res = await pool.query('SELECT table_name FROM information_schema.tables WHERE table_schema = $1', ['content']);
  console.log(res.rows);
  pool.end();
}
run();
