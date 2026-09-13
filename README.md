# Процент Плюс CRM

Развёртывание на Selectel: [production-инструкция](docs/production-selectel.md).
Команды локальной разработки ниже не предназначены для публичного сервера.

Платформа каталога банковских вкладов и CRM для управления банками, продуктами, условиями, источниками данных и заявками на финансовую консультацию.

Продуктовый план этапа 1 утверждён в редакции `v0.15`. Технический каркас этапа 2 создан: monorepo, публичное приложение, CRM, API, worker и локальная PostgreSQL.

## Документы проекта

- [Границы MVP](docs/01-mvp-scope.md)
- [Предметная модель и ER-схема](docs/02-domain-model.md)
- [Роли CRM и публикация](docs/03-crm-rbac-workflow.md)
- [Источники данных и импорт](docs/04-data-sources-import.md)
- [Черновые API-контракты](docs/05-api-contracts.md)
- [Открытые решения](docs/06-open-questions.md)
- [Персональные данные и границы консультации](docs/07-legal-data-checklist.md)
- [Модуль индивидуальных инвестиционных рекомендаций](docs/08-investment-advisory-module.md)
- [Технический стек и план этапа 2](docs/09-technical-stack-and-step2.md)
- [Первая предметная миграция](docs/10-initial-database-schema.md)
- [Авторизация CRM и ручное управление каталогом](docs/11-crm-auth-and-catalog-admin.md)
- [Предложения, ставки и публикация](docs/12-offer-version-publication-workflow.md)
- [Приём и обработка заявок на консультацию](docs/13-consultation-intake-and-crm.md)
- [Сотрудники CRM, роли и первый визуальный каркас](docs/14-crm-users-and-visual-skeleton.md)
- [Очередь заявок и назначение консультантов](docs/15-consultation-queue-and-assignment-ui.md)
- [Рабочий цикл консультации и история действий](docs/16-consultation-workflow-and-history.md)
- [Каталог вкладов и редактор продуктов CRM](docs/17-public-deposit-catalog-and-crm-editor.md)
- [Каталог инвестиционных продуктов](docs/18-investment-product-catalog.md)
- [Подбор, сортировка и сравнение продуктов](docs/19-catalog-selection-and-comparison.md)
- [Расширенная модель вклада и перенос BankScaner](docs/20-rich-deposit-content-and-bankscaner-import.md)
- [ADR-0001: модульный монолит](docs/decisions/0001-modular-monolith.md)
- [ADR-0002: режимы финансовой консультации](docs/decisions/0002-consultation-modes.md)
- [ADR-0003: запуск без юридического лица или ИП](docs/decisions/0003-launch-without-legal-entity.md)
- [ADR-0004: технический стек](docs/decisions/0004-technical-stack.md)

## Статус этапа 1

Продуктовый объём MVP, предметная модель, роли, процессы и границы регулируемого контура согласованы. Предпродакшен-вопросы, которые не блокируют создание технического каркаса, перечислены в `docs/06-open-questions.md`.

## Быстрый локальный запуск

Требуются Node.js 24, Corepack и Docker Desktop. Нативная установка PostgreSQL не требуется.

```bash
cp .env.example .env
docker compose up -d postgres
corepack pnpm install
corepack pnpm db:migrate
corepack pnpm db:seed:synthetic
corepack pnpm db:seed:bankscaner-reference
corepack pnpm admin:bootstrap:local
corepack pnpm dev
```

После запуска:

- публичный каркас: `http://127.0.0.1:3000`;
- CRM-каркас: `http://127.0.0.1:3001`;
- API readiness: `http://127.0.0.1:4000/api/v1/health/ready`.

Полная локальная проверка:

```bash
corepack pnpm check
corepack pnpm db:migrate:check
corepack pnpm verify:crm-api
corepack pnpm verify:investment-versioning-api
corepack pnpm verify:catalog-selection-api
corepack pnpm verify:consultations-api
corepack pnpm verify:crm-users-api
corepack pnpm verify:consultation-assignment-api
docker compose ps
```

Подробности находятся в `docs/09-technical-stack-and-step2.md`.

## Текущий технический статус

