import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

bad_block = """                            </div>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                              <input
                                checked={band.pensionAllClients}
                                onChange={(event) => setRateBand(index, "pensionAllClients", event.target.checked)}
                                type="checkbox"
                                style={{ width: '20px', height: '20px', accentColor: '#16a34a' }}
                              />
                              <span style={{ fontSize: '15px', color: '#374151' }}>Применять ставку для всех пенсионеров (а не только получающих пенсию в банке)</span>
                            </label>
                          </div>"""

good_block = """                            </div>
                          </div>"""

content = content.replace(bad_block, good_block)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
