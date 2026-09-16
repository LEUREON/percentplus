import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/api/src/crm-offers/crm-offers.input.ts', 'r') as f:
    content = f.read()

good_inject = """"autoRenewalConditionText",
    "replenishmentHasAddl",
    "partialWithdrawalHasAddl",
    "capitalizationHasAddl",
    "autoRenewalHasAddl",
    "capitalizationInterval",
    "includeCapitalizationInRate\""""

# Rsplit to only replace the LAST occurrence (which is inside the string array)
parts = content.rsplit('"autoRenewalConditionText"', 1)
new_content = parts[0] + good_inject + parts[1]

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/api/src/crm-offers/crm-offers.input.ts', 'w') as f:
    f.write(new_content)
