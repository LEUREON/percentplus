const fs = require('fs');
let code = fs.readFileSync('apps/crm/app/components/crm-application.tsx', 'utf8');

code = code.replace(
  `import { SettingsWorkspace } from "./settings-workspace";`,
  `import { SettingsWorkspace } from "./settings-workspace";\nimport { FilesWorkspace } from "./files-workspace";`
);

code = code.replace(
  `type WorkspaceSection = "banks" | "consultations" | "products" | "settings" | "users" | "audit";`,
  `type WorkspaceSection = "banks" | "consultations" | "products" | "files" | "settings" | "users" | "audit";`
);

code = code.replace(
  `          <SettingsWorkspace csrfToken={csrfToken!} />\n        ) : activeSection === "audit" ? (`,
  `          <SettingsWorkspace csrfToken={csrfToken!} />\n        ) : activeSection === "files" ? (\n          <FilesWorkspace />\n        ) : activeSection === "audit" ? (`
);

fs.writeFileSync('apps/crm/app/components/crm-application.tsx', code);
