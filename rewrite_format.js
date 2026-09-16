const fs = require('fs');
const file = '/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx';
let code = fs.readFileSync(file, 'utf8');

code = code.replace(/function formatOpeningAmount[\s\S]*?function openingMethod/m, `function formatOpeningAmount(offer: any): React.ReactNode {
  const normalized = new Set(offer.openingChannels.map((c: string) => c.toLowerCase()));
  const primary = offer.openingChannel.toLowerCase();
  
  const hasOnline = primary === "any" || primary === "online" || primary === "mobile" || normalized.has("online") || normalized.has("mobile");
  const hasBranch = primary === "any" || primary === "branch" || normalized.has("branch");
  
  const onlineMin = hasOnline ? formatCurrency(Number(offer.minAmount), offer.currencyCode) : "Недоступно";
  const branchMin = hasBranch ? formatCurrency(Number(offer.branchMinAmount ?? offer.minAmount), offer.currencyCode) : "Недоступно";

  return (
    <div className="deposit-modal-minimum-values">
      <span className="deposit-modal-minimum-item">
        <span>Онлайн</span>
        <strong>{onlineMin}</strong>
      </span>
      <span className="deposit-modal-minimum-item">
        <span>Отделение</span>
        <strong>{branchMin}</strong>
      </span>
    </div>
  );
}

function openingMethod`);

fs.writeFileSync(file, code);
