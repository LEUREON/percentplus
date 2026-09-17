const fs = require('fs');
let code = fs.readFileSync('apps/crm/app/components/files-workspace.tsx', 'utf8');

const oldRename = `  const handleRename = async (publicId: string, currentName: string) => {
    const newName = prompt("Новое имя файла:", currentName);
    if (!newName || newName === currentName) return;
    try {
      await apiRequest(
        tab === "logos" ? \`/crm/bank-logos/\${publicId}\` : \`/crm/common-files/\${publicId}\`,
        {
          body: JSON.stringify({ originalName: newName }),
          method: "PATCH"
        },
        csrfToken
      );
      await loadFiles();
    } catch (err: any) {
      alert("Ошибка переименования: " + err.message);
    }
  };`;

const newRename = `  const handleRename = async () => {
    if (!renameModal || !renameInput || renameInput === renameModal.name) {
      setRenameModal(null);
      return;
    }
    try {
      await apiRequest(
        tab === "logos" ? \`/crm/bank-logos/\${renameModal.id}\` : \`/crm/common-files/\${renameModal.id}\`,
        {
          body: JSON.stringify({ originalName: renameInput }),
          method: "PATCH"
        },
        csrfToken
      );
      setRenameModal(null);
      await loadFiles();
    } catch (err: any) {
      alert("Ошибка переименования: " + err.message);
    }
  };`;

code = code.replace(oldRename, newRename);
fs.writeFileSync('apps/crm/app/components/files-workspace.tsx', code);
