# Черновые REST API-контракты

- Статус: `draft`
- Версия API: `v1`, редакция `0.12`

Документ фиксирует границы API. Точные OpenAPI-схемы будут сгенерированы на этапе технического каркаса.

Текущий реализованный срез:

- публичные списки и карточки банков;
- список предложений с фильтрами по валюте, сумме, сроку, банку, каналу и основным операциям;
- карточка вкладного продукта;
- карточка конкретного предложения и все диапазоны его ставок;
- cursor pagination без передачи внутреннего bigint-ID;
- только активные продукты и текущие опубликованные версии.
- cookie-авторизация CRM, обновление и отзыв сессии;
- защищённое ручное управление банками и депозитными продуктами.
- защищённое управление предложениями, версиями и диапазонами ставок;
- отправка версии на проверку, отклонение, одобрение, публикация и архивирование.

Сравнение, справочники и регулируемый контур в этом документе пока остаются целевыми
контрактами.

## 1. Общие правила

- базовый путь: `/api/v1`;
- формат: JSON;
- наружу передаются `publicId` и `slug`, внутренние bigint-идентификаторы скрыты;
- даты передаются в ISO 8601 с часовым поясом;
- деньги передаются строками, например `"150000.00"`;
- ставки передаются строками, например `"18.7500"`;
- списки используют cursor pagination;
- ошибки возвращаются в едином формате Problem Details;
- все запросы получают `requestId`;
- изменяющие CRM-запросы проверяют `revision`;
- публикация и создание заявки поддерживают `Idempotency-Key`.

## 2. Пагинация

Пример ответа:

```json
{
  "items": [],
  "pageInfo": {
    "nextCursor": "opaque-token",
    "hasNextPage": false
  }
}
```

Курсор является непрозрачной строкой. Клиент не должен разбирать его содержимое.

## 3. Публичный каталог

### Банки

```text
GET /banks
GET /banks/{bankSlug}
GET /banks/{bankSlug}/deposits
```

Фильтры списка:

- `query`;
- `region`;
- `hasActiveDeposits`;
- `cursor`;
- `limit`.

### Вклады

```text
GET /deposits
GET /deposits/{bankSlug}/{depositSlug}
GET /deposit-offers/{publicId}
POST /deposit-offers/compare
```

`POST /deposit-offers/compare` принимает от двух до четырёх `publicId`, сумму, срок, валюту и выбранные условия. Ответ сохраняет порядок выбранных предложений и возвращает для каждого:

- подходящую номинальную ставку;
- сумму и срок расчёта;
- капитализацию, пополнение и частичное снятие;
- правило досрочного расторжения;
- специальные условия;
- источник и дату проверки.

Сведения о платном размещении маркируются, но не влияют на расчёт или порядок строк сравнения.

Параметры `GET /deposits`:

| Параметр            | Пример         | Назначение                     |
| ------------------- | -------------- | ------------------------------ |
| `currency`          | `RUB`          | Валюта                         |
| `amount`            | `500000`       | Планируемая сумма              |
| `termDays`          | `365`          | Планируемый срок               |
| `rateFrom`          | `15`           | Минимальная ставка             |
| `bank`              | `bank-slug`    | Один или несколько банков      |
| `region`            | `RU-MOW`       | Регион                         |
| `openingChannel`    | `online`       | Канал открытия                 |
| `capitalization`    | `true`         | Капитализация                  |
| `replenishment`     | `true`         | Пополнение                     |
| `partialWithdrawal` | `false`        | Частичное снятие               |
| `earlyTermination`  | `preferential` | Условие досрочного расторжения |
| `specialCondition`  | `new_money`    | Специальное условие            |
| `sort`              | `rate_desc`    | Сортировка                     |
| `cursor`            | token          | Пагинация                      |
| `limit`             | `20`           | До 100                         |

Элемент выдачи:

```json
{
  "publicId": "uuid",
  "bank": {
    "slug": "example-bank",
    "name": "Пример Банк",
    "logoUrl": "https://cdn.example/logo.svg"
  },
  "product": {
    "slug": "example-deposit",
    "name": "Накопительный вклад"
  },
  "offer": {
    "currency": "RUB",
    "matchedRate": "18.7500",
    "effectiveRate": "19.2000",
    "amountFrom": "100000.00",
    "termFromDays": 181,
    "termToDays": 365,
    "openingChannel": "online",
    "capitalization": true,
    "replenishment": false,
    "partialWithdrawal": false,
    "checkedAt": "2026-07-30T12:00:00Z",
    "sourceUrl": "https://bank.example/deposit"
  },
  "commercialPlacement": {
    "isPaid": true,
    "label": "Партнёрское размещение",
    "type": "sponsored_card"
  }
}
```

