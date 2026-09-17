const { Pool } = require('pg');
const pool = new Pool({ connectionString: 'postgresql://bank_scanner_migrator:change_me_migrator_local@localhost:5432/bank_scanner' });

async function run() {
  try {
    await pool.query(`
      DO $$
      DECLARE
        application_role name;
      BEGIN
        SELECT rolname
          INTO application_role
        FROM pg_roles
        WHERE shobj_description(oid, 'pg_authid') = 'bank-scanner:application';

        IF application_role IS NULL THEN
          RAISE EXCEPTION 'Bank Scanner application role is not marked by the bootstrap script';
        END IF;

        EXECUTE format(
          'GRANT SELECT, INSERT, UPDATE, DELETE ON content.common_file TO %I',
          application_role
        );
      END;
      $$;
    `);
    console.log("GRANTS APPLIED!");
  } catch (err) {
    console.error("ERROR:", err);
  } finally {
    pool.end();
  }
}
run();
