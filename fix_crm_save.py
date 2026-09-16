import sys
import re

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

# 1. Add newContext to onSaved prop definition
content = content.replace("onSaved: (message: string) => Promise<void>;", "onSaved: (message: string, newContext?: EditorContext) => Promise<void>;")

# 2. Modify form onKeyDown
old_form_start = '      <form\n        className="catalog-editor-form"\n        onSubmit={(e) => void save(e)}\n      >'
new_form_start = '''      <form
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
if old_form_start in content:
    content = content.replace(old_form_start, new_form_start)
else:
    # try flexible regex
    content = re.sub(r'<form\s+className="catalog-editor-form"\s+onSubmit=\{\(e\) => void save\(e\)\}\s*>', new_form_start, content)

# 3. Add Toast state and rendering inside ProductEditor
toast_state = '''  const [values, setValues] = useState<ProductFormValues>(initialValues);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);
  
  const showToast = (message: string, type: "success" | "error" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 5000);
  };'''
content = content.replace('  const [values, setValues] = useState<ProductFormValues>(initialValues);', toast_state)

toast_render = '''      {error === null ? null : (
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
content = content.replace('''      {error === null ? null : (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}''', toast_render)

# 4. Modify all onSaved calls inside `save` function to pass `newContext` and use `showToast`
new_on_saved_logic = '''
      const newContext: EditorContext = {
        offer: progress.current.offer,
        product: progress.current.product,
        publishedVersion: context.publishedVersion, // simplistic, could be updated if needed
        templateProduct: null,
        version: progress.current.version
      };

      if (draftOnly) {
        showToast("Черновик условий сохранён.");
        await onSaved("", newContext);
        setPending(false);
        return;
      }
      setPublicationPending(true);
      await finishPublication(offer, version);
      
      showToast(context.product === null ? "Вклад сохранён и опубликован в каталоге." : "Изменения сохранены и опубликованы.");
      await onSaved("", newContext);
      setPending(false);
      setPublicationPending(false);
    } catch (reason) {'''

# Find the end of save logic where onSaved is called
content = re.sub(
    r'if \(draftOnly\) \{[\s\S]*?await finishPublication\(offer, version\);[\s\S]*?\} catch \(reason\)',
    new_on_saved_logic[1:],
    content
)

# wait, there's another onSaved in finishPublication:
#       await onSaved(
#         context.product === null
#           ? "Вклад сохранён и опубликован в каталоге."
#           : "Изменения сохранены и отправлены на проверку."
#       );

# wait, in my replacement, I completely replaced finishPublication call and its onSaved!
# But finishPublication is defined inside save?
# Let's check how finishPublication is defined.
