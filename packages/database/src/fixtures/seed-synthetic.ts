import { createHash } from "node:crypto";

import { config } from "dotenv";
import { Pool } from "pg";

config({ path: "../../.env" });

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required to seed synthetic catalog data.");
}

interface IdRow {
  id: string;
}

interface FixtureResultRow {
  bank_public_id: string;
  offer_public_id: string;
  product_public_id: string;
}

interface ConsultationFixtureRow {
  consultation_public_id: string;
  id: string;
}

interface InvestmentFixtureRow {
  id: string;
  investment_public_id: string;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

const pool = new Pool({
  application_name: "bank-scanner-synthetic-seed",
  connectionString: databaseUrl,
  max: 1
});
const client = await pool.connect();

try {
  await client.query("begin");
  await client.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [
    "bank-scanner:synthetic-catalog-seed"
  ]);

  const fixtureUserResult = await client.query<IdRow>(`
    insert into identity.crm_user (
      email,
      display_name,
      password_hash,
      status
    )
    values (
      'fixture.catalog@example.test',
      'Synthetic Catalog Publisher',
      '!fixture-login-disabled!',
      'blocked'
    )
    on conflict (lower(email)) where archived_at is null
    do update set
      display_name = excluded.display_name,
      password_hash = excluded.password_hash,
      status = excluded.status,
      updated_at = now(),
      revision = identity.crm_user.revision + 1
    returning id
  `);
  const fixtureUserId = fixtureUserResult.rows[0]?.id;

  if (!fixtureUserId) {
    throw new Error("Synthetic publisher was not created.");
  }

  await client.query(
    `
      insert into identity.crm_user_role (user_id, role_id, granted_by)
      select $1, role.id, $1
      from identity.role
      where role.code in ('catalog_editor', 'verifier')
      on conflict do nothing
    `,
    [fixtureUserId]
  );

  const bankResult = await client.query<IdRow>(
    `
      insert into catalog.bank (
        slug,
        name,
        short_name,
        legal_name,
        license_number,
        bic,
        inn,
        website_url,
        description,
        is_deposit_insurance_member,
        status,
        checked_at,
        created_by,
        updated_by
      )
      values (
        'demo-bank',
        'Демо Банк',
        'Демо Банк',
        'Синтетическая запись — не является реальной кредитной организацией',
        'DEMO-0001',
        '000000000',
        '0000000000',
        'https://example.test/demo-bank',
        'Тестовый банк для локальной разработки. Все данные вымышлены.',
        true,
        'active',
        now(),
        $1,
        $1
      )
      on conflict (slug) where archived_at is null
      do update set
        name = excluded.name,
        short_name = excluded.short_name,
        legal_name = excluded.legal_name,
        license_number = excluded.license_number,
        bic = excluded.bic,
        inn = excluded.inn,
        website_url = excluded.website_url,
        description = excluded.description,
        is_deposit_insurance_member = excluded.is_deposit_insurance_member,
        status = excluded.status,
        checked_at = excluded.checked_at,
        updated_by = excluded.updated_by,
        updated_at = now(),
        revision = catalog.bank.revision + 1
      returning id
    `,
    [fixtureUserId]
  );
  const bankId = bankResult.rows[0]?.id;

  if (!bankId) {
    throw new Error("Synthetic bank was not created.");
  }

  const productResult = await client.query<IdRow>(
    `
      insert into catalog.deposit_product (
        bank_id,
        slug,
        external_code,
        name,
        summary,
        description,
        audience,
        status,
        created_by,
        updated_by
      )
      values (
        $1,
        'reference-deposit',
        'DEMO-REFERENCE-DEPOSIT-001',
        'Вклад-эталон',
        'Демонстрационный вклад со всеми ключевыми условиями для проверки окна «Подробнее».',
        'Вымышленное предложение для проверки интерфейса. Не используйте его для принятия финансовых решений.',
        'individual',
        'active',
        $2,
        $2
      )
      on conflict (bank_id, slug) where archived_at is null
      do update set
        external_code = excluded.external_code,
        name = excluded.name,
        summary = excluded.summary,
        description = excluded.description,
        audience = excluded.audience,
        status = excluded.status,
        updated_by = excluded.updated_by,
        updated_at = now(),
        revision = catalog.deposit_product.revision + 1
      returning id
    `,
    [bankId, fixtureUserId]
  );
  const productId = productResult.rows[0]?.id;