`matchedRate` — номинальная ставка, рассчитанная под переданные сумму, срок и условия. Если параметров недостаточно, API возвращает диапазон номинальных ставок и явно указывает способ выбора отображаемой ставки. Эффективная ставка является дополнительным показателем.

### Справочники

```text
GET /catalog/dictionaries
GET /regions
GET /currencies
```

### Заявки на консультацию

```text
POST /consultation-requests
```

Минимальное тело:

```json
{
  "offerPublicId": "uuid",
  "topics": ["deposit_selection", "investment_products"],
  "name": "Иван",
  "phone": "+79990000000",
  "email": "ivan@example.ru",
  "preferredContactMethod": "phone",
  "preferredContactTime": "будни после 18:00",
  "desiredAmount": "500000.00",
  "desiredTermDays": 365,
  "currencyCode": "RUB",
  "regionCode": "RU-MOW",
  "comment": "Нужен вклад с пополнением",
  "consents": {
    "personalDataProcessing": true,
    "consultationContact": true,
    "marketing": false,
    "documentVersion": "2026-01"
  },
  "utm": {
    "source": "search",
    "campaign": "summer"
  }
}
```

API возвращает `202 Accepted` и внешний идентификатор заявки. Время принятия, IP, user agent и хеш версии документа фиксируются сервером. Поля паспорта, дохода и банковских счетов endpoint не принимает.

Контракт реализован, но endpoint возвращает `503` до явного включения и настройки оператора
персональных данных. Обязателен заголовок `Idempotency-Key`.

Публичный endpoint создаёт только заявку. Он не рассчитывает инвестиционный профиль и не выдаёт автоматическую персональную рекомендацию.

## 4. CRM: авторизация и сотрудники

```text
POST /crm/auth/login
POST /crm/auth/logout
POST /crm/auth/refresh
GET  /crm/auth/me

GET    /crm/users
POST   /crm/users
GET    /crm/users/{publicId}
PATCH  /crm/users/{publicId}
POST   /crm/users/{publicId}/roles
DELETE /crm/users/{publicId}/roles/{roleCode}
```

Для браузерной CRM предпочтительна защищённая cookie-сессия. Доступ к endpoint определяется отдельным permission-кодом.

Реализованная схема:

- cookie `HttpOnly`, `SameSite=Strict`, область `/api/v1/crm`;
- открытый токен сессии не хранится в базе;
- изменяющие запросы требуют заголовок `X-CSRF-Token` и точный `Origin` CRM;
- `login` и `refresh` возвращают новый CSRF-токен в JSON;
- `logout` немедленно отзывает серверную сессию;
- `me` возвращает пользователя, роли, разрешения и время истечения сессии.

## 5. CRM: банки и продукты

```text
GET    /crm/banks
POST   /crm/banks
GET    /crm/banks/{publicId}
PATCH  /crm/banks/{publicId}
POST   /crm/banks/{publicId}/archive

GET    /crm/deposit-products
POST   /crm/deposit-products
GET    /crm/deposit-products/{publicId}
PATCH  /crm/deposit-products/{publicId}
POST   /crm/deposit-products/{publicId}/archive
```

Каждый `PATCH` содержит:

```json
{
  "revision": "7",
  "name": "Новое название"
}
```

`revision` передаётся строкой, чтобы не зависеть от ограничения точности JavaScript для `bigint`.
Запрос со старой ревизией получает `409 Conflict`. Архивирование является логическим и также
требует актуальную ревизию.

## 6. CRM: предложения и публикация

