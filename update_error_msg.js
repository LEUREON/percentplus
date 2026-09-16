const fs = require('fs');
const file = '/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx';
let code = fs.readFileSync(file, 'utf8');

const helperCode = `function rateBandErrorMessage(amount: number, band: PublicRateBand, currencyCode: string): string | null {
  const amountFrom = Number(band.amountFrom);
  const amountTo = band.amountTo === null ? null : Number(band.amountTo);
  if (amount < amountFrom) {
    return \`Минимальная сумма для выбранной ставки — \${formatCurrency(amountFrom, currencyCode)}\`;
  }
  if (amountTo !== null && amount > amountTo) {
    return \`Максимальная сумма для выбранной ставки — \${formatCurrency(amountTo, currencyCode)}\`;
  }
  return null;
}
`;

code = code.replace(
  'function amountFitsRateBand',
  helperCode + '\nfunction amountFitsRateBand'
);

const oldError = `                    {!selectedRateAvailable ? (
                      <p className="deposit-rate-unavailable">
                        Для этой суммы выбранная ставка недоступна. Выберите другой вариант.
                      </p>
                    ) : null}`;

const newError = `                    {!selectedRateAvailable && selectedRateBand ? (
                      <div className="inline-alert" style={{ marginTop: '16px', gridTemplateColumns: '24px minmax(0, 1fr)' }}>
                        <SystemIcon name="warning" size="md" tone="current" />
                        <div>
                          <strong>Ставка недоступна для этой суммы</strong>
                          <span>{rateBandErrorMessage(amount, selectedRateBand, item.offer.currencyCode) || "Выберите другой вариант."}</span>
                        </div>
                      </div>
                    ) : !selectedRateAvailable ? (
                      <div className="inline-alert" style={{ marginTop: '16px', gridTemplateColumns: '24px minmax(0, 1fr)' }}>
                        <SystemIcon name="warning" size="md" tone="current" />
                        <div>
                          <strong>Ставка недоступна</strong>
                          <span>Для этой суммы выбранная ставка недоступна. Выберите другой вариант.</span>
                        </div>
                      </div>
                    ) : null}`;

code = code.replace(oldError, newError);

fs.writeFileSync(file, code);