  if (!productId) {
    throw new Error("Synthetic deposit product was not created.");
  }

  const offerResult = await client.query<IdRow>(
    `
      insert into catalog.deposit_offer (
        deposit_product_id,
        slug,
        external_code,
        status,
        popularity_score,
        created_by,
        updated_by
      )
      values (
        $1,
        'all-conditions',
        'DEMO-REFERENCE-RUB-001',
        'active',
        1,
        $2,
        $2
      )
      on conflict (deposit_product_id, slug) where archived_at is null
      do update set
        external_code = excluded.external_code,
        status = excluded.status,
        popularity_score = excluded.popularity_score,
        updated_by = excluded.updated_by,
        updated_at = now(),
        revision = catalog.deposit_offer.revision + 1
      returning id
    `,
    [productId, fixtureUserId]
  );
  const offerId = offerResult.rows[0]?.id;

  if (!offerId) {
    throw new Error("Synthetic deposit offer was not created.");
  }

  const versionResult = await client.query<IdRow>(
    `
      insert into catalog.deposit_offer_version (
        deposit_offer_id,
        version_number,
        publication_status,
        currency_code,
        opening_channel,
        resident_only,
        all_regions,
        min_term_days,
        max_term_days,
        min_amount,
        max_amount,
        interest_payment_frequency,
        capitalization_available,
        replenishment_available,
        partial_withdrawal_available,
        auto_renewal_available,
        early_termination_rule,
        early_termination_rate,
        special_conditions,
        extra_conditions,
        source_url,
        source_checked_at,
        valid_from,
        published_at,
        published_by,
        created_by,
        updated_by
      )
      values (
        $1,
        1,
        'approved',
        'RUB',
        'any',
        false,
        true,
        91,
        365,
        15000,
        5000000,
        'monthly',
        false,
        false,
        false,
        true,
        'demand_rate',
        0.0100,
        'Демонстрационные данные. Вклад создан как референс интерфейса и не является банковским предложением.',
        $details$
        {
          "schemaVersion": 1,
          "opening": {
            "channels": ["online", "branch"],
            "note": "Вклад можно открыть онлайн или в отделении. Максимальная ставка доступна только при оформлении онлайн.",
            "branchMinAmount": "300000.00"
          },
          "conditions": [
            {
              "title": "Разместить новые деньги",
              "description": "Для максимальной ставки деньги не должны находиться на счетах и вкладах Демо Банка в течение 30 календарных дней до открытия вклада.",
              "required": true,
              "affectsRate": true
            },
            {
              "title": "Открыть вклад онлайн",
              "description": "Повышенная ставка применяется при оформлении в приложении или интернет-банке. В отделении действует базовая тарифная сетка.",
              "required": true,
              "affectsRate": true
            },
            {
              "title": "Сохранить вклад до даты окончания",
              "description": "При досрочном закрытии повышенная ставка не применяется: проценты пересчитываются по ставке до востребования.",
              "required": true,
              "affectsRate": true
            },
            {
              "title": "Подтвердить данные при открытии",
              "description": "Для оформления понадобятся паспортные данные и номер телефона. Это условие продукта не меняет ставку.",
              "required": true,
              "affectsRate": false
            }
          ],
          "replenishmentNote": "Пополнение после открытия не предусмотрено. Чтобы увеличить сумму, нужно оформить новый вклад по условиям, действующим в день открытия.",
          "partialWithdrawalNote": "Частичное снятие не предусмотрено. Чтобы получить деньги до окончания срока, вклад нужно закрыть досрочно с пересчётом процентов.",
          "interestNote": "Проценты начисляются ежемесячно и переводятся на отдельный счёт. Они не увеличивают сумму вклада.",
          "earlyTerminationNote": "При закрытии до даты окончания проценты пересчитываются по ставке 0,01% годовых. Разница с уже выплаченными процентами может быть удержана из суммы вклада.",
          "autoRenewalNote": "Вклад пролонгируется на срок и по ставке, действующим в дату продления. Выплаченные проценты остаются на отдельном счёте: в новый срок направляется только сумма вклада без процентов.",
          "eligibilityNote": "Физическим лицам - резидентам и нерезидентам РФ старше 18 лет. Доступность в конкретном регионе проверяется при оформлении.",
          "nuances": [
            "Максимальная ставка доступна только для новых денег при онлайн-оформлении.",
            "Минимальная сумма онлайн - 15 000 ₽, в отделении - 300 000 ₽.",
            "Проценты выплачиваются отдельно и не участвуют в пролонгации.",
            "Пополнение и частичное снятие не предусмотрены.",
            "Все параметры вклада вымышлены и предназначены только для проверки интерфейса."
          ]
        }
        $details$::jsonb,
        'https://example.com/?demo-bank-reference',
        now(),
        now(),
        now(),
        $2,
        $2,
        $2
      )
      on conflict (deposit_offer_id, version_number)
      do nothing
      returning id
    `,
    [offerId, fixtureUserId]
  );
  let versionId = versionResult.rows[0]?.id;

