# Bank Scanner CRM: перенос на другой ПК

Этот архив содержит исходный код, lock-файл зависимостей, миграции, документацию и
опциональный дамп `bank_scanner.dump`. Локальные зависимости, сборки, кеши, `.env`,
`.local` и Docker volume в архив не включаются.

## Требования

- Node.js `24.14.0` или новее в пределах Node 24
- Corepack
- Docker Desktop

## Запуск с нуля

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

- публичный сайт: `http://127.0.0.1:3000`
- CRM: `http://127.0.0.1:3001`
- API readiness: `http://127.0.0.1:4000/api/v1/health/ready`

Локальный логин администратора появится в `.local/admin-credentials.json` после
`corepack pnpm admin:bootstrap:local`.

## Восстановление из дампа

Если нужно восстановить данные из `bank_scanner.dump`, сначала запустите PostgreSQL:

```bash
cp .env.example .env
docker compose up -d postgres
```

Затем скопируйте дамп в контейнер и восстановите его:

```bash
docker compose cp bank_scanner.dump postgres:/tmp/bank_scanner.dump
docker compose exec postgres sh -lc 'pg_restore --clean --if-exists --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB" /tmp/bank_scanner.dump'
```

После восстановления установите зависимости и запустите приложения:

```bash
corepack pnpm install
corepack pnpm dev
```

## Проверка

```bash
corepack pnpm check
corepack pnpm db:migrate:check
docker compose ps
```
