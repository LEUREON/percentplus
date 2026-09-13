# Предметная модель

- Статус: `draft`
- Версия: `0.7`

## 1. Принципы

1. Банк, продукт и конкретное предложение — разные сущности.
2. Продукт хранит устойчивую маркетинговую идентичность вклада.
3. Предложение описывает вариант продукта: валюту, канал открытия и область доступности.
4. Условия предложения версионируются.
5. Ставка хранится точным десятичным числом, а не `float`.
6. Основные фильтруемые свойства имеют отдельные типизированные поля.
7. `JSONB` используется только для редких дополнительных условий и исходных данных.
8. Все внешние ключи индексируются.
9. Во внутренних таблицах используются `bigint identity`; наружу отдаются `public_id` и `slug`.
10. Все даты и время хранятся как `timestamptz` в UTC.

## 2. ER-схема

```mermaid
erDiagram
    BANK ||--o{ BANK_RATING : has
    BANK ||--o{ DEPOSIT_PRODUCT : owns
    DEPOSIT_PRODUCT ||--o{ DEPOSIT_OFFER : has
    DEPOSIT_OFFER ||--o{ DEPOSIT_OFFER_VERSION : versions
    DEPOSIT_OFFER_VERSION ||--|{ INTEREST_RATE_BAND : contains
    DEPOSIT_OFFER_VERSION ||--o{ OFFER_REQUIREMENT : requires
    DEPOSIT_OFFER_VERSION ||--o{ OFFER_REGION : available_in
    REGION ||--o{ OFFER_REGION : scopes
    DEPOSIT_OFFER ||--o{ COMMERCIAL_PLACEMENT : promoted_by
    COMMERCIAL_PLACEMENT ||--o{ COMMERCIAL_PLACEMENT_EVENT : measures
    DATA_SOURCE ||--o{ DEPOSIT_OFFER_VERSION : proves
    DATA_SOURCE ||--o{ IMPORT_RUN : starts
    IMPORT_RUN ||--o{ RAW_IMPORT_RECORD : contains
    IMPORT_RUN ||--o{ IMPORT_ISSUE : reports
    DEPOSIT_OFFER ||--o{ CONSULTATION_REQUEST : context_for
    COMMERCIAL_PLACEMENT ||--o{ CONSULTATION_REQUEST : attributed_to
    CONSULTATION_REQUEST ||--|{ CONSENT_RECORD : proves
    CONSULTATION_REQUEST ||--|{ CONSULTATION_REQUEST_TOPIC : requests
    CONSULTATION_REQUEST ||--o{ CONSULTATION_SESSION : results_in
    CRM_USER ||--o{ CONSULTATION_SESSION : conducts
    CONSULTATION_REQUEST ||--o| ADVISORY_CLIENT : qualifies_as
    ADVISORY_CLIENT ||--o{ ADVISORY_AGREEMENT : signs
    ADVISORY_AGREEMENT ||--o{ INVESTMENT_PROFILE : governs
    INVESTMENT_PROFILE ||--o{ INVESTMENT_RECOMMENDATION : supports
    CRM_USER ||--o{ INVESTMENT_RECOMMENDATION : authors
    INVESTMENT_RECOMMENDATION ||--|{ RECOMMENDATION_ITEM : contains
    FINANCIAL_INSTRUMENT ||--o{ RECOMMENDATION_ITEM : referenced_by
    CRM_USER ||--o{ CRM_TASK : assigned
    CONSULTATION_REQUEST ||--o{ CRM_TASK : generates
    CRM_USER ||--o{ AUDIT_LOG : acts
```

## 3. Общие технические поля

Большинство изменяемых сущностей содержит:

