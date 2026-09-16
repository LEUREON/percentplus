import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

# Split the content at the main view comment
parts = content.split('  // ── Main list view ─────────────────────────────────────────────────────────')
if len(parts) != 2:
    print("Could not find main view marker!")
    sys.exit(1)

new_main_view = """

  return (
    <div className="crm-content catalog-admin-content" style={{ padding: '32px 40px', background: '#f9fafb', minHeight: '100vh', display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* ── HEADER & SEARCH ── */}
      <div style={{ background: '#fff', borderRadius: '24px', padding: '24px 32px', boxShadow: '0 4px 20px rgba(0,0,0,0.03)', display: 'flex', flexDirection: 'column', gap: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h1 style={{ fontSize: '28px', fontWeight: 700, color: '#111', margin: '0 0 8px 0', letterSpacing: '-0.02em' }}>Карточки вкладов</h1>
            <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '14px', color: '#16a34a', fontWeight: 500 }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#16a34a' }} />
                {summary.published} опубликовано
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '14px', color: '#f59e0b', fontWeight: 500 }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#f59e0b' }} />
                {summary.drafts} черновиков
              </span>
            </div>
          </div>
          
          <div style={{ display: 'flex', gap: '12px' }}>
            {canWrite && (
              <button
                className="secondary-button"
                onClick={handleExportRates}
                type="button"
                style={{ padding: '10px 16px', borderRadius: '12px', background: '#f3f4f6', border: 'none', fontWeight: 500, display: 'flex', gap: '8px', alignItems: 'center' }}
              >
                Экспорт
              </button>
            )}
            {canWrite && (
              <button
                className="secondary-button"
                onClick={handleImportRates}
                type="button"
                style={{ padding: '10px 16px', borderRadius: '12px', background: '#f3f4f6', border: 'none', fontWeight: 500, display: 'flex', gap: '8px', alignItems: 'center' }}
              >
                Импорт
              </button>
            )}
            {canWrite && (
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
                style={{ padding: '10px 24px', borderRadius: '12px', fontWeight: 600, display: 'flex', gap: '8px', alignItems: 'center', boxShadow: '0 4px 12px rgba(22, 163, 74, 0.2)' }}
              >
                <span style={{ fontSize: '18px' }}>＋</span> Добавить вклад
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={{ flexGrow: 1, position: 'relative', minWidth: '300px' }}>
            <span aria-hidden="true" style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: '#9ca3af', fontSize: '20px' }}>⌕</span>
            <input
              aria-label="Поиск вкладов"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Название или банк"
              type="search"
              value={query}
              style={{ width: '100%', padding: '14px 16px 14px 46px', borderRadius: '12px', border: '1px solid #e5e7eb', fontSize: '15px', outline: 'none', background: '#f9fafb', transition: 'all 0.2s' }}
              onFocus={(e) => { e.currentTarget.style.background = '#fff'; e.currentTarget.style.borderColor = '#16a34a'; e.currentTarget.style.boxShadow = '0 0 0 4px rgba(22, 163, 74, 0.1)'; }}
              onBlur={(e) => { e.currentTarget.style.background = '#f9fafb'; e.currentTarget.style.borderColor = '#e5e7eb'; e.currentTarget.style.boxShadow = 'none'; }}
            />
          </label>
          
          <select
            onChange={(event) => setBankFilter(event.target.value)}
            value={bankFilter}
            style={{ padding: '14px 16px', borderRadius: '12px', border: '1px solid #e5e7eb', fontSize: '14px', outline: 'none', background: '#fff', minWidth: '180px', cursor: 'pointer' }}
          >
            <option value="all">Все банки</option>
            {banks.map((bank) => (
              <option key={bank.publicId} value={bank.publicId}>
                {bank.name}
              </option>
            ))}
          </select>
          
          <select
            onChange={(event) => setStatusFilter(event.target.value as any)}
            value={statusFilter}
            style={{ padding: '14px 16px', borderRadius: '12px', border: '1px solid #e5e7eb', fontSize: '14px', outline: 'none', background: '#fff', minWidth: '160px', cursor: 'pointer' }}
          >
            <option value="all">Все статусы</option>
            <option value="active">Опубликован</option>
            <option value="draft">Черновик</option>
          </select>
          
          <select
            onChange={(event) => setTypeFilter(event.target.value as any)}
            value={typeFilter}
            style={{ padding: '14px 16px', borderRadius: '12px', border: '1px solid #e5e7eb', fontSize: '14px', outline: 'none', background: '#fff', minWidth: '200px', cursor: 'pointer' }}
          >
            <option value="all">Все типы продуктов</option>
            <option value="deposit">Вклад</option>
            <option value="savings_account">Накопительный счёт</option>
          </select>
          
          {activeFilters > 0 && (
            <button
              onClick={() => {
                setQuery("");
                setBankFilter("all");
                setStatusFilter("all");
                setTypeFilter("all");
              }}
              type="button"
              style={{ padding: '14px 16px', borderRadius: '12px', background: 'transparent', border: 'none', color: '#6b7280', fontSize: '14px', fontWeight: 500, cursor: 'pointer' }}
            >
              ✕ Сбросить
            </button>
          )}
        </div>
      </div>

      {/* Notices */}
      {notice && (
        <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '16px 24px', borderRadius: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ color: '#166534', fontWeight: 500 }}>{notice}</span>
          <button onClick={() => setNotice(null)} style={{ background: 'none', border: 'none', fontSize: '24px', color: '#166534', cursor: 'pointer' }}>×</button>
        </div>
      )}
      {error && (
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', padding: '16px 24px', borderRadius: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ color: '#991b1b', fontWeight: 500 }}>{error}</span>
          <button onClick={() => setError(null)} style={{ background: 'none', border: 'none', fontSize: '24px', color: '#991b1b', cursor: 'pointer' }}>×</button>
        </div>
      )}

      {/* ── CARDS GRID ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: '24px' }}>
        {loading && products.length === 0 ? (
          <div style={{ gridColumn: '1 / -1', padding: '64px', textAlign: 'center', color: '#6b7280', fontSize: '16px' }}>Загружаем продукты…</div>
        ) : visibleProducts.length === 0 ? (
          <div style={{ gridColumn: '1 / -1', padding: '64px', textAlign: 'center', color: '#6b7280', fontSize: '16px' }}>
            {activeFilters > 0
              ? "Ничего не найдено. Попробуйте изменить фильтры."
              : "Вкладов пока нет. Добавьте первый продукт."}
          </div>
        ) : (
          visibleProducts.map((product) => {
            const offer = offers.find((item) => item.product.publicId === product.publicId);
            const bank = banks.find((item) => item.publicId === product.bank.publicId);
            const status = productStatus(product);
            const isOpening = openingId === product.publicId;

            return (
              <article 
                key={product.publicId}
                style={{
                  background: '#fff',
                  borderRadius: '24px',
                  border: '1px solid #f3f4f6',
                  boxShadow: '0 4px 16px rgba(0,0,0,0.04)',
                  padding: '24px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '20px',
                  position: 'relative',
                  transition: 'all 0.25s ease',
                  cursor: 'pointer'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-4px)'; e.currentTarget.style.boxShadow = '0 12px 24px rgba(0,0,0,0.08)'; e.currentTarget.style.borderColor = '#eaeaea'; }}
                onMouseLeave={(e) => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = '0 4px 16px rgba(0,0,0,0.04)'; e.currentTarget.style.borderColor = '#f3f4f6'; }}
                onClick={(e) => {
                  // Ignore if clicking on a button inside
                  if ((e.target as HTMLElement).closest('button')) return;
                  void editProduct(product);
                }}
              >
                {/* Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px' }}>
                  <div style={{ display: 'flex', gap: '16px', alignItems: 'center' }}>
                    <div style={{ flexShrink: 0 }}><CatalogBankMark bank={bank} /></div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <span style={{ fontSize: '13px', color: '#6b7280' }}>{product.bank.name}</span>
                      <strong style={{ fontSize: '18px', color: '#111', fontWeight: 600, lineHeight: 1.2 }}>{product.name}</strong>
                    </div>
                  </div>
                  <div style={{ flexShrink: 0 }}>
                    <ProductStatus status={status} />
                  </div>
                </div>

                <div style={{ display: 'inline-block', fontSize: '12px', padding: '4px 10px', background: '#f3f4f6', color: '#4b5563', borderRadius: '8px', width: 'fit-content', fontWeight: 500 }}>
                  {product.productType === "savings_account" ? "Накопительный счёт" : "Вклад"}
                </div>

                {/* Summary */}
                {product.summary && (
                  <p style={{ margin: 0, fontSize: '14px', color: '#4b5563', lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {product.summary}
                  </p>
                )}

                {/* Footer Meta & Button */}
                <div style={{ marginTop: 'auto', paddingTop: '20px', borderTop: '1px solid #f3f4f6', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                  <div style={{ display: 'flex', gap: '24px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <span style={{ fontSize: '11px', textTransform: 'uppercase', color: '#9ca3af', fontWeight: 600, letterSpacing: '0.05em' }}>Версия</span>
                      <strong style={{ fontSize: '14px', color: '#111' }}>
                        {offer?.currentPublishedVersionNumber !== null && offer !== undefined
                          ? `№ ${offer.currentPublishedVersionNumber}`
                          : "—"}
                      </strong>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <span style={{ fontSize: '11px', textTransform: 'uppercase', color: '#9ca3af', fontWeight: 600, letterSpacing: '0.05em' }}>Обновлён</span>
                      <strong style={{ fontSize: '14px', color: '#111' }}>{formatDate(product.updatedAt)}</strong>
                    </div>
                  </div>
                  
                  <button
                    disabled={isOpening}
                    onClick={(e) => { e.stopPropagation(); void editProduct(product); }}
                    type="button"
                    style={{
                      background: '#16a34a', color: '#fff', border: 'none', padding: '10px 20px', borderRadius: '10px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', transition: 'background 0.2s'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.background = '#15803d'}
                    onMouseLeave={(e) => e.currentTarget.style.background = '#16a34a'}
                  >
                    {isOpening ? "Открываем…" : "Изменить"}
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
"""

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(parts[0] + '  // ── Main list view ─────────────────────────────────────────────────────────\n' + new_main_view)
