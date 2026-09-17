CREATE TABLE IF NOT EXISTS "content"."site_setting" (
  "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY NOT NULL,
  "public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "key" text DEFAULT 'primary' NOT NULL,
  "seo" jsonb NOT NULL,
  "ai_access" jsonb NOT NULL,
  "advertising" jsonb NOT NULL,
  "analytics" jsonb NOT NULL,
  "revision" bigint DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_by" bigint,
  CONSTRAINT "site_setting_key_chk" CHECK ("key" = 'primary'),
  CONSTRAINT "site_setting_revision_positive_chk" CHECK ("revision" > 0)
);
--> statement-breakpoint
ALTER TABLE "content"."site_setting" ADD CONSTRAINT "site_setting_updated_by_crm_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "identity"."crm_user"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "site_setting_public_id_uidx" ON "content"."site_setting" USING btree ("public_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "site_setting_key_uidx" ON "content"."site_setting" USING btree ("key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "site_setting_updated_by_idx" ON "content"."site_setting" USING btree ("updated_by");
--> statement-breakpoint
INSERT INTO "content"."site_setting" ("key", "seo", "ai_access", "advertising", "analytics")
VALUES (
  'primary',
  '{"siteName":"Bank Scanner","siteUrl":"http://127.0.0.1:3000","titleTemplate":"%s — Bank Scanner","defaultDescription":"Сравнивайте вклады и банки России, проверяйте условия и актуальные курсы валют.","defaultOgImageUrl":"","googleSiteVerification":"","yandexSiteVerification":"","indexSite":true,"pages":{"deposits":{"path":"/deposits","title":"Вклады банков России","description":"Сравнение вкладов банков России по ставке, сроку, сумме и условиям.","keywords":["вклады","вклады банков","процентные ставки"],"noIndex":false},"banks":{"path":"/banks","title":"Банки России и отзывы","description":"Каталог банков России: продукты, рейтинги и отзывы клиентов.","keywords":["банки России","рейтинг банков","отзывы о банках"],"noIndex":false},"rates":{"path":"/rates","title":"Курсы валют и ставки","description":"Официальные курсы валют и ключевые денежные показатели.","keywords":["курсы валют","курс рубля","ключевая ставка"],"noIndex":false},"consultation":{"path":"/consultation","title":"Финансовая консультация","description":"Помощь в подборе финансовых продуктов и разборе условий.","keywords":["финансовая консультация","подбор вклада"],"noIndex":false}}}'::jsonb,
  '{"summary":"Bank Scanner — независимый агрегатор вкладов, банковских условий, рейтингов и курсов валют.","allowOaiSearchBot":true,"allowGptBot":true,"allowChatGptUser":true,"allowOaiAdsBot":true,"allowOtherBots":true,"llmsTxtEnabled":true,"publicApiEnabled":true}'::jsonb,
  '{"enabled":false,"disclosureLabel":"Реклама","placements":{"catalog_top":{"id":"catalog_top","enabled":false,"label":"Реклама","title":"","description":"","targetUrl":"","imageUrl":""},"catalog_inline":{"id":"catalog_inline","enabled":false,"label":"Реклама","title":"","description":"","targetUrl":"","imageUrl":""},"bank_profile":{"id":"bank_profile","enabled":false,"label":"Реклама","title":"","description":"","targetUrl":"","imageUrl":""},"rates":{"id":"rates","enabled":false,"label":"Реклама","title":"","description":"","targetUrl":"","imageUrl":""}}}'::jsonb,
  '{"enabled":false,"yandexMetrikaId":"","googleAnalyticsId":"","customPixelUrl":"","maskIp":true}'::jsonb
)
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "identity"."permission" ("code", "name", "description")
VALUES ('site.settings.manage', 'Управление настройками сайта', 'SEO, доступ роботов, рекламные блоки и счётчики')
ON CONFLICT ("code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "identity"."role_permission" ("role_id", "permission_id")
SELECT role.id, permission.id
FROM "identity"."role" AS role
CROSS JOIN "identity"."permission" AS permission
WHERE role.code = 'administrator'
  AND permission.code = 'site.settings.manage'
ON CONFLICT DO NOTHING;
--> statement-breakpoint
DO $$
DECLARE
  application_role name;
BEGIN
  SELECT rolname INTO application_role
  FROM pg_roles
  WHERE shobj_description(oid, 'pg_authid') = 'bank-scanner:application';

  IF application_role IS NULL THEN
    RAISE EXCEPTION 'Bank Scanner application role is not marked by the bootstrap script';
  END IF;

  EXECUTE format(
    'GRANT SELECT, INSERT, UPDATE ON content.site_setting TO %I',
    application_role
  );
  EXECUTE format(
    'GRANT USAGE, SELECT ON SEQUENCE content.site_setting_id_seq TO %I',
    application_role
  );
END;
$$;
--> statement-breakpoint
COMMENT ON TABLE "content"."site_setting" IS 'Versioned global settings for SEO, AI discovery, advertising placements and analytics tags.';
