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
    { key: 'replenishment', label: 'Пополнение', available: values.replenishmentAvailable, text: values.replenishmentConditionText || 'Доступно', hasAddl: values.replenishmentHasAddl },
    { key: 'partial_withdrawal', label: 'Частичное снятие', available: values.partialWithdrawalAvailable, text: values.partialWithdrawalConditionText || 'Доступно', hasAddl: values.partialWithdrawalHasAddl },
    { key: 'capitalization', label: 'Капитализация', available: values.capitalizationAvailable, text: values.capitalizationConditionText || 'Каждый месяц', hasAddl: values.capitalizationHasAddl },
    { key: 'auto_renewal', label: 'Автопродление', available: values.autoRenewalAvailable, text: values.autoRenewalConditionText || 'Доступно', hasAddl: values.autoRenewalHasAddl }
  ];

  const cardContent = (
    <div className={\`catalog-preview-card deposit-offer-card\${isPremiumOnly ? ' deposit-card--premium' : ''}\`}>
      <div className="catalog-preview-card__identity">
        <CatalogBankMark bank={bank} />
        <span>
          <small>{bank?.shortName ?? bank?.name ?? 'Банк не выбран'}</small>
          <strong>{values.name || 'Название вклада'}</strong>
        </span>
        {showPremiumBadge && <span className="deposit-premium-badge" style={{ marginLeft: 'auto', background: isPremiumOnly ? '#be123c' : '#f59e0b', color: '#fff', padding: '2px 6px', borderRadius: '4px', fontSize: '10px', fontWeight: 'bold' }}>Премиум</span>}
      </div>
      <div className="catalog-preview-card__terms" style={{ gridTemplateColumns: values.showEffectiveRate ? '1fr 1fr 1fr' : '1fr 1fr' }}>
        <span>
          <strong>
            {values.showEffectiveRate 
              ? (bestBand?.effectiveRate || (bestBand ? automaticEffectiveRate(bestBand, values) : '—')) + '%' 
              : (bestBand?.nominalRate ? \`\${formatRate(bestBand.nominalRate)}%\` : '—')}
          </strong>
          <small>{values.showEffectiveRate ? 'эфф. ставка' : 'годовых'}</small>
        </span>
        <span>
          <strong>{bestBand?.termToDays || '—'} дн.</strong>
          <small>срок</small>
        </span>
        {!values.showEffectiveRate && bestBand && (
           <span style={{ display: 'none' }}></span>
        )}
      </div>
      <div className="catalog-preview-card__condition">
        {values.conditions.map(c => c.title).filter(Boolean).join('; ') ||
          values.rateBands.find(b => b.rateKind !== 'base')?.conditionGroup ||
          'Дополнительные условия не требуются'}
      </div>
      <div className="catalog-preview-features" style={{ marginTop: '12px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
        {featureItems.map(f => (
          <div key={f.key} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px' }}>
            <span style={{ color: !f.available ? '#ef4444' : f.hasAddl ? '#f59e0b' : '#16a34a', fontWeight: 'bold' }}>
              {!f.available ? '✕' : f.hasAddl ? '!' : '✓'}
            </span>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ color: '#6b7280' }}>{f.label}</span>
              <strong>{f.available ? f.text : 'Недоступно'}</strong>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <>
      <section className={\`catalog-preview catalog-preview--wide\${isPremiumOnly ? ' is-premium' : ''}\`}>
        <div className="catalog-preview__heading">
          <h3>Краткий предпросмотр</h3>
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
          <div style={{ maxWidth: '400px', width: '100%', maxHeight: '95vh', overflowY: 'auto', position: 'relative', background: '#fff', padding: '16px', borderRadius: '12px' }} onClick={e => e.stopPropagation()}>
            <button 
              onClick={() => setModalOpen(false)} 
              style={{ position: 'absolute', right: '16px', top: '16px', background: 'none', border: 'none', fontSize: '24px', cursor: 'pointer', color: '#6b7280', zIndex: 10 }}
            >
              ×
            </button>
            <h3 style={{ marginTop: 0, marginBottom: '16px' }}>Модальное окно</h3>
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
