const fs = require('fs');
let code = fs.readFileSync('apps/crm/app/components/files-workspace.tsx', 'utf8');

code = code.replace(
  `  const [files, setFiles] = useState<CrmBankLogoFile[]>([]);`,
  `  const [files, setFiles] = useState<any[]>([]);\n  const [tab, setTab] = useState<"logos" | "common">("logos");`
);

code = code.replace(
  `/crm/bank-logos\${query ? \`?q=\${encodeURIComponent(query)}\` : ""}`,
  `\${tab === "logos" ? "/crm/bank-logos" : "/crm/common-files"}\${query ? \`?q=\${encodeURIComponent(query)}\` : ""}`
);

code = code.replace(
  `[query]`,
  `[query, tab]`
);

code = code.replace(
  `"/crm/bank-logos"`,
  `tab === "logos" ? "/crm/bank-logos" : "/crm/common-files"`
);

code = code.replace(
  `\`/crm/bank-logos/\${publicId}\``,
  `tab === "logos" ? \`/crm/bank-logos/\${publicId}\` : \`/crm/common-files/\${publicId}\``
);

code = code.replace(
  `accept="image/png, image/webp"`,
  `accept={tab === "logos" ? "image/png, image/webp" : undefined}`
);

code = code.replace(
  `Загрузить логотип`,
  `Загрузить файл`
);

code = code.replace(
  `Менеджер файлов</h1>`,
  `Менеджер файлов</h1>\n            <div style={{ display: 'flex', gap: '16px', marginTop: '16px' }}>\n              <button type="button" onClick={() => setTab("logos")} style={{ background: 'none', border: 'none', padding: 0, fontSize: '15px', fontWeight: tab === "logos" ? 600 : 400, color: tab === "logos" ? '#111' : '#6b7280', cursor: 'pointer', borderBottom: tab === "logos" ? '2px solid #111' : '2px solid transparent', paddingBottom: '4px' }}>Логотипы банков</button>\n              <button type="button" onClick={() => setTab("common")} style={{ background: 'none', border: 'none', padding: 0, fontSize: '15px', fontWeight: tab === "common" ? 600 : 400, color: tab === "common" ? '#111' : '#6b7280', cursor: 'pointer', borderBottom: tab === "common" ? '2px solid #111' : '2px solid transparent', paddingBottom: '4px' }}>Общие файлы</button>\n            </div>`
);

code = code.replace(
  `\`/media/bank-logos/\${file.publicId}\``,
  `tab === "logos" ? \`/media/bank-logos/\${file.publicId}\` : \`/media/uploads/\${file.publicId}\``
);

code = code.replace(
  `const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];`,
  `const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && tab === "common" && file.size > 10_485_760) { alert("Файл слишком большой (макс. 10МБ)"); return; }
    if (file && tab === "logos" && file.size > 524_288) { alert("Логотип слишком большой (макс. 512КБ)"); return; }`
);

// We need to show the url for common files so the user can copy it
code = code.replace(
  `<div style={{ fontWeight: 600, fontSize: '14px', wordBreak: 'break-all', lineHeight: 1.3 }}>{file.originalName}</div>`,
  `<div style={{ fontWeight: 600, fontSize: '14px', wordBreak: 'break-all', lineHeight: 1.3 }}>{file.originalName}</div>\n                {tab === "common" && <div style={{ fontSize: '11px', color: '#16a34a', background: '#f0fdf4', padding: '4px 8px', borderRadius: '6px', cursor: 'pointer', wordBreak: 'break-all', marginTop: '8px' }} onClick={() => navigator.clipboard.writeText(\`https://procentplus.ru/media/uploads/\${file.publicId}\`)}>Копировать ссылку</div>}`
);

fs.writeFileSync('apps/crm/app/components/files-workspace.tsx', code);
