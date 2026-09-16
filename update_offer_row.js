const fs = require('fs');
const file = "/Users/vyacheslav/Documents/bank scaner crm/apps/api/src/catalog/catalog.service.ts";
let content = fs.readFileSync(file, 'utf8');

// Add new fields to OfferRow interface
content = content.replace(
/  extraConditions: unknown;\n/g,
`  extraConditions: unknown;
  premium: boolean;
  premiumOnly: boolean;
  showEffectiveRate: boolean;
  minAmountOffline: string | null;
  earlyTerminationText: string | null;
  replenishmentConditionText: string | null;
  partialWithdrawalConditionText: string | null;
  capitalizationConditionText: string | null;
  autoRenewalConditionText: string | null;
  replenishmentHasAddl: boolean;
  partialWithdrawalHasAddl: boolean;
  capitalizationHasAddl: boolean;
  autoRenewalHasAddl: boolean;
  capitalizationInterval: number | null;
  includeCapitalizationInRate: boolean;
  salaryClientsAllowed: boolean;
  pensionersAllowed: boolean;
`
);

// Add new fields to select()
content = content.replace(
/        extraConditions: depositOfferVersions\.extraConditions,\n/g,
`        extraConditions: depositOfferVersions.extraConditions,
        premium: depositOfferVersions.premium,
        premiumOnly: depositOfferVersions.premiumOnly,
        showEffectiveRate: depositOfferVersions.showEffectiveRate,
        minAmountOffline: depositOfferVersions.minAmountOffline,
        earlyTerminationText: depositOfferVersions.earlyTerminationText,
        replenishmentConditionText: depositOfferVersions.replenishmentConditionText,
        partialWithdrawalConditionText: depositOfferVersions.partialWithdrawalConditionText,
        capitalizationConditionText: depositOfferVersions.capitalizationConditionText,
        autoRenewalConditionText: depositOfferVersions.autoRenewalConditionText,
        replenishmentHasAddl: depositOfferVersions.replenishmentHasAddl,
        partialWithdrawalHasAddl: depositOfferVersions.partialWithdrawalHasAddl,
        capitalizationHasAddl: depositOfferVersions.capitalizationHasAddl,
        autoRenewalHasAddl: depositOfferVersions.autoRenewalHasAddl,
        capitalizationInterval: depositOfferVersions.capitalizationInterval,
        includeCapitalizationInRate: depositOfferVersions.includeCapitalizationInRate,
        salaryClientsAllowed: depositOfferVersions.salaryClientsAllowed,
        pensionersAllowed: depositOfferVersions.pensionersAllowed,
`
);

fs.writeFileSync(file, content);
console.log("Updated OfferRow");
