const { Client } = require('pg');
const client = new Client({ connectionString: 'postgresql://bankscaner:bankscaner@127.0.0.1:5432/bankscaner' });
async function run() {
  await client.connect();
  const res = await client.query('SELECT id, nominal_rate, effective_rate, term_from_days FROM interest_rate_band WHERE effective_rate IS NOT NULL ORDER BY id DESC LIMIT 5');
  console.log(res.rows);
  await client.end();
}
run();