| Поле          | Тип                  | Назначение                                |
| ------------- | -------------------- | ----------------------------------------- |
| `id`          | bigint identity      | Внутренний первичный ключ                 |
| `public_id`   | uuid                 | Безопасный внешний идентификатор          |
| `created_at`  | timestamptz          | Время создания                            |
| `updated_at`  | timestamptz          | Время последнего изменения                |
| `created_by`  | bigint nullable      | Создавший сотрудник или системный процесс |
| `updated_by`  | bigint nullable      | Последний изменивший сотрудник            |
| `revision`    | bigint               | Оптимистическая блокировка изменений      |
| `archived_at` | timestamptz nullable | Мягкое архивирование, где оно разрешено   |

## 4. Банк

### `bank`

| Поле                          | Тип         | Обязательное | Комментарий                           |
| ----------------------------- | ----------- | -----------: | ------------------------------------- |
| `public_id`                   | uuid        |           да | Внешний идентификатор                 |
| `slug`                        | text        |           да | Уникальный адрес                      |
| `name`                        | text        |           да | Публичное название                    |
| `short_name`                  | text        |          нет | Короткое название                     |
| `legal_name`                  | text        |          нет | Юридическое наименование              |
| `license_number`              | text        |          нет | Номер лицензии                        |
| `bic`                         | text        |          нет | БИК                                   |
| `inn`                         | text        |          нет | ИНН                                   |
| `website_url`                 | text        |          нет | Официальный сайт                      |
| `logo_file_id`                | bigint      |          нет | Логотип                               |
| `description`                 | text        |          нет | Описание                              |
| `is_deposit_insurance_member` | boolean     |          нет | Участие в системе страхования вкладов |
| `status`                      | text        |           да | `draft`, `active`, `archived`         |
| `checked_at`                  | timestamptz |          нет | Последняя ручная проверка             |

Ограничения: уникальные `slug`; уникальные непустые `bic`, `inn` и `license_number` после подтверждения требований.

### `bank_rating`

Хранит рейтинг конкретного агентства, а не одно обобщённое поле в банке:

- `bank_id`;
- `agency`;
- `scale`;
- `value`;
- `outlook`;
- `valid_from`;
- `valid_to`;
- `source_id`.

## 5. Вкладный продукт

### `deposit_product`

Устойчивая карточка продукта конкретного банка.

| Поле              | Тип    | Обязательное | Комментарий                   |
| ----------------- | ------ | -----------: | ----------------------------- |
| `bank_id`         | bigint |           да | Владелец продукта             |
| `public_id`       | uuid   |           да | Внешний идентификатор         |
| `slug`            | text   |           да | Уникален в пределах банка     |
| `external_code`   | text   |          нет | Код продукта у источника      |
| `name`            | text   |           да | Название                      |
| `summary`         | text   |          нет | Краткое описание              |
| `description`     | text   |          нет | Полное описание               |
| `audience`        | text   |           да | На старте `individual`        |
| `status`          | text   |           да | `draft`, `active`, `archived` |
| `seo_title`       | text   |          нет | SEO title                     |
| `seo_description` | text   |          нет | SEO description               |

Один продукт может иметь несколько предложений, например для разных валют или каналов открытия.

## 6. Предложение и версии условий

### `deposit_offer`

Стабильная идентичность варианта продукта:

- `deposit_product_id`;
- `public_id`;
- `external_code`;
- `slug`;
- `current_published_version_id`;
- `status`: `draft`, `active`, `archived`;
- `popularity_score`.

Коммерческий приоритет не хранится флагом в предложении. Он задаётся отдельной сущностью с периодом действия и маркировкой.

### `deposit_offer_version`

Версия после публикации неизменяема. Новое изменение создаёт следующую версию.

