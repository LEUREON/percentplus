import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

tools_old = """          <div className="catalog-editor-rail__tools" style={{ padding: '24px 20px 16px', display: 'flex', gap: '12px' }}>
            <label className="catalog-admin-search" style={{ flexGrow: 1, position: 'relative' }}>
              <span aria-hidden="true" style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: '#9ca3af', fontSize: '18px' }}>⌕</span>
              <input
                aria-label="Поиск вкладов"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Название или банк"
                type="search"
                value={query}
                style={{ 
                  width: '100%', padding: '12px 14px 12px 40px', 
                  borderRadius: '12px', border: '1px solid #e5e7eb', 
                  fontSize: '15px', outline: 'none', background: '#fff',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.02)'
                }}
              />
            </label>
            {canWrite ? (
              <button
                aria-label="Новый вклад"
                className="primary-button catalog-editor-rail__add"
                onClick={() =>
                  showEditor({
                    offer: null,
                    product: null,
                    publishedVersion: null,
                    templateProduct: null,
                    version: null
                  })
                }
                type="button"
                style={{ width: '46px', height: '46px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, fontSize: '24px' }}
              >
                ＋
              </button>
            ) : null}
          </div>"""

tools_new = """          <div className="catalog-editor-rail__tools" style={{ padding: '24px 20px 16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {canWrite ? (
              <button
                className="primary-button"
                onClick={() =>
                  showEditor({
                    offer: null,
                    product: null,
                    publishedVersion: null,
                    templateProduct: null,
                    version: null
                  })
                }
                type="button"
                style={{ width: '100%', borderRadius: '12px', padding: '12px', fontSize: '15px', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
              >
                <span style={{ fontSize: '18px' }}>＋</span> Создать новый
              </button>
            ) : null}
            <label style={{ flexGrow: 1, position: 'relative' }}>
              <span aria-hidden="true" style={{ position: 'absolute', left: '14px', top: '50%', transform: 'translateY(-50%)', color: '#9ca3af', fontSize: '18px' }}>⌕</span>
              <input
                aria-label="Поиск вкладов"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Название или банк"
                type="search"
                value={query}
                style={{ 
                  width: '100%', padding: '12px 14px 12px 40px', 
                  borderRadius: '12px', border: '1px solid #e5e7eb', 
                  fontSize: '14px', outline: 'none', background: '#fff'
                }}
              />
            </label>
          </div>"""
content = content.replace(tools_old, tools_new)

# Remove the default border-bottom from list header if there is one?
# Wait, look at the screenshot. There is a horizontal line ABOVE the first active item.
# Ah, it's because `border-top` or something is applied to the list container?
list_old = """          <div className="catalog-editor-rail__list" style={{ padding: '0 20px 20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>"""
list_new = """          <div className="catalog-editor-rail__list" style={{ padding: '0 20px 20px', display: 'flex', flexDirection: 'column', gap: '8px', borderTop: 'none' }}>"""
content = content.replace(list_old, list_new)

row_old = """                  border: active ? '2px solid #16a34a' : '1px solid #eaeaea',"""
row_new = """                  border: active ? '2px solid #16a34a' : '1px solid transparent',"""
content = content.replace(row_old, row_new)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