  if (!versionId) {
    const existingVersion = await client.query<IdRow>(
      `
        select id
        from catalog.deposit_offer_version
        where deposit_offer_id = $1
          and version_number = 1
      `,
      [offerId]
    );
    versionId = existingVersion.rows[0]?.id;
  }

  if (!versionId) {
    throw new Error("Synthetic offer version was not created or found.");
  }

  await client.query(
    `
      delete from catalog.interest_rate_band
      where offer_version_id = $1
        and exists (
          select 1
          from catalog.deposit_offer_version version
          where version.id = $1
            and version.publication_status not in ('published', 'archived')
        )
    `,
    [versionId]
  );

  await client.query(
    `
      insert into catalog.interest_rate_band (
        offer_version_id,
        currency_code,
        amount_from,
        amount_to,
        term_from_days,
        term_to_days,
        nominal_rate,
        effective_rate,
        rate_kind,
        condition_group,
        display_priority
      )
      select
        $1,
        rate.currency_code,
        rate.amount_from,
        rate.amount_to,
        rate.term_from_days,
        rate.term_to_days,
        rate.nominal_rate,
        rate.effective_rate,
        rate.rate_kind,
        rate.condition_group,
        rate.display_priority
      from (
        values
          ('RUB', 15000, 5000000, 91, 91, 12.5000, 12.5000, 'base', 'Базовая', 10),
          ('RUB', 15000, 5000000, 91, 91, 16.0000, 16.0000, 'conditional', 'Новые деньги', 20),
          ('RUB', 15000, 5000000, 181, 181, 13.2000, 13.2000, 'base', 'Базовая', 30),
          ('RUB', 15000, 5000000, 181, 181, 17.2000, 17.2000, 'conditional', 'Новые деньги', 40),
          ('RUB', 15000, 5000000, 365, 365, 14.1000, 14.1000, 'base', 'Базовая', 50),
          ('RUB', 15000, 5000000, 365, 365, 18.1000, 18.1000, 'conditional', 'Новые деньги', 60)
      ) as rate(
        currency_code,
        amount_from,
        amount_to,
        term_from_days,
        term_to_days,
        nominal_rate,
        effective_rate,
        rate_kind,
        condition_group,
        display_priority
      )
      where exists (
        select 1
        from catalog.deposit_offer_version version
        where version.id = $1
          and version.publication_status not in ('published', 'archived')
      )
    `,
    [versionId]
  );

  await client.query(
    `
      update catalog.deposit_offer_version
      set publication_status = 'published',
          source_url = 'https://example.com/?demo-bank-reference',
          source_checked_at = now(),
          valid_from = coalesce(valid_from, now()),
          published_at = now(),
          published_by = $2,
          updated_by = $2,
          updated_at = now(),
          revision = revision + 1
      where id = $1
        and publication_status not in ('published', 'archived')
    `,
    [versionId, fixtureUserId]
  );

  await client.query(
    `
      update catalog.deposit_offer
      set current_published_version_id = $2,
          status = 'active',
          updated_by = $3,
          updated_at = now(),
          revision = revision + 1
      where id = $1
        and current_published_version_id is null
        and exists (
          select 1
          from catalog.deposit_offer_version version
          where version.id = $2
            and version.publication_status = 'published'
        )
    `,
    [offerId, versionId, fixtureUserId]
  );

