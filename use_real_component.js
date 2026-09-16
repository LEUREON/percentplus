const fs = require('fs');
const file = '/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx';
let code = fs.readFileSync(file, 'utf8');

const newPreview = `import { DepositOfferCard } from "../../../web/app/components/deposit-offer-card";
import { DepositOfferModals } from "../../../web/app/components/deposit-offer-modals";
import "../../../web/app/bank-ui-components.css";

function ProductPreview({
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

  // Map CRM values to PublicDepositOfferListItem format
  const item: any = {
    publicId: "preview-id",
    bank: {
      name: bank?.name || "Банк не выбран",
      slug: "preview-bank",
      logoUrl: bank?.logoUrl || null,
      rating: "4.5"
    },
    product: {
      name: values.name || "Название вклада",
      productType: "deposit"
    },
    offer: {
      matchedRate: values.showEffectiveRate 
        ? String(bestBand?.effectiveRate || (bestBand ? automaticEffectiveRate(bestBand, values) : '0'))
        : String(bestBand?.nominalRate || '0'),
      matchedTermDays: Number(bestBand?.termToDays || 0),
      premium: values.premiumOnly || values.premium,
      minAmount: values.minAmount || "0",
      branchMinAmount: values.minAmountOffline || values.minAmount || "0",
      openingChannel: "online",
      openingChannels: ["online", "branch"],
      conditions: values.conditions.map(c => ({ title: c.title, description: c.description })),
      specialConditions: values.specialConditions || null,
      minTermDays: Number(bestBand?.termToDays || 0),
      maxTermDays: Number(bestBand?.termToDays || 0),
      currencyCode: "RUB",
      autoRenewalAvailable: values.autoRenewalAvailable,
      autoRenewalConditionText: values.autoRenewalConditionText,
      autoRenewalHasAddl: values.autoRenewalHasAddl,
      capitalizationAvailable: values.capitalizationAvailable,
      capitalizationConditionText: values.capitalizationConditionText,
      capitalizationHasAddl: values.capitalizationHasAddl,
      partialWithdrawalAvailable: values.partialWithdrawalAvailable,
      partialWithdrawalConditionText: values.partialWithdrawalConditionText,
      partialWithdrawalHasAddl: values.partialWithdrawalHasAddl,
      replenishmentAvailable: values.replenishmentAvailable,
      replenishmentConditionText: values.replenishmentConditionText,
      replenishmentHasAddl: values.replenishmentHasAddl,
      interestPaymentFrequency: values.interestPaymentFrequency || 'at_maturity',
      presentation: {
        categoryLabel: "Вклад",
        conditionBorderColor: "",
        conditionIcon: "check",
        conditionLabel: values.conditions.length > 0 ? "Есть условия" : "Дополнительные условия не требуются",
        metrics: [
          { key: "rate", label: values.showEffectiveRate ? "эфф. ставка" : "годовых", borderColor: "" },
          { key: "term", label: "срок", borderColor: "" },
          { key: "income", label: "доход", borderColor: "" }
        ],
        features: [
          { key: "interest_payment", label: "Выплата процентов", icon: "calendar", borderColor: "" },
          { key: "replenishment", label: "Пополнение", icon: "refresh", borderColor: "" },
          { key: "partial_withdrawal", label: "Частичное снятие", icon: "arrow_right", borderColor: "" },
          { key: "minimum_amount", label: "Минимальная сумма", icon: "bank", borderColor: "" }
        ]
      }
    }
  };

  return (
    <>
      {/* We inject required CSS variables for the web components since CRM globals might not have them */}
      <style dangerouslySetInnerHTML={{__html: \`
        .deposits-page-preview {
          --color-surface-page: #ffffff;
          --color-border-subtle: #e1e7f0;
          --color-text-primary: #0a234d;
          --color-text-secondary: #5a6e8a;
          --color-text-tertiary: #94a3b8;
          --color-action-primary: #16a34a;
          --color-action-primary-hover: #15803d;
          --color-success: #169653;
          --color-success-surface: #eef8f0;
          --color-warning: #ffb700;
          --color-warning-surface: #fff8e6;
          --color-error: #e63946;
          --color-error-surface: #fcebeb;
          --radius-3: 6px;
          --radius-4: 8px;
          --radius-6: 12px;
          --font-family-display: system-ui, sans-serif;
          font-family: system-ui, -apple-system, sans-serif;
        }
      \`}} />
      <section className="deposits-page-preview" style={{ marginBottom: '32px' }}>
        <div className="catalog-preview__heading" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 600 }}>Предпросмотр карточки</h3>
          <button type="button" className="secondary-button" onClick={() => setModalOpen(true)}>
            Посмотреть как модальное окно
          </button>
        </div>
        
        <div className="deposits-page" style={{ background: '#fff', borderRadius: '16px', padding: '16px', border: '1px solid #eaeaea' }}>
          <DepositOfferCard amount={500000} featured={false} item={item} />
        </div>
      </section>

      {modalOpen && (
        <div className="deposits-page-preview ui-modal-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px' }} onClick={() => setModalOpen(false)}>
           <div style={{ width: '100%', maxWidth: '900px', maxHeight: '90vh', background: '#fff', borderRadius: '16px', overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
             <DepositOfferModals amount={500000} item={item} />
           </div>
        </div>
      )}
    </>
  );
}`;

const startIndex = code.indexOf('function ProductPreview(');
const endIndex = code.indexOf('function ProductStatus(');

if (startIndex !== -1 && endIndex !== -1) {
  // We need to add the imports at the top of the file
  let codeWithoutPreview = code.substring(0, startIndex) + code.substring(endIndex);
  
  const imports = `import { DepositOfferCard } from "../../../web/app/components/deposit-offer-card";\nimport { DepositOfferModals } from "../../../web/app/components/deposit-offer-modals";\nimport "../../../web/app/bank-ui-components.css";\n`;
  
  if (!code.includes('DepositOfferCard')) {
    code = imports + code.substring(0, startIndex) + newPreview + '\n\n\n' + code.substring(endIndex);
  } else {
    code = code.substring(0, startIndex) + newPreview + '\n\n\n' + code.substring(endIndex);
  }
  
  fs.writeFileSync(file, code);
  console.log('Success');
} else {
  console.log('Could not find bounds');
}