| Группа        | Поля                                                                                |
| ------------- | ----------------------------------------------------------------------------------- |
| Идентификация | `deposit_offer_id`, `version_number`, `publication_status`                          |
| Доступность   | `currency_code`, `opening_channel`, `resident_only`                                 |
| Срок          | `min_term_days`, `max_term_days`                                                    |
| Сумма         | `min_amount`, `max_amount`                                                          |
| Проценты      | `interest_payment_frequency`, `capitalization_available`                            |
| Операции      | `replenishment_available`, `partial_withdrawal_available`, `auto_renewal_available` |
| Закрытие      | `early_termination_rule`, `early_termination_rate`                                  |
| Условия       | `special_conditions`, `extra_conditions` JSONB                                      |
| Источник      | `source_id`, `source_url`, `source_checked_at`, `source_hash`                       |
| Действие      | `valid_from`, `valid_to`, `published_at`, `published_by`                            |
| Проверка      | `submitted_at`, `submitted_by`, `reviewed_at`, `reviewed_by`, `review_comment`      |

Допустимые значения `publication_status`:

- `draft`;
- `in_review`;
- `approved`;
- `published`;
- `rejected`;
- `archived`.

## 7. Диапазоны ставок

### `interest_rate_band`

Каждая строка описывает ставку для пересечения диапазона суммы, срока и условий.

| Поле               | Тип                    | Обязательное |
| ------------------ | ---------------------- | -----------: |
| `offer_version_id` | bigint                 |           да |
| `currency_code`    | char(3)                |           да |
| `amount_from`      | numeric(18,2)          |           да |
| `amount_to`        | numeric(18,2) nullable |          нет |
| `term_from_days`   | integer                |           да |
| `term_to_days`     | integer                |           да |
| `nominal_rate`     | numeric(7,4)           |           да |
| `effective_rate`   | numeric(7,4) nullable  |          нет |
| `rate_kind`        | text                   |           да |
| `condition_group`  | text nullable          |          нет |
| `display_priority` | integer                |           да |

Ограничения:

- суммы и сроки неотрицательны;
- `amount_to >= amount_from`, если верхняя граница задана;
- `term_to_days >= term_from_days`;
- ставки находятся в конфигурируемом допустимом диапазоне;
- для одной версии не должно быть неоднозначно пересекающихся диапазонов с одинаковой группой условий.

## 8. Требования предложения

### `offer_requirement`

Типовые коды:

- `new_client`;
- `new_money`;
- `salary_client`;
- `pensioner`;
- `online_opening`;
- `bank_subscription`;
- `monthly_spend`;
- `promo_code`;
- `age_range`.

Поля:

- `offer_version_id`;
- `code`;
- `operator`;
- `value` JSONB;
- `description`;
- `is_mandatory`;
- `rate_adjustment`.

Часто используемые фильтры позже могут быть вынесены в отдельную проекцию каталога. Произвольная EAV-модель не используется как основной источник фильтрации.

## 9. Регионы

### `region`

- `code`;
- `name`;
- `federal_district`;
- `is_active`.

### `offer_region`

- `offer_version_id`;
- `region_id` nullable;
- `availability_status`.

Для общероссийского предложения применяется отдельный признак `all_regions`, чтобы не создавать десятки одинаковых строк.

## 10. Коммерческие размещения

### `commercial_placement`

Платное продвижение отделено от банковского предложения и его финансовых условий.

| Поле               | Тип              | Назначение                               |
| ------------------ | ---------------- | ---------------------------------------- |
| `deposit_offer_id` | bigint           | Продвигаемое предложение                 |
| `placement_type`   | text             | В MVP `sponsored_card`                   |
| `placement_scope`  | text             | Раздел или контекст показа               |
| `scope_value`      | jsonb nullable   | Дополнительные параметры области показа  |
| `position`         | integer nullable | Позиция только внутри партнёрского блока |
| `priority`         | integer          | Приоритет внутри платного блока          |
| `disclosure_text`  | text             | Публичная маркировка                     |
| `campaign_code`    | text nullable    | Код договора или кампании                |
| `starts_at`        | timestamptz      | Начало показа                            |
| `ends_at`          | timestamptz      | Окончание показа                         |
| `status`           | text             | `draft`, `active`, `paused`, `finished`  |
| `created_by`       | bigint           | Ответственный сотрудник                  |

Правила:

