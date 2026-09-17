const fs = require('fs');
let code = fs.readFileSync('apps/crm/app/components/files-workspace.tsx', 'utf8');

code = code.replace(
  `export function FilesWorkspace() {`,
  `export function FilesWorkspace({ csrfToken }: { csrfToken: string }) {`
);

code = code.replace(
  `      const res = await apiRequest<{ csrfToken: string }>("/auth/csrf-token");\n      const buffer = await file.arrayBuffer();`,
  `      const buffer = await file.arrayBuffer();`
);
code = code.replace(
  `res.csrfToken`,
  `csrfToken`
);

code = code.replace(
  `      const res = await apiRequest<{ csrfToken: string }>("/auth/csrf-token");\n      await apiRequest(`,
  `      await apiRequest(`
);
code = code.replace(
  `res.csrfToken`,
  `csrfToken`
);

code = code.replace(
  `      const res = await apiRequest<{ csrfToken: string }>("/auth/csrf-token");\n      await apiRequest(`,
  `      await apiRequest(`
);
code = code.replace(
  `res.csrfToken`,
  `csrfToken`
);

fs.writeFileSync('apps/crm/app/components/files-workspace.tsx', code);

// Now update crm-application.tsx
let appCode = fs.readFileSync('apps/crm/app/components/crm-application.tsx', 'utf8');
appCode = appCode.replace(
  `          <FilesWorkspace />`,
  `          <FilesWorkspace csrfToken={csrfToken!} />`
);
fs.writeFileSync('apps/crm/app/components/crm-application.tsx', appCode);

