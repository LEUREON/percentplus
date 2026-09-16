import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

# Update ProductFormValues
content = content.replace(
    'productLinks: { label: string; url: string; key: string }[];',
    'productLinks: { label: string; url: string; key: string; isPrimary?: boolean }[];'
)

# Update versionPayload mapping
content = content.replace(
    'productLinks: values.productLinks.map((link) => ({ label: link.label.trim(), url: link.url.trim() })),',
    'productLinks: values.productLinks.map((link, index, arr) => ({ label: link.label.trim(), url: link.url.trim(), isPrimary: link.isPrimary || (index === 0 && !arr.some(l => l.isPrimary)) })),'
)

# Add radio button to JSX
bad_block = """                        <div>
                          <label style={{ display: 'block', fontSize: '12px', color: '#6b7280', marginBottom: '4px' }}>URL-ссылка</label>
                          <input 
                            value={link.url}
                            onChange={(e) => setProductLink(index, 'url', e.target.value)}
                            placeholder="https://bank.ru/..."
                            type="url"
                            style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                          />
                        </div>
                      </div>"""

good_block = """                        <div>
                          <label style={{ display: 'block', fontSize: '12px', color: '#6b7280', marginBottom: '4px' }}>URL-ссылка</label>
                          <input 
                            value={link.url}
                            onChange={(e) => setProductLink(index, 'url', e.target.value)}
                            placeholder="https://bank.ru/..."
                            type="url"
                            style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                          />
                        </div>
                        {values.productLinks.length > 1 && (
                          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', marginTop: '4px' }}>
                            <input 
                              type="radio" 
                              name="primaryButton"
                              checked={link.isPrimary || (index === 0 && !values.productLinks.some(l => l.isPrimary))}
                              onChange={() => {
                                const newLinks = values.productLinks.map((l, i) => ({ ...l, isPrimary: i === index }));
                                setField("productLinks", newLinks);
                              }}
                              style={{ width: '16px', height: '16px', accentColor: '#16a34a', cursor: 'pointer' }}
                            />
                            <span style={{ fontSize: '13px', color: '#374151', fontWeight: 500 }}>Отображать на маленькой карточке</span>
                          </label>
                        )}
                      </div>"""

content = content.replace(bad_block, good_block)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