- платное размещение не меняет номинальную ставку и финансовые условия;
- органическая сортировка рассчитывается отдельно;
- платная карточка не занимает фиксированную позицию в органической выдаче;
- платная карточка всегда содержит `disclosure_text`;
- одновременно действующие размещения проверяются на конфликт позиции;
- завершившееся размещение не удаляется, чтобы сохранить историю показов.

### `commercial_placement_event`

- `commercial_placement_id`;
- `event_type`: `impression`, `click`, `consultation_request`;
- `occurred_at`;
- обезличенный идентификатор сессии;
- `consultation_request_id` nullable;
- UTM-метки и технический `request_id`.

События аналитики не содержат открытые контактные данные посетителя. Для повторных показов и переходов применяется согласованное правило дедупликации.

## 11. Источники и будущий импорт

### `data_source`

- `name`;
- `type`: `manual`, `file`, `api`, `parser`;
- `base_url`;
- `trust_priority`;
- `is_active`;
- `schedule`;
- `last_success_at`.

### `import_run`

- `data_source_id`;
- `status`;
- `started_at`, `finished_at`;
- `initiated_by`;
- `input_file_id`;
- счётчики полученных, созданных, изменённых, пропущенных и ошибочных записей;
- `content_hash`.

### `raw_import_record`

- `import_run_id`;
- `external_key`;
- `payload` JSONB;
- `payload_hash`;
- `processing_status`;
- `matched_entity_type`;
- `matched_entity_id`.

### `import_issue`

- `import_run_id`;
- `raw_record_id`;
- `severity`;
- `field`;
- `code`;
- `message`;
- `resolution_status`;
- `resolved_by`.

Импортные сущности проектируются заранее, но не входят в реализацию первого MVP.

## 12. Заявки на консультацию и CRM

### `consultation_request`

- `public_id`;
- `deposit_offer_id` nullable — вклад, с которого пришёл посетитель;
- `commercial_placement_id` nullable — атрибуция платного размещения;
- `name`;
- `phone`;
- `email` nullable;
- `preferred_contact_method`;
- `preferred_contact_time` nullable;
- `region_id` nullable;
- `desired_amount` nullable;
- `desired_term_days` nullable;
- `currency_code` nullable;
- `comment` nullable;
- `status`: `new`, `assigned`, `contacted`, `scheduled`, `completed`, `declined`, `spam`;
- `assigned_to`;
- `next_contact_at` nullable — запланированный следующий контакт;
- `phone_search_hash` — детерминированный HMAC для поиска дублей;
- UTM-метки;
- `created_at`;
- `closed_at`.

На первичной форме не собираются паспортные данные, инвестиционный профиль, доход, состав портфеля, сведения о счетах и другие данные, не нужные для обратной связи.

### `consultation_request_topic`

- `consultation_request_id`;
- `topic_code`: `deposit_selection`, `investment_products`;
- `created_at`.

Нормализованная таблица позволяет одной заявке содержать несколько тем и индексировать очереди консультантов без поиска по JSONB.

### `consultation_session`

Фиксирует фактически проведённую консультацию:

- `consultation_request_id`;
- `consultant_user_id`;
- `consultation_mode`: `general_information`, `individual_investment_recommendation`;
- `compliance_status`: `allowed`, `blocked`, `requires_review`;
- `status`: `scheduled`, `in_progress`, `completed`, `cancelled`;
- `started_at`, `ended_at`;
- `summary`;
- `disclosure_document_version`;
- `conflict_disclosure`;
- `recording_file_id` nullable;
- `created_at`, `updated_at`.

Правила:

- `general_information` разрешает объяснение характеристик и рисков продуктов без утверждения, что конкретный инструмент соответствует личным целям, риску или ожидаемой доходности клиента;
- `individual_investment_recommendation` заблокирован по умолчанию;
- одного дисклеймера недостаточно для перевода персональной рекомендации в режим общей информации;
- инвестиционный профиль, договор и документ рекомендации относятся к отдельному регулируемому контуру;
- изменение режима и раскрытие конфликтов интересов аудируются.

