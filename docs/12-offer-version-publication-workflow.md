# Предложения, ставки и публикация

- Статус: реализовано
- Миграция: `0003_rate-band-public-id`
- Дата: `2026-07-31`

## 1. Реализованный объём

Закрытый API CRM поддерживает ручную работу со всем составом вкладного предложения:

- создание, чтение, изменение и архивирование предложения;
- последовательные версии финансовых условий;
- диапазоны ставок по сумме и сроку;
- отправку версии на проверку;
- отклонение с обязательным комментарием;
- исправление отклонённой версии;
- одобрение и публикацию;
- архивирование версии и предложения.

Физическое удаление предложения или версии через API отсутствует. Диапазон ставки можно удалить
только пока версия находится в `draft` или `rejected`.

## 2. Жизненный цикл

```text
draft → in_review → approved → published → archived
                   ↘
                    rejected → draft
```

Правила переходов:

1. Новая версия всегда создаётся как `draft`.
2. Редактирование финансовых условий и ставок разрешено только в `draft` или `rejected`.
3. Изменение отклонённой версии возвращает её в `draft` и очищает старый результат проверки.
4. Для `submit` обязательны источник, время его проверки и хотя бы один диапазон ставки.
5. `reject` доступен только из `in_review` и требует комментарий.
6. `approve` доступен только из `in_review`.
7. `publish` доступен только из `approved` и требует `Idempotency-Key`.
8. Опубликованные и архивные версии защищены от изменения триггером PostgreSQL.

## 3. Диапазоны ставок

Миграция добавляет `public_id` в `catalog.interest_rate_band`. CRM использует UUID и никогда не
передаёт внутренний bigint-ID диапазона.

Диапазон содержит:

- валюту родительской версии;
- сумму от и до;
- срок от и до;
- номинальную и необязательную эффективную ставку;
- тип `base`, `conditional` или `promotional`;
- необязательную группу условия;
- приоритет отображения;
- собственную `revision`.

Изменение диапазона требует одновременно актуальные `revision` диапазона и `versionRevision`
родительской версии. Поэтому параллельное изменение другой ставки той же версии не перезаписывается
незаметно.

Перед отправкой на проверку API ищет неоднозначные пересечения. Два диапазона считаются
конфликтующими, если у них совпадают валюта, тип ставки и группа условия, одновременно пересекаются
суммы и сроки. Разные явно указанные группы условий могут иметь одинаковые диапазоны.

## 4. Атомарная публикация

Публикация выполняется одной короткой транзакцией:

1. строка предложения блокируется через `FOR UPDATE`;
2. фактическая текущая версия перечитывается после получения блокировки;
3. предыдущая опубликованная версия закрывается и получает статус `archived`;
4. одобренная версия становится `published`;
5. предложение ссылается на новую текущую версию и становится `active`;
6. действия записываются в append-only аудит;
7. транзакция фиксируется.

Это предотвращает появление двух текущих версий при параллельной публикации. Дополнительно
PostgreSQL содержит частичный уникальный индекс и триггер проверки принадлежности версии
предложению.

## 5. Разрешения

| Операция                           | Permission                |
| ---------------------------------- | ------------------------- |
| Чтение                             | `catalog.read`            |
| Метаданные предложения             | `catalog.offer.write`     |
| Создание версии и изменение ставок | `catalog.version.create`  |
| Отправка на проверку               | `catalog.version.submit`  |
| Одобрение и отклонение             | `catalog.version.approve` |
| Публикация                         | `catalog.version.publish` |
| Архивирование версии               | `catalog.version.archive` |

## 6. Маршруты

```text
GET    /api/v1/crm/deposit-offers
POST   /api/v1/crm/deposit-offers
GET    /api/v1/crm/deposit-offers/{offerPublicId}
PATCH  /api/v1/crm/deposit-offers/{offerPublicId}
POST   /api/v1/crm/deposit-offers/{offerPublicId}/archive

GET   /api/v1/crm/deposit-offers/{offerPublicId}/versions
POST  /api/v1/crm/deposit-offers/{offerPublicId}/versions
GET   /api/v1/crm/deposit-offers/{offerPublicId}/versions/{version}
PATCH /api/v1/crm/deposit-offers/{offerPublicId}/versions/{version}

POST   /api/v1/crm/deposit-offers/{offerPublicId}/versions/{version}/rate-bands
PATCH  /api/v1/crm/deposit-offers/{offerPublicId}/versions/{version}/rate-bands/{bandPublicId}
DELETE /api/v1/crm/deposit-offers/{offerPublicId}/versions/{version}/rate-bands/{bandPublicId}

POST /api/v1/crm/deposit-offers/{offerPublicId}/versions/{version}/submit
POST /api/v1/crm/deposit-offers/{offerPublicId}/versions/{version}/reject
POST /api/v1/crm/deposit-offers/{offerPublicId}/versions/{version}/approve
POST /api/v1/crm/deposit-offers/{offerPublicId}/versions/{version}/publish
POST /api/v1/crm/deposit-offers/{offerPublicId}/versions/{version}/archive
```

## 7. Проверка

`corepack pnpm verify:crm-api` выполняет полный сценарий:

- создаёт активные банк и продукт;
- создаёт предложение и версию;
- создаёт и изменяет диапазон ставки;
- подтверждает `409` для пересекающихся диапазонов;
- удаляет конфликтующий диапазон;
- отправляет версию на проверку и отклоняет её;
- исправляет, повторно отправляет и одобряет;
- проверяет обязательный `Idempotency-Key`;
- публикует и повторяет публикацию;
- проверяет появление предложения в публичном API;
- архивирует версию, предложение, продукт и банк;
- проверяет отзыв сессии.

Проверочные данные не остаются активными.