```text
GET  /crm/deposit-offers
POST /crm/deposit-offers
GET  /crm/deposit-offers/{publicId}
PATCH /crm/deposit-offers/{publicId}
POST /crm/deposit-offers/{publicId}/archive

POST  /crm/deposit-offers/{publicId}/versions
GET   /crm/deposit-offers/{publicId}/versions
GET   /crm/deposit-offers/{publicId}/versions/{version}
PATCH /crm/deposit-offers/{publicId}/versions/{version}

POST   /crm/deposit-offers/{publicId}/versions/{version}/rate-bands
PATCH  /crm/deposit-offers/{publicId}/versions/{version}/rate-bands/{bandPublicId}
DELETE /crm/deposit-offers/{publicId}/versions/{version}/rate-bands/{bandPublicId}

POST /crm/deposit-offers/{publicId}/versions/{version}/submit
POST /crm/deposit-offers/{publicId}/versions/{version}/approve
POST /crm/deposit-offers/{publicId}/versions/{version}/reject
POST /crm/deposit-offers/{publicId}/versions/{version}/publish
POST /crm/deposit-offers/{publicId}/versions/{version}/archive
```

`reject` требует комментарий. `publish` принимает `Idempotency-Key` и естественно идемпотентен для
уже опубликованной текущей версии. Все изменения требуют актуальную строковую `revision`.

Диапазон ставки получает собственный публичный UUID; внутренний bigint-ID наружу не передаётся.
Создание, изменение и удаление диапазона одновременно увеличивает ревизию родительской версии.
Перед отправкой на проверку API запрещает пересекающиеся диапазоны одной валюты, типа ставки и
группы условия.

## 7. CRM: импорт

Эти endpoint запланированы после MVP. Первый релиз использует ручной ввод.

```text
POST /crm/imports
GET  /crm/imports
GET  /crm/imports/{publicId}
GET  /crm/imports/{publicId}/records
GET  /crm/imports/{publicId}/issues
POST /crm/imports/{publicId}/retry
POST /crm/imports/{publicId}/cancel
POST /crm/imports/{publicId}/records/{recordId}/resolve
```

Создание импорта возвращает `202 Accepted`, поскольку обработка выполняется фоновым worker.

## 8. CRM: коммерческие размещения

```text
GET    /crm/commercial-placements
POST   /crm/commercial-placements
GET    /crm/commercial-placements/{publicId}
PATCH  /crm/commercial-placements/{publicId}
POST   /crm/commercial-placements/{publicId}/activate
POST   /crm/commercial-placements/{publicId}/pause
POST   /crm/commercial-placements/{publicId}/finish
GET    /crm/commercial-placements/{publicId}/metrics
```

Активация требует периода действия, предложения, области показа и непустой маркировки. Приоритет действует только внутри партнёрского блока. Метрики первого релиза: показы, переходы и атрибутированные заявки.

## 9. CRM: консультации и задачи

```text
GET   /crm/consultation-requests
GET   /crm/consultation-requests/assignees
GET   /crm/consultation-requests/{publicId}
PATCH /crm/consultation-requests/{publicId}/status
POST  /crm/consultation-requests/{publicId}/assign
POST  /crm/consultation-requests/{publicId}/comments
POST  /crm/consultation-requests/{publicId}/reveal-contact
POST  /crm/consultation-requests/{publicId}/close
POST  /crm/consultation-requests/{publicId}/anonymize

GET   /crm/consultation-requests/{publicId}/sessions
POST  /crm/consultation-requests/{publicId}/sessions
GET   /crm/consultation-sessions/{publicId}
POST  /crm/consultation-sessions/{publicId}/start
POST  /crm/consultation-sessions/{publicId}/complete
POST  /crm/consultation-sessions/{publicId}/cancel

GET    /crm/tasks
POST   /crm/tasks
PATCH  /crm/tasks/{publicId}
POST   /crm/tasks/{publicId}/complete
```

Переход в статус `scheduled` принимает `nextContactAt` в ISO 8601. Карточка возвращает маскированный
контакт, комментарии, `nextContactAt` и безопасную историю действий без копирования персональных
данных в audit-представление.

Создание сессии принимает `consultationMode`. Значение `individual_investment_recommendation` возвращает `403` или `422`, пока compliance-функция не включена для организации и сотрудника. Публичного endpoint для автоматических персональных инвестиционных рекомендаций в MVP нет.

## 10. CRM: инвестиционное консультирование

Все endpoint этого раздела закрыты организационным release gate и отдельными permission-кодами.

