const { Pool } = require('pg');
const pool = new Pool({ connectionString: 'postgresql://bank_scanner_migrator:change_me_migrator_local@localhost:5432/bank_scanner' });

async function run() {
  const res = await pool.query('SELECT public_id, expires_at FROM identity.auth_session ORDER BY created_at DESC LIMIT 1');
  console.log(res.rows[0]);
  pool.end();
}
run();
