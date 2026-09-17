const fs = require('fs');
let code = fs.readFileSync('apps/crm/app/components/files-workspace.tsx', 'utf8');

code = code.replace(
  /<div className="crm-modal-overlay">/g,
  `<div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.55)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>`
);

code = code.replace(
  /<div className="crm-modal" style={{ maxWidth: 400 }}>/g,
  `<div style={{ backgroundColor: '#fff', borderRadius: '16px', padding: '28px', maxWidth: '400px', width: '100%', boxShadow: '0 10px 30px rgba(0,0,0,0.1)' }}>`
);

code = code.replace(
  /<div className="crm-modal-actions">/g,
  `<div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '24px' }}>`
);

code = code.replace(
  /<h3>Удалить файл\?<\/h3>\n\s*<p>Это действие нельзя отменить\.<\/p>/g,
  `<h3 style={{ margin: '0 0 12px 0', fontSize: '20px', color: '#111' }}>Удалить файл?</h3>\n            <p style={{ margin: '0', color: '#666', fontSize: '15px' }}>Это действие нельзя отменить.</p>`
);

code = code.replace(
  /<h3>Переименовать файл<\/h3>/g,
  `<h3 style={{ margin: '0 0 16px 0', fontSize: '20px', color: '#111' }}>Переименовать файл</h3>`
);

code = code.replace(
  /<input \n              type="text" \n              className="form-control" \n              value={renameInput} /g,
  `<input \n              type="text" \n              className="form-control" \n              style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '15px' }}\n              value={renameInput} `
);

fs.writeFileSync('apps/crm/app/components/files-workspace.tsx', code);
