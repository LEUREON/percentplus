const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL });
pool.query("SELECT column_name FROM information_schema.columns WHERE table_schema='catalog' AND table_name='deposit_offer_data_issue';")
  .then(res => {
    console.log("Columns:", res.rows.map(r => r.column_name));
    process.exit(0);
  });
