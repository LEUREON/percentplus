#!/usr/bin/env node
// One-time, data-only export for an EMPTY production catalog. Never exports identities.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

const destination = process.argv[2];
if (!destination) throw new Error('Usage: node scripts/export-production-catalog.mjs OUTPUT_DIRECTORY');
const container = process.env.CATALOG_SOURCE_CONTAINER || 'bank-scanner-postgres-1';
const database = process.env.CATALOG_SOURCE_DATABASE || 'bank_scanner';
const dbUser = process.env.CATALOG_SOURCE_USER || 'bank_scanner_admin';
const bankSlugs = ['alfa-bank', 'gazprombank', 'rshb', 'sberbank', 'sovcombank', 't-bank', 'vtb'];
const tables = ['content.bank_logo_file', 'catalog.bank', 'catalog.deposit_product',
  'catalog.deposit_offer', 'catalog.deposit_offer_version', 'catalog.interest_rate_band', 'content.site_setting'];
const literal = value => `'${value.replaceAll("'", "''")}'`;
const identifier = value => `"${value.replaceAll('"', '""')}"`;
const schemaQuery = `SELECT jsonb_agg(jsonb_build_object('table', table_schema || '.' || table_name,
  'column', column_name, 'type', udt_name, 'nullable', is_nullable, 'identity', is_identity,
  'generation', identity_generation) ORDER BY table_schema, table_name, ordinal_position)
  FROM information_schema.columns WHERE table_schema || '.' || table_name IN (${tables.map(literal).join(',')})`;
const migrationsQuery = `SELECT jsonb_agg(hash ORDER BY id) FROM migrations.__drizzle_migrations`;
const ctes = `WITH banks AS (SELECT * FROM catalog.bank WHERE slug IN (${bankSlugs.map(literal).join(',')})),
  products AS (SELECT p.* FROM catalog.deposit_product p JOIN banks b ON b.id=p.bank_id),
  offers AS (SELECT o.* FROM catalog.deposit_offer o JOIN products p ON p.id=o.deposit_product_id),
  versions AS (SELECT v.* FROM catalog.deposit_offer_version v JOIN offers o ON o.id=v.deposit_offer_id),
  bands AS (SELECT r.* FROM catalog.interest_rate_band r JOIN versions v ON v.id=r.offer_version_id),
  logos AS (SELECT l.* FROM content.bank_logo_file l WHERE l.id IN (SELECT logo_file_id FROM banks)),
  settings AS (SELECT * FROM content.site_setting WHERE key='primary')`;
