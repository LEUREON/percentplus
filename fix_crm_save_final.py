import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

# 1. Update onSaved type
content = content.replace("onSaved: (message: string) => Promise<void>;", "onSaved: (message: string, newContext?: EditorContext) => Promise<void>;")

# 2. Add toast to ProductEditor
old_state = '  const [values, setValues] = useState<ProductFormValues>(initialValues);'
new_state = '''  const [values, setValues] = useState<ProductFormValues>(initialValues);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);

  const showToast = (message: string, type: "success" | "error" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 5000);
  };'''
content = content.replace(old_state, new_state)

# 3. Toast rendering
old_error = '''      {error === null ? null : (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}'''
new_error = '''      {error === null ? null : (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}

      {toast && (
        <div style={{
          position: 'fixed',
          top: '32px',
          right: '32px',
          zIndex: 9999,
          background: toast.type === "success" ? '#f0fdf4' : '#fef2f2',
          border: `1px solid ${toast.type === "success" ? '#bbf7d0' : '#fecaca'}`,
          padding: '16px 24px',
          borderRadius: '12px',
          boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.1)',
          display: 'flex',
          alignItems: 'center',
          gap: '12px'
        }}>
          <span style={{ fontSize: '20px' }}>{toast.type === "success" ? '✅' : '❌'}</span>
          <span style={{ fontSize: '15px', fontWeight: 500, color: toast.type === "success" ? '#166534' : '#991b1b' }}>
            {toast.message}
          </span>
        </div>
      )}'''
content = content.replace(old_error, new_error)

# 4. Modify form to prevent Enter
import re
new_form = '''<form
        className="catalog-editor-form"
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            const target = e.target as HTMLElement;
            if (target.tagName !== 'TEXTAREA' && target.tagName !== 'BUTTON') {
              e.preventDefault();
            }
          }
        }}
        onSubmit={(e) => void save(e)}
      >'''
content = re.sub(r'<form\s+className="catalog-editor-form"\s+onSubmit=\{\(e\) => void save\(e\)\}\s*>', new_form, content)

# 5. Modify onSaved calls
# In finishPublication:
content = content.replace(
    'await onSaved("Вклад сохранён и опубликован в каталоге.");',
    '''const newCtx = { offer: progress.current.offer, product: progress.current.product, publishedVersion: context.publishedVersion, templateProduct: null, version: progress.current.version };
      showToast("Вклад сохранён и опубликован в каталоге.");
      await onSaved("Вклад сохранён и опубликован в каталоге.", newCtx);'''
)
content = content.replace(
    'await onSaved("Изменения сохранены и отправлены на проверку.");',
    '''const newCtx = { offer: progress.current.offer, product: progress.current.product, publishedVersion: context.publishedVersion, templateProduct: null, version: progress.current.version };
      showToast("Изменения сохранены и отправлены на проверку.");
      await onSaved("Изменения сохранены и отправлены на проверку.", newCtx);'''
)

# In save (draftOnly):
content = content.replace(
    '''await onSaved(
          "Черновик условий сохранён. Для публикации откройте его снова и проверьте источник. Название и описание карточки сохраняются сразу."
        );''',
    '''const newCtx = { offer: progress.current.offer, product: progress.current.product, publishedVersion: context.publishedVersion, templateProduct: null, version: progress.current.version };
        showToast("Черновик условий сохранён.");
        await onSaved("Черновик условий сохранён.", newCtx);'''
)

# Also fix the catch block in save to show toast instead of / alongside error?
# Let's add toast error:
content = content.replace(
    'setError(reason instanceof Error ? reason.message : "Не удалось сохранить вклад.");',
    'setError(reason instanceof Error ? reason.message : "Не удалось сохранить вклад."); showToast(reason instanceof Error ? reason.message : "Не удалось сохранить вклад.", "error");'
)

# 6. Modify CatalogProductsWorkspace onSaved usage
old_parent_saved = '''onSaved={async (message) => {
              setEditor(null);
              setNotice(message);
              await loadCatalog();
            }}'''
new_parent_saved = '''onSaved={async (message, newContext) => {
              if (newContext) {
                setEditor(newContext);
              }
              await loadCatalog();
            }}'''
content = content.replace(old_parent_saved, new_parent_saved)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
