const fs = require('fs');
let code = fs.readFileSync('apps/crm/app/components/files-workspace.tsx', 'utf8');

code = code.replace(
  `const [query, setQuery] = useState("");`,
  `const [query, setQuery] = useState("");
  const [deleteModal, setDeleteModal] = useState<string | null>(null);
  const [renameModal, setRenameModal] = useState<{ id: string; name: string } | null>(null);
  const [renameInput, setRenameInput] = useState("");`
);

code = code.replace(
  `const handleDelete = async (publicId: string) => {
    if (!confirm("Вы уверены, что хотите удалить файл?")) return;
    try {
      await apiRequest(
        tab === "logos" ? \`/crm/bank-logos/\${publicId}\` : \`/crm/common-files/\${publicId}\`,
        { method: "DELETE" },
        csrfToken
      );
      await loadFiles();
    } catch (err: any) {
      alert("Ошибка удаления: " + err.message);
    }
  };`,
  `const handleDelete = async (publicId: string) => {
    try {
      await apiRequest(
        tab === "logos" ? \`/crm/bank-logos/\${publicId}\` : \`/crm/common-files/\${publicId}\`,
        { method: "DELETE" },
        csrfToken
      );
      setDeleteModal(null);
      await loadFiles();
    } catch (err: any) {
      alert("Ошибка удаления: " + err.message);
    }
  };`
);

code = code.replace(
  `const handleRename = async (publicId: string, currentName: string) => {
    const newName = prompt("Введите новое имя файла (с расширением):", currentName);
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
  };`,
  `const handleRename = async () => {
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
  };`
);

code = code.replace(
  /onClick=\{\(\) => handleDelete\(file\.publicId\)\}/g,
  `onClick={() => setDeleteModal(file.publicId)}`
);

code = code.replace(
  /onClick=\{\(\) => handleRename\(file\.publicId, file\.originalName\)\}/g,
  `onClick={() => { setRenameModal({ id: file.publicId, name: file.originalName }); setRenameInput(file.originalName); }}`
);

const modals = `
      {deleteModal && (
        <div className="crm-modal-overlay">
          <div className="crm-modal" style={{ maxWidth: 400 }}>
            <h3>Удалить файл?</h3>
            <p>Это действие нельзя отменить.</p>
            <div className="crm-modal-actions">
              <button type="button" className="secondary-button" onClick={() => setDeleteModal(null)}>Отмена</button>
              <button type="button" className="danger-button" onClick={() => handleDelete(deleteModal)}>Удалить</button>
            </div>
          </div>
        </div>
      )}

      {renameModal && (
        <div className="crm-modal-overlay">
          <div className="crm-modal" style={{ maxWidth: 400 }}>
            <h3>Переименовать файл</h3>
            <input 
              type="text" 
              className="form-control" 
              value={renameInput} 
              onChange={e => setRenameInput(e.target.value)} 
              autoFocus
            />
            <div className="crm-modal-actions">
              <button type="button" className="secondary-button" onClick={() => setRenameModal(null)}>Отмена</button>
              <button type="button" className="primary-button" onClick={handleRename}>Сохранить</button>
            </div>
          </div>
        </div>
      )}
`;

code = code.replace(
  `      </div>\n    </div>\n  );\n}`,
  `      </div>\n${modals}    </div>\n  );\n}`
);

fs.writeFileSync('apps/crm/app/components/files-workspace.tsx', code);
