import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

card_old = """              <article className={`deposit-card${isOpening ? " deposit-card--opening" : ""}`} key={product.publicId}>"""
card_new = """              <article 
                className={`deposit-card${isOpening ? " deposit-card--opening" : ""}`} 
                key={product.publicId}
                style={{
                  background: '#fff',
                  borderRadius: '16px',
                  border: '1px solid #eaeaea',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.05)',
                  padding: '24px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '20px',
                  position: 'relative',
                  overflow: 'hidden',
                  transition: 'transform 0.2s ease, box-shadow 0.2s ease'
                }}
                onMouseEnter={(e) => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 8px 16px rgba(0,0,0,0.08)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.05)'; }}
              >"""
content = content.replace(card_old, card_new)

header_old = """                <div className="deposit-card__header">
                  <CatalogBankMark bank={bank} />
                  <div className="deposit-card__identity">
                    <small className="deposit-card__bank">{product.bank.name}</small>
                    <strong className="deposit-card__name">{product.name}</strong>
                    <span className="deposit-card__type">
                      {product.productType === "savings_account" ? "Накопительный счёт" : "Вклад"}
                    </span>
                  </div>
                  <ProductStatus status={status} />
                </div>"""
header_new = """                <div className="deposit-card__header" style={{ display: 'flex', gap: '16px', alignItems: 'flex-start' }}>
                  <div style={{ flexShrink: 0 }}><CatalogBankMark bank={bank} /></div>
                  <div className="deposit-card__identity" style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <small className="deposit-card__bank" style={{ fontSize: '13px', color: '#6b7280' }}>{product.bank.name}</small>
                    <strong className="deposit-card__name" style={{ fontSize: '18px', color: '#111', fontWeight: 600, lineHeight: 1.2 }}>{product.name}</strong>
                    <span className="deposit-card__type" style={{ display: 'inline-block', fontSize: '12px', padding: '2px 8px', background: '#f3f4f6', color: '#4b5563', borderRadius: '4px', width: 'fit-content', marginTop: '4px' }}>
                      {product.productType === "savings_account" ? "Накопительный счёт" : "Вклад"}
                    </span>
                  </div>
                  <div style={{ flexShrink: 0 }}><ProductStatus status={status} /></div>
                </div>"""
content = content.replace(header_old, header_new)

footer_old = """                <div className="deposit-card__actions">
                  <button
                    className="primary-button deposit-card__edit-btn"
                    disabled={isOpening}
                    onClick={() => void editProduct(product)}
                    type="button"
                  >
                    Редактировать
                  </button>
                  <button
                    className="secondary-button"
                    disabled={isOpening}
                    onClick={() => void duplicateProduct(product)}
                    type="button"
                  >
                    Копия
                  </button>
                </div>"""
footer_new = """                <div className="deposit-card__actions" style={{ display: 'flex', gap: '12px', marginTop: 'auto', paddingTop: '16px', borderTop: '1px solid #eaeaea' }}>
                  <button
                    className="primary-button deposit-card__edit-btn"
                    disabled={isOpening}
                    onClick={() => void editProduct(product)}
                    type="button"
                    style={{ flexGrow: 1 }}
                  >
                    Открыть карточку
                  </button>
                  <button
                    className="secondary-button"
                    disabled={isOpening}
                    onClick={() => void duplicateProduct(product)}
                    type="button"
                  >
                    Копия
                  </button>
                </div>"""
content = content.replace(footer_old, footer_new)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
