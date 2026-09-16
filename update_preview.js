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

  const featureItems = [
    {
      key: 'replenishment',
      label: 'Пополнение',
      available: values.replenishmentAvailable,
      text: values.replenishmentConditionText || 'Доступно',
      hasAddl: values.replenishmentHasAddl
    },
    {
      key: 'partial_withdrawal',
      label: 'Частичное снятие',
      available: values.partialWithdrawalAvailable,
      text: values.partialWithdrawalConditionText || 'Доступно',
      hasAddl: values.partialWithdrawalHasAddl
    },
    {
      key: 'capitalization',
      label: 'Капитализация',
      available: values.capitalizationAvailable,
      text: values.capitalizationConditionText || 'Каждый месяц',
      hasAddl: values.capitalizationHasAddl
    },
    {
      key: 'auto_renewal',
      label: 'Автопродление',
      available: values.autoRenewalAvailable,
      text: values.autoRenewalConditionText || 'Доступно',
      hasAddl: values.autoRenewalHasAddl
    }
  ];

  const cardContent = (
    <div style={{
      background: isPremiumOnly ? '#fff1f2' : '#fff',
      border: isPremiumOnly ? '1px solid #fda4af' : '1px solid #e5e7eb',
      borderRadius: '16px',
      padding: '24px',
      boxShadow: '0 4px 12px rgba(0, 0, 0, 0.03)',
      display: 'flex',
      flexDirection: 'column',
      gap: '20px',
      width: '100%',
      textAlign: 'left'
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <CatalogBankMark bank={bank} />
          <div>
            <div style={{ fontSize: '18px', fontWeight: 700, color: '#111', lineHeight: 1.2 }}>{values.name || 'Название вклада'}</div>
            <div style={{ fontSize: '13px', color: '#6b7280', marginTop: '4px' }}>{bank?.name || 'Банк не выбран'}</div>
          </div>
        </div>
        {showPremiumBadge && (
          <div style={{ background: isPremiumOnly ? '#be123c' : '#f59e0b', color: '#fff', padding: '4px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
            Премиум
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: '32px', paddingBottom: '20px', borderBottom: '1px solid #e5e7eb' }}>
        <div>
          <div style={{ fontSize: '28px', fontWeight: 800, color: isPremiumOnly ? '#be123c' : '#16a34a', lineHeight: 1 }}>
            {values.showEffectiveRate 
              ? (bestBand?.effectiveRate || (bestBand ? automaticEffectiveRate(bestBand, values) : '—')) + '%' 
              : (bestBand?.nominalRate ? \`\${formatRate(bestBand.nominalRate)}%\` : '—')}
          </div>
          <div style={{ fontSize: '13px', color: '#6b7280', marginTop: '6px' }}>
            {values.showEffectiveRate ? 'эфф. ставка' : 'годовых'}
          </div>
        </div>
        <div>
          <div style={{ fontSize: '28px', fontWeight: 800, color: '#111', lineHeight: 1 }}>
            {bestBand?.termToDays || '—'} дн.
          </div>
          <div style={{ fontSize: '13px', color: '#6b7280', marginTop: '6px' }}>срок</div>
        </div>
        {!values.showEffectiveRate && bestBand && (
          <div>
            <div style={{ fontSize: '28px', fontWeight: 800, color: '#111', lineHeight: 1 }}>
              {formatRate(bestBand.nominalRate)}%
            </div>
            <div style={{ fontSize: '13px', color: '#6b7280', marginTop: '6px' }}>базовая</div>
          </div>
        )}
      </div>

      <div style={{ background: isPremiumOnly ? 'rgba(255,255,255,0.6)' : '#f9fafb', padding: '16px', borderRadius: '12px', border: '1px solid #e5e7eb', display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
        <div style={{ color: '#16a34a', fontSize: '16px', marginTop: '2px' }}>✓</div>
        <div>
          <div style={{ fontSize: '14px', fontWeight: 700, color: '#111' }}>{values.conditions.length > 0 ? "Есть условия" : "Дополнительные условия не требуются"}</div>
          <div style={{ fontSize: '13px', color: '#4b5563', marginTop: '4px', lineHeight: 1.4 }}>
            {values.conditions.map(c => c.title).filter(Boolean).join('; ') ||
             values.rateBands.find(b => b.rateKind !== 'base')?.conditionGroup || ''}
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px 24px' }}>
        {featureItems.map(f => (
          <div key={f.key} style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
            <div style={{ 
              fontSize: '14px', fontWeight: 700,
              color: !f.available ? '#ef4444' : f.hasAddl ? '#f59e0b' : '#16a34a',
              background: !f.available ? '#fef2f2' : f.hasAddl ? '#fffbeb' : '#f0fdf4',
              width: '28px', height: '28px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
            }}>
              {!f.available ? '✕' : f.hasAddl ? '!' : '✓'}
            </div>
            <div>
              <div style={{ fontSize: '13px', color: '#6b7280', marginBottom: '2px' }}>{f.label}</div>
              <div style={{ fontSize: '14px', fontWeight: 600, color: '#111' }}>{f.available ? f.text : 'Недоступно'}</div>
            </div>
          </div>
        ))}
      </div>

      {values.productLinks && values.productLinks.length > 0 && (
        <div style={{ marginTop: '4px' }}>
          <button type="button" className="primary-button" style={{ width: '100%', borderRadius: '10px', cursor: 'default', height: '48px', fontSize: '15px', fontWeight: 600 }}>
            {values.productLinks[0].label || 'На страницу банка'}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      <section className="catalog-preview-card-wrap" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div className="catalog-preview__heading" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h3 style={{ margin: 0 }}>Предпросмотр карточки</h3>
          <button type="button" className="secondary-button" onClick={() => setModalOpen(true)}>
            Посмотреть как модальное окно
          </button>
        </div>
        
        {cardContent}

      </section>

      {modalOpen && (
        <div
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.55)', zIndex: 9999,
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px'
          }}
          onClick={() => setModalOpen(false)}
        >
          <div style={{ maxWidth: '640px', width: '100%', maxHeight: '95vh', overflowY: 'auto', position: 'relative' }} onClick={e => e.stopPropagation()}>
            <button 
              onClick={() => setModalOpen(false)} 
              style={{ position: 'absolute', right: '16px', top: '16px', background: 'none', border: 'none', fontSize: '24px', cursor: 'pointer', color: '#6b7280', zIndex: 10 }}
            >
              ×
            </button>
            {cardContent}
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
