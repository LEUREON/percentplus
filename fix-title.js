const fs = require('fs');
let code = fs.readFileSync('apps/crm/app/components/crm-application.tsx', 'utf8');

code = code.replace(
  `: activeSection === "settings"\n                    ? "Настройки"`,
  `: activeSection === "settings"\n                    ? "Настройки"\n                    : activeSection === "files"\n                      ? "Файлы"`
);

fs.writeFileSync('apps/crm/app/components/crm-application.tsx', code);
