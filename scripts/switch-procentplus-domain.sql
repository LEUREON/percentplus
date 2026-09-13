\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '30s';
SELECT pg_advisory_xact_lock(730519, 2);
DO $$
BEGIN
  PERFORM id FROM content.site_setting WHERE key = 'primary' FOR UPDATE;
  IF (SELECT count(*) FROM content.site_setting WHERE key = 'primary') <> 1 THEN
    RAISE EXCEPTION 'Expected one primary site setting';
  END IF;
  IF (SELECT seo->>'siteUrl' FROM content.site_setting WHERE key='primary') NOT IN
    ('https://percentplus.ru', 'https://procentplus.ru', 'http://127.0.0.1:3000', 'http://localhost:3000') THEN
    RAISE EXCEPTION 'Unexpected current site URL; inspect before changing domain';
  END IF;
END $$;
WITH replacement AS (
  SELECT id,
    jsonb_set(replace(seo::text, 'percentplus.ru', 'procentplus.ru')::jsonb,
      '{siteUrl}', '"https://procentplus.ru"'::jsonb) AS seo,
    replace(ai_access::text, 'percentplus.ru', 'procentplus.ru')::jsonb AS ai_access,
    replace(advertising::text, 'percentplus.ru', 'procentplus.ru')::jsonb AS advertising,
    replace(analytics::text, 'percentplus.ru', 'procentplus.ru')::jsonb AS analytics
  FROM content.site_setting WHERE key='primary'
)
UPDATE content.site_setting t SET seo=r.seo, ai_access=r.ai_access,
  advertising=r.advertising, analytics=r.analytics, revision=t.revision+1, updated_at=now()
FROM replacement r WHERE t.id=r.id AND
  (t.seo,t.ai_access,t.advertising,t.analytics) IS DISTINCT FROM
  (r.seo,r.ai_access,r.advertising,r.analytics);
COMMIT;
SELECT key, seo->>'siteUrl' AS site_url, revision FROM content.site_setting WHERE key='primary';
