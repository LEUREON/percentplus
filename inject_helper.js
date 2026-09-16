const fs = require('fs');
const file = '/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx';
let code = fs.readFileSync(file, 'utf8');

const helper = `function formatOpeningAmount(offer: PublicDepositOfferDetails["offer"]): string {
  const normalized = new Set(offer.openingChannels.map(c => c.toLowerCase()));
  const primary = offer.openingChannel.toLowerCase();
  
  const hasOnline = primary === "any" || primary === "online" || primary === "mobile" || normalized.has("online") || normalized.has("mobile");
  const hasBranch = primary === "any" || primary === "branch" || normalized.has("branch");
  
  const onlineMin = formatCurrency(Number(offer.minAmount), offer.currencyCode);
  const branchMin = formatCurrency(Number(offer.branchMinAmount ?? offer.minAmount), offer.currencyCode);

  if (hasOnline && hasBranch) {
    if (onlineMin === branchMin) {
      return \`от \${onlineMin}\`;
    }
    return \`Онлайн от \${onlineMin}, в отделении от \${branchMin}\`;
  }
  if (hasOnline) {
    return \`от \${onlineMin}\`;
  }
  if (hasBranch) {
    return \`от \${branchMin}\`;
  }
  return \`от \${onlineMin}\`;
}
`;

code = code.replace(
  'function openingMethod(primary: string, channels: string[]): string {',
  helper + '\nfunction openingMethod(primary: string, channels: string[]): string {'
);

fs.writeFileSync(file, code);