### `consent_record`

Неизменяемое подтверждение согласия:

- `consultation_request_id`;
- `consent_type`: `personal_data_processing`, `consultation_contact`, `marketing`;
- `document_version`;
- `document_url`;
- `document_hash`;
- `accepted_at`;
- `ip_address`;
- `user_agent`;
- `revoked_at` nullable.

Согласие на маркетинговые сообщения хранится отдельно и не является обязательным условием получения консультации.

Персональные данные:

- не записываются в технические логи и аналитику;
- доступны только отдельным CRM-разрешениям;
- маскируются в списках, если полный контакт не нужен;
- удаляются или обезличиваются после утверждённого срока хранения;
- первично хранятся в базе данных на территории РФ.

### `crm_task`

- `consultation_request_id`;
- `title`;
- `description`;
- `status`;
- `priority`;
- `assigned_to`;
- `due_at`;
- `completed_at`.

## 13. Регулируемый инвестиционный контур

Целевой режим индивидуальных инвестиционных рекомендаций подтверждён. Детальная схема описана в `docs/08-investment-advisory-module.md`.

Основные сущности:

- `advisory_client`;
- `advisor_eligibility`;
- `advisory_agreement`;
- `profile_questionnaire_version`;
- `investment_profile`;
- `investment_profile_answer`;
- `financial_instrument`;
- `investment_recommendation`;
- `recommendation_item`;
- `recommendation_disclosure`;
- `recommendation_delivery`.

Первый набор значений `financial_instrument.type`:

- `bond`;
- `stock`;
- `exchange_traded_fund`.

Тип хранится как ограниченный справочник или проверяемый код, чтобы позднее добавить новые классы без изменения существующих рекомендаций.

Ключевые ограничения:

- создание рекомендации требует действующего договора и активного профиля;
- автор рекомендации не может выполнить compliance-одобрение;
- выданная рекомендация, профиль и юридически значимые документы неизменяемы;
- исправление создаёт новую версию или отзыв;
- рекомендации не удаляются обычным CRM endpoint;
- запуск контура блокируется системным release gate.

## 14. Аудит

### `audit_log`

- `actor_user_id`;
- `action`;
- `entity_type`;
- `entity_id`;
- `request_id`;
- `before` JSONB;
- `after` JSONB;
- `ip_address`;
- `user_agent`;
- `created_at`.

Журнал аудита доступен на чтение ограниченному кругу ролей и не редактируется через прикладной API.

## 15. Первые индексы

Точный набор проверяется по реальным запросам, но на старте обязательны:

- индексы всех внешних ключей;
- уникальный активный `bank.slug`;
- уникальный `(bank_id, deposit_product.slug)`;
- `(deposit_offer_id, version_number desc)`;
- частичный индекс опубликованных актуальных версий;
- `(currency_code, nominal_rate desc)` для опубликованных диапазонов;
- `(currency_code, term_from_days, term_to_days)`;
- `(currency_code, amount_from, amount_to)`;
- `(status, updated_at desc)` для CRM;
- частичный индекс активных коммерческих размещений по периоду и области показа;
- `(commercial_placement_id, event_type, occurred_at)` для отчётов размещения;
- `(assigned_to, status, created_at desc)` для заявок на консультацию;
- частичный `(assigned_to, next_contact_at)` для запланированных контактов активных заявок;
- `(topic_code, consultation_request_id)` для очередей по темам;
- `(consultant_user_id, status, started_at)` для сессий;
- частичный индекс `phone_search_hash` для активных заявок;
- частичный индекс активных договоров по клиенту;
- `(advisory_client_id, status, valid_to)` для инвестиционных профилей;
- `(advisor_user_id, status, created_at desc)` для рекомендаций;
- уникальный непустой `isin` для инструментов;
- `(investment_recommendation_id, delivered_at desc)` для истории выдачи;
- GIN только для тех JSONB-полей, по которым действительно выполняется поиск.