```text
GET    /crm/advisory/clients
POST   /crm/advisory/clients
GET    /crm/advisory/clients/{publicId}
PATCH  /crm/advisory/clients/{publicId}

GET    /crm/advisory/agreements
POST   /crm/advisory/agreements
GET    /crm/advisory/agreements/{publicId}
POST   /crm/advisory/agreements/{publicId}/sign
POST   /crm/advisory/agreements/{publicId}/terminate

GET  /crm/advisory/profile-questionnaires/current
POST /crm/advisory/clients/{clientId}/profiles
GET  /crm/advisory/profiles/{publicId}
PATCH /crm/advisory/profiles/{publicId}
POST /crm/advisory/profiles/{publicId}/submit
POST /crm/advisory/profiles/{publicId}/approve
POST /crm/advisory/profiles/{publicId}/expire

GET    /crm/advisory/instruments
POST   /crm/advisory/instruments
GET    /crm/advisory/instruments/{publicId}
PATCH  /crm/advisory/instruments/{publicId}

GET   /crm/advisory/recommendations
POST  /crm/advisory/recommendations
GET   /crm/advisory/recommendations/{publicId}
PATCH /crm/advisory/recommendations/{publicId}
POST  /crm/advisory/recommendations/{publicId}/submit
POST  /crm/advisory/recommendations/{publicId}/approve
POST  /crm/advisory/recommendations/{publicId}/deliver
POST  /crm/advisory/recommendations/{publicId}/withdraw
```

Перед созданием или изменением рекомендации API атомарно проверяет:

- включён ли release gate организации;
- действует ли допуск сотрудника;
- есть ли действующий договор с клиентом;
- есть ли активный и одобренный инвестиционный профиль;
- соответствует ли инструмент профилю и внутренним ограничениям;
- приложены ли обязательные раскрытия рисков и конфликтов интересов.

Автор рекомендации не может её одобрить. Операция `deliver` сохраняет неизменяемый документ, его хеш, версию профиля и данных инструментов, канал доставки и доказательство выдачи. Исправление выданной рекомендации выполняется отзывом и созданием новой версии.

## 11. CRM: отчёты и выгрузки

```text
GET  /crm/reports/rate-changes
GET  /crm/reports/data-freshness
POST /crm/exports
GET  /crm/exports/{publicId}
GET  /crm/exports/{publicId}/download
```

Первый формат — CSV. Поддерживаемые типы: банки, предложения и заявки на консультацию. Выгрузка заявок требует отдельного разрешения. Система фиксирует инициатора, тип, фильтры, время, число строк и факт скачивания; ссылка на файл имеет короткий срок действия.

## 12. CRM: аудит

```text
GET /crm/audit
GET /crm/audit/{publicId}
GET /crm/entities/{entityType}/{publicId}/history
```

## 13. Ошибки

Основные статусы:

- `400` — некорректные данные;
- `401` — пользователь не вошёл;
- `403` — недостаточно прав;
- `404` — сущность не найдена;
- `409` — конфликт версии или состояния;
- `422` — бизнес-валидация не пройдена;
- `429` — превышен лимит;
- `503` — временно недоступна внешняя зависимость.

Пример:

```json
{
  "type": "https://api.example/problems/revision-conflict",
  "title": "Запись была изменена",
  "status": 409,
  "detail": "Получите свежую версию и повторите изменение.",
  "instance": "/api/v1/crm/deposit-products/uuid",
  "requestId": "req_uuid",
  "errors": []
}
```

## 14. События внутри приложения

Модули взаимодействуют через внутренние события:

- `offer.version.created`;
- `offer.version.submitted`;
- `offer.version.published`;
- `offer.archived`;
- `commercial-placement.activated`;
- `commercial-placement.finished`;
- `import.completed`;
- `import.failed`;
- `consultation-request.created`;
- `consultation-request.assigned`;
- `consultation-request.completed`;
- `consultation-request.consent-revoked`;
- `consultation-session.started`;
- `consultation-session.completed`;
- `consultation-session.compliance-blocked`;
- `investment-profile.approved`;
- `investment-profile.expired`;
- `investment-recommendation.submitted`;
- `investment-recommendation.approved`;
- `investment-recommendation.delivered`;
- `investment-recommendation.withdrawn`;
- `advisory.release-gate.changed`;
- `export.completed`;
- `export.downloaded`.

На первом этапе это события внутри модульного монолита и очередь фоновых заданий, а не внешняя микросервисная шина.