  await client.query(
    `
      insert into audit.audit_log (
        actor_user_id,
        action,
        entity_type,
        entity_id,
        request_id,
        after
      )
      select
        $1,
        'fixture.catalog.publish',
        'deposit_offer',
        $2,
        'fixture-synthetic-reference-deposit-v1',
        jsonb_build_object('versionId', $3::text, 'synthetic', true)
      where not exists (
        select 1
        from audit.audit_log
        where request_id = 'fixture-synthetic-reference-deposit-v1'
      )
    `,
    [fixtureUserId, offerId, versionId]
  );

  const investmentResult = await client.query<InvestmentFixtureRow>(
    `
      insert into catalog.investment_product (
        bank_id,
        slug,
        external_code,
        status,
        created_by,
        updated_by
      )
      values (
        $1,
        'demo-bond-strategy',
        'DEMO-INVEST-001',
        'active',
        $2,
        $2
      )
      on conflict (bank_id, slug) where archived_at is null
      do update set
        external_code = excluded.external_code,
        updated_by = excluded.updated_by,
        updated_at = now(),
        revision = catalog.investment_product.revision + 1
      returning id, public_id as investment_public_id
    `,
    [bankId, fixtureUserId]
  );
  const investment = investmentResult.rows[0];
  if (!investment) throw new Error("Synthetic investment product was not created.");

  const investmentVersionResult = await client.query<IdRow>(
    `
      insert into catalog.investment_product_version (
        investment_product_id,
        version_number,
        publication_status,
        name,
        summary,
        description,
        product_type,
        risk_level,
        liquidity,
        capital_protection,
        currency_code,
        min_amount,
        horizon_from_months,
        horizon_to_months,
        expected_yield_from,
        expected_yield_to,
        management_fee,
        qualified_investor_required,
        special_conditions,
        source_url,
        source_checked_at,
        valid_from,
        published_at,
        published_by,
        created_by,
        updated_by
      )
      values (
        $1,
        1,
        'published',
        'Демо-облигационная стратегия',
        'Синтетический продукт для проверки подбора инвестиций',
        'Не является индивидуальной инвестиционной рекомендацией. Все параметры вымышлены.',
        'brokerage_strategy',
        'low',
        'high',
        'none',
        'RUB',
        10000,
        12,
        36,
        12.0000,
        15.0000,
        0.8000,
        false,
        'Стоимость активов и фактическая доходность могут снижаться.',
        'https://example.test/demo-bank/demo-investment',
        now(),
        now(),
        now(),
        $2,
        $2,
        $2
      )
      on conflict (investment_product_id, version_number) do nothing
      returning id
    `,
    [investment.id, fixtureUserId]
  );
  const investmentVersionId =
    investmentVersionResult.rows[0]?.id ??
    (
      await client.query<IdRow>(
        `
          select id
          from catalog.investment_product_version
          where investment_product_id = $1 and version_number = 1
        `,
        [investment.id]
      )
    ).rows[0]?.id;
  if (!investmentVersionId) throw new Error("Synthetic investment version was not created.");

  await client.query(
    `
      update catalog.investment_product
      set current_published_version_id = $2,
          status = 'active',
          updated_by = $3,
          updated_at = now(),
          revision = revision + 1
      where id = $1 and current_published_version_id is null
    `,
    [investment.id, investmentVersionId, fixtureUserId]
  );

  await client.query(
    `
      insert into audit.audit_log (
        actor_user_id,
        action,
        entity_type,
        entity_id,
        entity_public_id,
        request_id,
        after
      )
      select
        $1,
        'fixture.investment.published',
        'catalog.investment_product',
        $2,
        $3,
        'fixture-synthetic-investment-v1',
        jsonb_build_object('synthetic', true, 'status', 'active')
      where not exists (
        select 1 from audit.audit_log where request_id = 'fixture-synthetic-investment-v1'
      )
    `,
    [fixtureUserId, investment.id, investment.investment_public_id]
  );

