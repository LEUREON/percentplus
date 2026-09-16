import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

bad_block = """                        {band.rateKind === "custom" && (
                          <div>
                            <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                              Название типа ставки (Свой вариант)
                            </label>
                            <input
                              maxLength={200}
                              onChange={(event) => setRateBand(index, "conditionGroup", event.target.value)}
                              placeholder="Например: Для участников акции"
                              value={band.conditionGroup}
                              style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                            />
                          </div>
                        )}"""

good_block = """                        {band.rateKind === "custom" && (() => {
                          const parts = (band.conditionGroup || "").split("|#|");
                          const customTitle = parts[0] || "";
                          const customDesc = parts[1] || "";
                          return (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                              <div>
                                <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                                  Заголовок (Свой вариант)
                                </label>
                                <input
                                  maxLength={100}
                                  onChange={(event) => setRateBand(index, "conditionGroup", event.target.value + "|#|" + customDesc)}
                                  placeholder="Например: Повышенная ставка"
                                  value={customTitle}
                                  style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                                />
                              </div>
                              <div>
                                <label style={{ display: 'block', fontSize: '13px', fontWeight: 500, marginBottom: '6px', color: '#374151' }}>
                                  Описание (Свой вариант)
                                </label>
                                <input
                                  maxLength={150}
                                  onChange={(event) => setRateBand(index, "conditionGroup", customTitle + "|#|" + event.target.value)}
                                  placeholder="Например: Доступна для всех участников осенней акции"
                                  value={customDesc}
                                  style={{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none' }}
                                />
                              </div>
                            </div>
                          );
                        })()}"""

content = content.replace(bad_block, good_block)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