- PostgreSQL `18.4` запущен и проходит healthcheck;
- роли владельца, миграций и приложения разделены;
- созданы четыре предметные схемы;
- применены десять миграций: 18 таблиц в `identity`, `catalog`, `consultations` и `audit`;
- добавлены 8 системных ролей и 20 атомарных разрешений;
- реализованы серверные CRM-сессии, `scrypt`-пароли, CSRF и RBAC;
- добавлена безопасная bootstrap-команда первого администратора;
- реализовано ручное создание, изменение и архивирование банков и депозитных продуктов;
- реализованы предложения, версии условий и диапазоны ставок;
- добавлен процесс `draft → in_review → approved/rejected → published → archived`;
- публикация и переключение текущей версии выполняются в короткой блокирующей транзакции;
- пересекающиеся диапазоны одинакового типа и условия не допускаются;
- каждое изменение каталога атомарно записывается в append-only аудит;
- опубликованные условия и журнал аудита защищены от изменения на уровне PostgreSQL;
- публичный REST API возвращает банки, продукты, предложения и подходящую ставку;
- реализован закрытый по умолчанию приём заявок на консультацию;
- CRM обрабатывает назначение, статусы, комментарии, раскрытие контакта и анонимизацию;
- добавлены адаптивная очередь заявок, карточка потребности и выбор активного консультанта;
- добавлены статусы обработки, следующий контакт, внутренние комментарии и история заявки;
- CRM управляет сотрудниками, ролями, блокировкой сессий и архивированием учётных записей;
- публичный каталог получил подбор, фильтры и адаптивные карточки на основе макета BankScaner;
- CRM получила рабочий редактор создания, изменения, проверки и публикации вкладов;
- вклад хранит структурированные условия ставки, пояснения операций, отдельный минимум в офисе и список нюансов;
- из прошлого BankScaner перенесены 6 вкладов и их тарифные сетки с исходными датами проверки;
- добавлены публичный каталог и версионный CRM-редактор инвестиционных продуктов с риском, горизонтом и ликвидностью;
- инвестиционные продукты проходят `draft → in_review → approved/rejected → published → archived`, опубликованные версии неизменяемы;
- каталоги используют серверную сортировку и cursor pagination без `OFFSET`;
- сравнение до трёх вариантов и избранное сохраняются локально без регистрации;
- экран сотрудников и очередь заявок сохраняют первый адаптивный визуальный каркас;
- синтетическая фикстура создаёт демонстрационные банк, вклад, инвестиционный продукт и заявку без реальных финансовых данных;
- все четыре приложения собираются и запускаются;
- API и worker проверяют соединение с PostgreSQL;
- lint, typecheck, unit-тесты, migration-from-zero и production-сборка проходят.

Публичные маршруты каталога:

- `GET /api/v1/banks`;
- `GET /api/v1/banks/{bankSlug}`;
- `GET /api/v1/banks/{bankSlug}/deposits`;
- `GET /api/v1/deposits`;
- `GET /api/v1/deposits/{bankSlug}/{depositSlug}`;
- `GET /api/v1/deposit-offers/{publicId}`;
- `GET /api/v1/investments`;
- `GET /api/v1/investments/{publicId}`.

Защищённые маршруты CRM:

- `POST /api/v1/crm/auth/login`, `refresh`, `logout`;
- `GET /api/v1/crm/auth/me`;
- CRUD без физического удаления для `/api/v1/crm/banks`;
- CRUD без физического удаления для `/api/v1/crm/deposit-products`;
- версии и публикационный процесс для `/api/v1/crm/investment-products`;
- управление предложениями через `/api/v1/crm/deposit-offers`;
- версии, ставки, проверка, одобрение, отклонение, публикация и архивирование;
- очередь и обработка заявок через `/api/v1/crm/consultation-requests`, включая `/assignees`.
- управление сотрудниками и ролями через `/api/v1/crm/users` и `/api/v1/crm/roles`.

Локальные учётные данные администратора находятся в игнорируемом Git файле
`.local/admin-credentials.json`. Визуальная форма заявки намеренно не подключена: до определения
оператора персональных данных публичный приём остаётся технически выключенным. Текущий дизайн —
структурный прототип, который можно развивать после согласования фирменного стиля.
