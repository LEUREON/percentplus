import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

# 1. Update the search bar and wrapper
sidebar_tools_old = """          <div className="catalog-editor-rail__tools">
            <label className="catalog-admin-search">
              <span aria-hidden="true">⌕</span>
              <input
                aria-label="Поиск вкладов"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Название или банк"
                type="search"
                value={query}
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
              >
                ＋
              </button>
            ) : null}
          </div>
          <p>Найдено {visibleProducts.length} вкладов</p>
          <div className="catalog-editor-rail__list">"""

sidebar_tools_new = """          <div className="catalog-editor-rail__tools" style={{ padding: '24px 20px 16px', display: 'flex', gap: '12px' }}>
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
          </div>
          <p style={{ margin: '0 20px 16px', fontSize: '13px', color: '#6b7280', fontWeight: 500 }}>Найдено {visibleProducts.length} вкладов</p>
          <div className="catalog-editor-rail__list" style={{ padding: '0 20px 20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>"""

content = content.replace(sidebar_tools_old, sidebar_tools_new)


# 2. Update the row items
sidebar_row_old = """                <button
                  aria-current={active ? "true" : undefined}
                  className="catalog-editor-rail__row"
                  disabled={openingId === product.publicId}
                  key={product.publicId}
                  onClick={() => void editProduct(product)}
                  type="button"
                >
                  <CatalogBankMark bank={bank} />
                  <span>
                    <small>{product.bank.name}</small>
                    <strong>{product.name}</strong>
                  </span>
                  <ProductStatus status={productStatus(product)} />
                </button>"""

sidebar_row_new = """                <button
                  aria-current={active ? "true" : undefined}
                  disabled={openingId === product.publicId}
                  key={product.publicId}
                  onClick={() => void editProduct(product)}
                  type="button"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '14px',
                    width: '100%',
                    textAlign: 'left',
                    padding: '16px',
                    borderRadius: '16px',
                    background: active ? '#f0fdf4' : '#fff',
                    border: active ? '2px solid #16a34a' : '1px solid #eaeaea',
                    boxShadow: active ? '0 4px 12px rgba(22, 163, 74, 0.1)' : '0 2px 6px rgba(0,0,0,0.02)',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                    position: 'relative'
                  }}
                  onMouseEnter={(e) => {
                    if (!active) e.currentTarget.style.boxShadow = '0 6px 12px rgba(0,0,0,0.05)';
                  }}
                  onMouseLeave={(e) => {
                    if (!active) e.currentTarget.style.boxShadow = '0 2px 6px rgba(0,0,0,0.02)';
                  }}
                >
                  <div style={{ flexShrink: 0 }}>
                    <CatalogBankMark bank={bank} />
                  </div>
                  <span style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', gap: '4px', overflow: 'hidden' }}>
                    <small style={{ fontSize: '13px', color: '#6b7280', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>{product.bank.name}</small>
                    <strong style={{ fontSize: '15px', color: '#111', fontWeight: 600, whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>{product.name}</strong>
                  </span>
                  <div style={{ flexShrink: 0 }}>
                    <ProductStatus status={productStatus(product)} />
                  </div>
                </button>"""

content = content.replace(sidebar_row_old, sidebar_row_new)

# 3. Add styling for the rail container itself
rail_old = '<aside className="catalog-editor-rail">'
rail_new = '<aside className="catalog-editor-rail" style={{ background: \'#f9fafb\', borderRight: \'1px solid #eaeaea\' }}>'
content = content.replace(rail_old, rail_new)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