const sources = ['logos', 'banks', 'products', 'offers', 'versions', 'bands', 'settings'];
// Build in PostgreSQL and keep the raw JSON: do not round decimal rates/bigints in JS.
const normalize = (table, source) => {
  let row = `(SELECT jsonb_object_agg(key, CASE WHEN key IN
    ('created_by','updated_by','submitted_by','reviewed_by','published_by','review_comment')
    THEN 'null'::jsonb ELSE value END) FROM jsonb_each(to_jsonb(t)))`;
  if (table === 'content.site_setting') {
    row = `jsonb_set(${row}, '{seo,siteUrl}', '"https://procentplus.ru"'::jsonb)`;
  }
  return `(SELECT COALESCE(jsonb_agg(${row} ORDER BY id), '[]'::jsonb) FROM ${source} t)`;
};
const sourceSql = `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'UTC'; SET LOCAL bytea_output='hex';
${ctes} SELECT jsonb_build_object('schema', (${schemaQuery}), 'migrations', (${migrationsQuery}),
  'tables', jsonb_build_object(${tables.map((t, i) => `${literal(t)}, ${normalize(t, sources[i])}`).join(',')}));
COMMIT;`;
const result = spawnSync('docker', ['exec', '-i', container, 'psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', dbUser, '-d', database],
  { input: sourceSql, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
if (result.status !== 0) throw new Error(result.stderr || 'Export query failed');
const raw = result.stdout.trim();
const payload = JSON.parse(raw); // Only inspect counts/metadata; SQL below embeds the ORIGINAL text.
const journal = JSON.parse(readFileSync(new URL('../packages/database/migrations/meta/_journal.json', import.meta.url), 'utf8'));
const releaseHashes = journal.entries.map(entry => createHash('sha256').update(
  readFileSync(new URL(`../packages/database/migrations/${entry.tag}.sql`, import.meta.url))).digest('hex'));
// Known historical development hashes for investment/favorite migrations (tables
// excluded here). Require the release's exact hashes on the destination, and compare
// the live column schema of every imported table separately.
const historicalSourceHashes = new Map([
  [7, '7436848a0f0f8c2c3a847232b1ad01687a79631699fdafae8e332a1aba640bf0'],
  [15, '115015c3fbd46db7daf9d9311393b956794c7e1064d1e757c1f58a04a96c2441'],
]);
if (payload.migrations.length !== releaseHashes.length || payload.migrations.some((hash, i) =>
  hash !== releaseHashes[i] && hash !== historicalSourceHashes.get(i))) {
  throw new Error('Unreviewed source migration history; compare schemas before exporting');
}
if (payload.tables['catalog.bank'].length !== bankSlugs.length) throw new Error('Missing expected real bank');
if (payload.tables['content.site_setting'].length !== 1) throw new Error('Expected exactly one primary setting');
for (const rows of Object.values(payload.tables)) {
  for (const row of rows) {
    if (!Number.isSafeInteger(row.id)) throw new Error('ID exceeds safe manifest inspection range');
    if (Object.entries(row).some(([key, value]) => key.endsWith('_by') && value !== null)) {
      throw new Error('Unexpected identity reference in export');
    }
  }
}
const columns = table => payload.schema.filter(c => c.table === table).map(c => c.column);
const dataset = table => `(SELECT data->'tables'->${literal(table)} FROM transfer_payload)`;
const recordset = table => `jsonb_populate_recordset(NULL::${table}, ${dataset(table)})`;
const check = (condition, message) => `DO $check$ BEGIN IF ${condition} THEN RAISE EXCEPTION ${literal(message)}; END IF; END $check$;`;
const sql = [
  '\\set ON_ERROR_STOP on',
  'BEGIN;',
  "SET LOCAL standard_conforming_strings=on; SET LOCAL TIME ZONE 'UTC'; SET LOCAL bytea_output='hex';",
  "SET LOCAL lock_timeout='10s'; SET LOCAL statement_timeout='120s';",
  'SELECT pg_advisory_xact_lock(730519, 1);',
  `LOCK TABLE ${tables.join(', ')} IN ACCESS EXCLUSIVE MODE;`,
  'CREATE TEMP TABLE transfer_payload (data jsonb NOT NULL) ON COMMIT DROP;',
  `INSERT INTO transfer_payload VALUES (${literal(raw)}::jsonb);`,
  check(`(${schemaQuery}) IS DISTINCT FROM (SELECT data->'schema' FROM transfer_payload)`, 'Source/target schema mismatch'),
  check(`(${migrationsQuery}) IS DISTINCT FROM ${literal(JSON.stringify(releaseHashes))}::jsonb`, 'Target/release migration mismatch'),
  ...tables.filter(t => t !== 'content.site_setting').map(t => check(`EXISTS(SELECT FROM ${t})`, `Refusing to overwrite nonempty ${t}`)),
  check(`(SELECT count(*) FROM content.site_setting) <> 1 OR EXISTS
    (SELECT FROM content.site_setting WHERE key <> 'primary' OR revision <> 1 OR updated_by IS NOT NULL)`,
  'Target site settings are not untouched migration defaults; review before import'),
  check(`NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='catalog.interest_rate_band'::regclass
    AND tgname='interest_rate_band_protect_trg' AND tgenabled='O')`, 'Expected enabled rate immutability trigger'),
  // Historical versions retain publication status, but not development employee identities.
  // Suspend ONLY this user trigger transactionally. All FK/check/unique constraints stay active.
  'ALTER TABLE catalog.interest_rate_band DISABLE TRIGGER interest_rate_band_protect_trg;',
];
for (const table of tables.filter(t => t !== 'content.site_setting')) {
  const cols = columns(table);
  const values = cols.map(c => table === 'catalog.deposit_offer' && c === 'current_published_version_id' ? 'NULL::bigint' : identifier(c));
  sql.push(`INSERT INTO ${table} (${cols.map(identifier).join(',')}) OVERRIDING SYSTEM VALUE
    SELECT ${values.join(',')} FROM ${recordset(table)};`);
}
sql.push('ALTER TABLE catalog.interest_rate_band ENABLE TRIGGER interest_rate_band_protect_trg;');
sql.push(`UPDATE catalog.deposit_offer o SET current_published_version_id=s.current_published_version_id
  FROM ${recordset('catalog.deposit_offer')} s WHERE o.id=s.id AND s.current_published_version_id IS NOT NULL;`);
const settingColumns = columns('content.site_setting').filter(c => !['id', 'public_id', 'key'].includes(c));
sql.push(`UPDATE content.site_setting t SET ${settingColumns.map(c => `${identifier(c)}=s.${identifier(c)}`).join(',')}
  FROM ${recordset('content.site_setting')} s WHERE t.key=s.key;`);
// Exact JSON comparison checks every imported field, not just row counts.
for (const table of tables) {
  const row = table === 'content.site_setting' ? "to_jsonb(t)-'id'-'public_id'" : 'to_jsonb(t)';
  sql.push(check(`(SELECT COALESCE(jsonb_agg(${row} ORDER BY id),'[]'::jsonb) FROM ${table} t)
    IS DISTINCT FROM (SELECT COALESCE(jsonb_agg(${row} ORDER BY id),'[]'::jsonb) FROM ${recordset(table)} t)`, `Imported rows differ: ${table}`));
}
sql.push(check(`EXISTS (SELECT FROM catalog.bank b WHERE logo_file_id IS NOT NULL
  AND NOT EXISTS (SELECT FROM content.bank_logo_file l WHERE l.id=b.logo_file_id))`, 'Missing bank logo'));
sql.push(check(`EXISTS (SELECT FROM catalog.deposit_offer_version v WHERE publication_status='published'
  AND NOT EXISTS (SELECT FROM catalog.interest_rate_band r WHERE r.offer_version_id=v.id))`, 'Published version without rates'));
// ALTER SEQUENCE RESTART is transactional, unlike setval().
for (const table of tables.filter(t => t !== 'content.site_setting')) {
  sql.push(`DO $sequence$ DECLARE seq text; next_id bigint; BEGIN
    seq := pg_get_serial_sequence(${literal(table)}, 'id');
    SELECT COALESCE(max(id),0)+1 INTO next_id FROM ${table};
    EXECUTE format('ALTER SEQUENCE %s RESTART WITH %s', seq, next_id);
  END $sequence$;`);
}
sql.push('SET CONSTRAINTS ALL IMMEDIATE;', 'COMMIT;');
for (const table of tables) sql.push(`SELECT ${literal(table)} AS imported_table, count(*) AS rows FROM ${table};`);
const text = `${sql.join('\n')}\n`;
const hash = createHash('sha256').update(text).digest('hex');
const manifest = { createdAt: new Date().toISOString(), bankSlugs,
  historicalSourceMigrationExceptions: payload.migrations.flatMap((hash, i) => hash === releaseHashes[i] ? [] : [journal.entries[i].tag]),
  counts: Object.fromEntries(tables.map(t => [t, payload.tables[t].length])),
  transformations: ['Remove CRM actor references and internal review comments', 'seo.siteUrl=https://procentplus.ru', 'Preserve destination site_setting id/public_id'],
  excluded: ['demo/test banks', 'identity tables', 'applications/consents/comments', 'reviews/complaints', 'audit logs', 'customer avatars'],
  sha256: hash };
const directory = resolve(destination);
mkdirSync(directory, { recursive: true, mode: 0o700 });
writeFileSync(resolve(directory, 'catalog-import.sql'), text, { flag: 'wx', mode: 0o600 });
writeFileSync(resolve(directory, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
writeFileSync(resolve(directory, 'SHA256SUMS'), `${hash}  catalog-import.sql\n`, { flag: 'wx', mode: 0o600 });
console.log(JSON.stringify({ directory, ...manifest }, null, 2));
