const fs = require('fs');
const file = "/Users/vyacheslav/Documents/bank scaner crm/apps/api/src/catalog/catalog.service.ts";
let content = fs.readFileSync(file, 'utf8');

const oldMap = `        specialConditions: row.specialConditions
      },
      product: {`;

const newMap = `        specialConditions: row.specialConditions,
        premium: row.premium,
        premiumOnly: row.premiumOnly,
        minAmountOffline: row.minAmountOffline,
        earlyTerminationText: row.earlyTerminationText,
        replenishmentConditionText: row.replenishmentConditionText,
        partialWithdrawalConditionText: row.partialWithdrawalConditionText,
        capitalizationConditionText: row.capitalizationConditionText,
        autoRenewalConditionText: row.autoRenewalConditionText,
        replenishmentHasAddl: row.replenishmentHasAddl,
        partialWithdrawalHasAddl: row.partialWithdrawalHasAddl,
        capitalizationHasAddl: row.capitalizationHasAddl,
        autoRenewalHasAddl: row.autoRenewalHasAddl,
        capitalizationInterval: row.capitalizationInterval,
        includeCapitalizationInRate: row.includeCapitalizationInRate,
        salaryClientsAllowed: row.salaryClientsAllowed,
        pensionersAllowed: row.pensionersAllowed
      },
      product: {`;

content = content.replace(oldMap, newMap);
fs.writeFileSync(file, content);
console.log("Updated toListItem");
