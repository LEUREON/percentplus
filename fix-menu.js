const fs = require('fs');
let code = fs.readFileSync('apps/crm/app/components/crm-application.tsx', 'utf8');

const filesMenu = `
          <button
            aria-current={activeSection === "files" ? "page" : undefined}
            className={\`sidebar__item\${activeSection === "files" ? " sidebar__item--active" : ""}\`}
            onClick={() => { setDrawer(null); setActiveSection("files"); setSidebarOpen(false); }}
            type="button"
          >
            <NavIcon name="file" />
            <span>Файлы</span>
          </button>`;

code = code.replace(filesMenu, '');

const managementLabel = `<p className="sidebar__section-label">Управление</p>`;

code = code.replace(
  managementLabel,
  managementLabel + filesMenu
);

fs.writeFileSync('apps/crm/app/components/crm-application.tsx', code);
