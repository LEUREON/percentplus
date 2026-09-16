const fs = require('fs');
const file = '/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx';
let code = fs.readFileSync(file, 'utf8');

const newPreview = `function ProductPreview({
  bank,
  values
}: {
  bank: CrmBank | undefined;
  values: ProductFormValues;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const bestBand = values.rateBands.reduce<RateBandFormValues | undefined>((best, band) => {
    if (best === undefined) return band;
    return Number(decimal(band.nominalRate)) > Number(decimal(best.nominalRate)) ? band : best;
  }, undefined);
  
  const isPremiumOnly = values.premiumOnly;
  const showPremiumBadge = values.premium || values.premiumOnly;

  // Calculate default values based on the screenshot
  const nominalRate = bestBand?.nominalRate ? \`\${formatRate(bestBand.nominalRate)}%\` : '—';
  const effectiveRate = bestBand?.effectiveRate || (bestBand ? automaticEffectiveRate(bestBand, values) : '—');
  const rateToDisplay = values.showEffectiveRate ? \`\${effectiveRate}%\` : nominalRate;
  
  const term = bestBand?.termToDays ? \`\${bestBand.termToDays} дн.\` : '—';
  const income = '—'; // Placeholder for income as it requires calculation logic

  const minAmountOnline = values.minAmount ? \`\${formatCurrency(Number(values.minAmount), 'RUB')}\` : '—';
  const minAmountOffline = values.minAmountOffline ? \`\${formatCurrency(Number(values.minAmountOffline), 'RUB')}\` : minAmountOnline;

  const paymentFrequencyLabel = {
    at_maturity: 'В конце срока',
    monthly: 'Ежемесячно',
    daily: 'Ежедневно',
    upfront: 'В начале срока',
    quarterly: 'Ежеквартально',
    annually: 'Ежегодно'
  }[values.interestPaymentFrequency] || 'В конце срока';

  const conditionText = values.conditions.map(c => c.title).filter(Boolean).join('; ') ||
    values.rateBands.find(b => b.rateKind !== 'base')?.conditionGroup ||
    'Дополнительные условия не требуются';

  return (
    <>
      <section style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '32px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 600 }}>Предпросмотр карточки</h3>
          <button type="button" className="secondary-button" onClick={() => setModalOpen(true)}>
            Посмотреть как модальное окно
          </button>
        </div>
        
        {/* WIDE CARD EXACTLY LIKE SITE */}
        <div style={{
          background: isPremiumOnly ? '#fff1f2' : '#fff',
          border: '1px solid #eaeaea',
          borderRadius: '16px',
          padding: '20px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
          display: 'flex',
          flexDirection: 'column',
          gap: '20px',
          fontFamily: 'system-ui, -apple-system, sans-serif'
        }}>
          {/* Top Row: Identity | Metrics | Condition */}
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(200px, 1fr) minmax(300px, 1.5fr) minmax(250px, 1fr)', gap: '16px', alignItems: 'stretch' }}>
            
            {/* Identity */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ width: '48px', height: '48px', borderRadius: '12px', border: '1px solid #eaeaea', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fff', overflow: 'hidden' }}>
                <CatalogBankMark bank={bank} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div style={{ fontSize: '16px', fontWeight: 700, color: '#111' }}>{values.name || 'Название вклада'}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ fontSize: '11px', background: '#e6f4e8', color: '#16a34a', padding: '2px 6px', borderRadius: '4px', fontWeight: 600 }}>Вклад</span>
                  {showPremiumBadge && <span style={{ fontSize: '11px', background: isPremiumOnly ? '#be123c' : '#f59e0b', color: '#fff', padding: '2px 6px', borderRadius: '4px', fontWeight: 600 }}>Премиум</span>}
                </div>
                <div style={{ fontSize: '12px', color: '#666', marginTop: '2px' }}>{bank?.shortName ?? bank?.name ?? 'Банк не выбран'}</div>
              </div>
            </div>

            {/* Metrics */}
            <div style={{ display: 'flex', border: '1px solid #eaeaea', borderRadius: '12px', overflow: 'hidden' }}>
              {/* Rate */}
              <div style={{ flex: 1, background: '#eef8f0', padding: '12px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', borderRight: '1px solid #eaeaea' }}>
                <div style={{ fontSize: '12px', color: '#666' }}>Ставка</div>
                <div style={{ fontSize: '24px', fontWeight: 700, color: '#16a34a', lineHeight: 1.2 }}>{rateToDisplay}</div>
                <div style={{ fontSize: '11px', color: '#666' }}>годовых</div>
              </div>
              {/* Term */}
              <div style={{ flex: 1, background: '#f9fafb', padding: '12px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', borderRight: '1px solid #eaeaea' }}>
                <div style={{ fontSize: '12px', color: '#666' }}>Срок</div>
                <div style={{ fontSize: '20px', fontWeight: 700, color: '#111', lineHeight: 1.2 }}>{term}</div>
              </div>
              {/* Income */}
              <div style={{ flex: 1, background: '#f9fafb', padding: '12px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
                <div style={{ fontSize: '12px', color: '#666' }}>Доход</div>
                <div style={{ fontSize: '20px', fontWeight: 700, color: '#111', lineHeight: 1.2 }}>— ₽</div>
              </div>
            </div>

            {/* Condition */}
            <div style={{ background: '#e6fcf0', padding: '16px', borderRadius: '12px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div style={{ background: '#c6f5d6', color: '#16a34a', width: '28px', height: '28px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontWeight: 'bold' }}>✓</div>
              <div style={{ fontSize: '12px', fontWeight: 600, color: '#111', lineHeight: 1.3 }}>
                {conditionText}
              </div>
            </div>

          </div>

          {/* Bottom Row: Features | Actions */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #eaeaea', paddingTop: '16px' }}>
            
            {/* Features */}
            <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{ width: '28px', height: '28px', background: '#f0fdf4', color: '#16a34a', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '14px' }}>📅</div>
                <div>
                  <div style={{ fontSize: '11px', color: '#999' }}>Выплата процентов</div>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: '#111' }}>{paymentFrequencyLabel}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{ width: '28px', height: '28px', background: '#f9fafb', color: '#666', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '14px' }}>↻</div>
                <div>
                  <div style={{ fontSize: '11px', color: '#999' }}>Пополнение</div>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: '#111' }}>{values.replenishmentAvailable ? (values.replenishmentConditionText || 'Да') : 'Нет'}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{ width: '28px', height: '28px', background: '#f9fafb', color: '#666', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '14px' }}>→</div>
                <div>
                  <div style={{ fontSize: '11px', color: '#999' }}>Частичное снятие</div>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: '#111' }}>{values.partialWithdrawalAvailable ? (values.partialWithdrawalConditionText || 'Да') : 'Нет'}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{ width: '28px', height: '28px', background: '#eef8f0', color: '#16a34a', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '14px' }}>🏦</div>
                <div>
                  <div style={{ fontSize: '11px', color: '#999' }}>Минимальная сумма</div>
                  <div style={{ fontSize: '12px', fontWeight: 500, color: '#111' }}>Онлайн <strong>{minAmountOnline}</strong></div>
                  <div style={{ fontSize: '12px', fontWeight: 500, color: '#111' }}>Отделение <strong>{minAmountOffline}</strong></div>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <button type="button" style={{ background: '#16a34a', color: '#fff', border: 'none', padding: '10px 16px', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>Подробнее</button>
              <button type="button" style={{ background: '#fff', color: '#16a34a', border: '1px solid #16a34a', padding: '10px 16px', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
                {values.productLinks?.[0]?.label || 'На сайт банка'}
              </button>
              <button type="button" style={{ background: '#fff', color: '#666', border: '1px solid #eaeaea', width: '38px', height: '38px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>♡</button>
            </div>

          </div>
        </div>
      </section>

      {/* MODAL EXACTLY LIKE SITE */}
      {modalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }} onClick={() => setModalOpen(false)}>
          <div style={{ background: '#fff', borderRadius: '16px', display: 'flex', width: '100%', maxWidth: '900px', height: '85vh', overflow: 'hidden', position: 'relative', fontFamily: 'system-ui, -apple-system, sans-serif' }} onClick={e => e.stopPropagation()}>
            
            {/* Left Sidebar */}
            <div style={{ width: '280px', background: '#f9fafb', borderRight: '1px solid #eaeaea', padding: '24px', display: 'flex', flexDirection: 'column', gap: '24px', overflowY: 'auto' }}>
              
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '40px', height: '40px', borderRadius: '8px', border: '1px solid #eaeaea', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                  <CatalogBankMark bank={bank} />
                </div>
                <div style={{ fontSize: '14px', fontWeight: 600, color: '#111' }}>{bank?.shortName ?? bank?.name ?? 'Банк'}</div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ borderBottom: '1px solid #eaeaea', paddingBottom: '16px' }}>
                  <div style={{ fontSize: '12px', color: '#666', marginBottom: '4px' }}>Ставка</div>
                  <div style={{ fontSize: '24px', fontWeight: 700, color: '#16a34a' }}>{nominalRate}</div>
                </div>
                {values.showEffectiveRate && (
                  <div style={{ borderBottom: '1px solid #eaeaea', paddingBottom: '16px' }}>
                    <div style={{ fontSize: '12px', color: '#666', marginBottom: '4px' }}>Эффективная ставка</div>
                    <div style={{ fontSize: '24px', fontWeight: 700, color: '#111' }}>{effectiveRate}%</div>
                  </div>
                )}
                <div style={{ borderBottom: '1px solid #eaeaea', paddingBottom: '16px' }}>
                  <div style={{ fontSize: '12px', color: '#666', marginBottom: '4px' }}>Срок</div>
                  <div style={{ fontSize: '24px', fontWeight: 700, color: '#111' }}>{term}</div>
                </div>
                <div style={{ borderBottom: '1px solid #eaeaea', paddingBottom: '16px' }}>
                  <div style={{ fontSize: '12px', color: '#666', marginBottom: '4px' }}>Сумма вклада</div>
                  <div style={{ fontSize: '24px', fontWeight: 700, color: '#111' }}>500 000 ₽</div>
                </div>
                <div>
                  <div style={{ fontSize: '12px', color: '#666', marginBottom: '4px' }}>Доход за срок</div>
                  <div style={{ fontSize: '24px', fontWeight: 700, color: '#16a34a' }}>— ₽</div>
                  <div style={{ fontSize: '11px', color: '#999', marginTop: '4px' }}>Расчет ориентировочный</div>
                </div>
              </div>

              <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <button type="button" style={{ background: '#16a34a', color: '#fff', border: 'none', padding: '12px', borderRadius: '8px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '8px' }}>
                  {values.productLinks?.[0]?.label || 'На сайт банка'} →
                </button>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" style={{ flex: 1, background: '#fff', color: '#111', border: '1px solid #eaeaea', padding: '10px', borderRadius: '8px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '16px' }}>🔗</span> Поделиться
                  </button>
                  <button type="button" style={{ width: '42px', background: '#fff', color: '#666', border: '1px solid #eaeaea', borderRadius: '8px', display: 'flex', justifyContent: 'center', alignItems: 'center', cursor: 'pointer' }}>♡</button>
                </div>
              </div>
            </div>

            {/* Right Main Area */}
            <div style={{ flex: 1, padding: '32px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '32px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <h2 style={{ margin: 0, fontSize: '24px', fontWeight: 700, color: '#111' }}>{values.name || 'Название вклада'}</h2>
                <button onClick={() => setModalOpen(false)} style={{ background: 'none', border: 'none', fontSize: '24px', cursor: 'pointer', color: '#666', padding: '4px' }}>×</button>
              </div>

              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 600, margin: '0 0 8px 0' }}>Рассчитайте доход</h3>
                <p style={{ fontSize: '13px', color: '#666', margin: '0 0 24px 0' }}>Выберите сумму, срок и подходящий вариант ставки.</p>
                
                <div style={{ border: '1px solid #eaeaea', borderRadius: '12px', padding: '24px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
                  
                  {/* Step 1 */}
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                      <div style={{ width: '24px', height: '24px', background: '#eef8f0', color: '#16a34a', borderRadius: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 'bold' }}>1</div>
                      <div style={{ fontSize: '14px', fontWeight: 600 }}>Сумма вклада</div>
                    </div>
                    <div style={{ border: '1px solid #eaeaea', borderRadius: '8px', padding: '16px', fontSize: '18px', fontWeight: 600, display: 'flex', justifyContent: 'space-between' }}>
                      <span>500 000</span>
                      <span>₽</span>
                    </div>
                  </div>

                  {/* Step 2 */}
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                      <div style={{ width: '24px', height: '24px', background: '#eef8f0', color: '#16a34a', borderRadius: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 'bold' }}>2</div>
                      <div style={{ fontSize: '14px', fontWeight: 600 }}>Срок вклада</div>
                    </div>
                    <div style={{ border: '1px solid #eaeaea', borderRadius: '8px', overflow: 'hidden', display: 'flex' }}>
                      <div style={{ flex: 1, padding: '16px', textAlign: 'center', borderRight: '1px solid #eaeaea', fontSize: '14px', fontWeight: 600, background: '#16a34a', color: '#fff' }}>{term}</div>
                    </div>
                  </div>

                  {/* Step 3 */}
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
                      <div style={{ width: '24px', height: '24px', background: '#eef8f0', color: '#16a34a', borderRadius: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 'bold' }}>3</div>
                      <div style={{ fontSize: '14px', fontWeight: 600 }}>Вариант ставки</div>
                    </div>
                    <div style={{ border: '1px solid #16a34a', background: '#f0fdf4', borderRadius: '8px', padding: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div style={{ width: '20px', height: '20px', borderRadius: '50%', border: '5px solid #16a34a', background: '#fff' }}></div>
                        <div>
                          <div style={{ fontSize: '14px', fontWeight: 600, color: '#111' }}>{values.conditions.length > 0 ? "С дополнительными условиями" : "Без дополнительных условий"}</div>
                          <div style={{ fontSize: '12px', color: '#666', marginTop: '2px' }}>{conditionText}</div>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '18px', fontWeight: 700, color: '#16a34a' }}>{rateToDisplay}</div>
                        <div style={{ fontSize: '11px', color: '#666' }}>годовых</div>
                      </div>
                    </div>
                  </div>

                  {/* Result */}
                  <div style={{ borderTop: '1px solid #eaeaea', paddingTop: '24px', display: 'flex', gap: '32px' }}>
                    <div>
                      <div style={{ fontSize: '12px', color: '#666', marginBottom: '4px' }}>Ваш доход</div>
                      <div style={{ fontSize: '20px', fontWeight: 700, color: '#16a34a' }}>— ₽</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '12px', color: '#666', marginBottom: '4px' }}>Получите в конце срока</div>
                      <div style={{ fontSize: '20px', fontWeight: 700, color: '#111' }}>— ₽</div>
                    </div>
                  </div>

                </div>
              </div>

              <div>
                <h3 style={{ fontSize: '18px', fontWeight: 600, margin: '0 0 16px 0', borderBottom: '1px solid #eaeaea', paddingBottom: '16px' }}>Условия вклада</h3>
                {values.conditions.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {values.conditions.map((c, i) => (
                      <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <div style={{ fontSize: '14px', fontWeight: 600 }}>{c.title}</div>
                        <div style={{ fontSize: '13px', color: '#666' }}>{c.description}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ fontSize: '14px', color: '#666', margin: 0 }}>Особые условия не предусмотрены.</p>
                )}
              </div>

            </div>
          </div>
        </div>
      )}
    </>
  );
}`;

const startIndex = code.indexOf('function ProductPreview(');
const endIndex = code.indexOf('function ProductStatus(');

if (startIndex !== -1 && endIndex !== -1) {
  code = code.substring(0, startIndex) + newPreview + '\n\n\n' + code.substring(endIndex);
  fs.writeFileSync(file, code);
  console.log('Success');
} else {
  console.log('Could not find bounds');
}
