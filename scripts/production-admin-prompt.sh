#!/bin/sh
# Invoked inside the tools container; no secrets in Docker config, files or argv.
set -eu
test -t 0 || { echo "An interactive terminal is required." >&2; exit 1; }
printf 'Имя [Таранин Вячеслав Александрович]: '
IFS= read -r BANK_SCANNER_ADMIN_NAME
BANK_SCANNER_ADMIN_NAME=${BANK_SCANNER_ADMIN_NAME:-Таранин Вячеслав Александрович}
printf 'Email для входа (укажи свой действующий адрес): '
IFS= read -r BANK_SCANNER_ADMIN_EMAIL
terminal_state=$(stty -g)
trap 'stty "$terminal_state"; unset BANK_SCANNER_ADMIN_PASSWORD confirmation' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP
stty -echo
printf 'Новый пароль CRM (16–128 символов, ввод скрыт): '
IFS= read -r BANK_SCANNER_ADMIN_PASSWORD
printf '\nПовтори пароль: '
IFS= read -r confirmation
stty "$terminal_state"
printf '\n'
test "$BANK_SCANNER_ADMIN_PASSWORD" = "$confirmation" || { echo "Пароли не совпадают." >&2; exit 1; }
unset confirmation
export BANK_SCANNER_ADMIN_NAME BANK_SCANNER_ADMIN_EMAIL BANK_SCANNER_ADMIN_PASSWORD
node -e '
  const p=process.env.BANK_SCANNER_ADMIN_PASSWORD;
  const email=process.env.BANK_SCANNER_ADMIN_EMAIL.trim();
  if(p.length<16 || p.length>128 || p!==p.trim()) {
    console.error("Пароль должен содержать 16–128 символов, без пробелов по краям."); process.exit(1);
  }
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error("Укажи корректный email."); process.exit(1);
  }
'
pnpm --filter @bank-scanner/database admin:bootstrap
