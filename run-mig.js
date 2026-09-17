const { Pool } = require('pg');
const fs = require('fs');
const pool = new Pool({ connectionString: 'postgresql://bank_scanner_migrator:change_me_migrator_local@localhost:5432/bank_scanner' });

async function run() {
  try {
    const sql = fs.readFileSync('packages/database/migrations/0038_cynical_speed.sql', 'utf8');
    const statements = sql.split('--> statement-breakpoint');
    for (const stmt of statements) {
      if (stmt.trim()) {
        console.log('Running:', stmt.trim().substring(0, 50) + '...');
        await pool.query(stmt);
      }
    }
    console.log('Done');
  } catch (err) {
    console.error('Error:', err);
  } finally {
    pool.end();
  }
}
run();