  const consultationIdempotencyHash = sha256("fixture-synthetic-consultation-v1");
  const consultationResult = await client.query<ConsultationFixtureRow>(
    `
      insert into consultations.consultation_request (
        request_kind,
        deposit_offer_id,
        name,
        phone,
        email,
        preferred_contact_method,
        preferred_contact_time,
        desired_amount,
        desired_term_days,
        currency_code,
        region_code,
        comment,
        status,
        phone_search_hash,
        idempotency_key_hash,
        submission_hash,
        retention_until
      )
      values (
        'financial_selection',
        $1,
        'Демонстрационный клиент',
        '+70000000000',
        'demo-consultation@example.invalid',
        'phone',
        'Будни, 10:00–18:00',
        750000,
        365,
        'RUB',
        '77',
        'Синтетическая заявка для проверки очереди CRM. Не содержит данных реального человека.',
        'new',
        $2,
        $3,
        $4,
        now() + interval '30 days'
      )
      on conflict (idempotency_key_hash)
      do nothing
      returning id, public_id as consultation_public_id
    `,
    [
      offerId,
      sha256("+70000000000:synthetic-local-fixture"),
      consultationIdempotencyHash,
      sha256("fixture-synthetic-consultation-submission-v1")
    ]
  );
  let consultation = consultationResult.rows[0];
  if (!consultation) {
    const existingConsultation = await client.query<ConsultationFixtureRow>(
      `
        select id, public_id as consultation_public_id
        from consultations.consultation_request
        where idempotency_key_hash = $1
      `,
      [consultationIdempotencyHash]
    );
    consultation = existingConsultation.rows[0];
  }
  if (!consultation) {
    throw new Error("Synthetic consultation request was not created or found.");
  }

  await client.query(
    `
      insert into consultations.consultation_request_topic (consultation_request_id, topic_code)
      values
        ($1, 'deposit_selection'),
        ($1, 'investment_products')
      on conflict do nothing
    `,
    [consultation.id]
  );

  await client.query(
    `
      insert into consultations.consent_record (
        consultation_request_id,
        consent_type,
        document_version,
        document_url,
        document_hash,
        ip_address,
        user_agent
      )
      values
        ($1, 'personal_data_processing', 'synthetic-v1', 'https://example.test/legal/privacy', $2, '127.0.0.1', 'synthetic-local-fixture'),
        ($1, 'consultation_contact', 'synthetic-v1', 'https://example.test/legal/consultation', $3, '127.0.0.1', 'synthetic-local-fixture')
      on conflict (consultation_request_id, consent_type) do nothing
    `,
    [
      consultation.id,
      sha256("synthetic-personal-data-document-v1"),
      sha256("synthetic-consultation-document-v1")
    ]
  );

  await client.query(
    `
      insert into audit.audit_log (
        action,
        entity_type,
        entity_id,
        entity_public_id,
        request_id,
        after
      )
      select
        'fixture.consultation.created',
        'consultation.request',
        $1,
        $2,
        'fixture-synthetic-consultation-v1',
        jsonb_build_object('synthetic', true, 'status', 'new')
      where not exists (
        select 1
        from audit.audit_log
        where request_id = 'fixture-synthetic-consultation-v1'
      )
    `,
    [consultation.id, consultation.consultation_public_id]
  );

  const fixtureResult = await client.query<FixtureResultRow>(
    `
      select
        bank.public_id as bank_public_id,
        product.public_id as product_public_id,
        offer.public_id as offer_public_id
      from catalog.deposit_offer offer
      join catalog.deposit_product product on product.id = offer.deposit_product_id
      join catalog.bank bank on bank.id = product.bank_id
      where offer.id = $1
    `,
    [offerId]
  );
  const result = fixtureResult.rows[0];

  if (!result) {
    throw new Error("Synthetic fixture result was not found.");
  }

  await client.query("commit");

  console.log(
    JSON.stringify({
      bankPublicId: result.bank_public_id,
      offerPublicId: result.offer_public_id,
      productPublicId: result.product_public_id,
      consultationPublicId: consultation.consultation_public_id,
      investmentPublicId: investment.investment_public_id,
      status: "seeded"
    })
  );
} catch (error) {
  await client.query("rollback");
  throw error;
} finally {
  client.release();
  await pool.end();
}
