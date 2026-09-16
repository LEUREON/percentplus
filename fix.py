import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/api/src/crm-offers/crm-offers.input.ts', 'r') as f:
    content = f.read()

bad_str = """minAmountOffline: optionalDecimal(body, "minAmountOffline",
    "capitalizationConditionText",
    "autoRenewalConditionText",
    "replenishmentHasAddl",
    "partialWithdrawalHasAddl",
    "capitalizationHasAddl",
    "autoRenewalHasAddl",
    "capitalizationInterval",
    "includeCapitalizationInRate", amountPattern),"""

good_str = 'minAmountOffline: optionalDecimal(body, "minAmountOffline", amountPattern),'

content = content.replace(bad_str, good_str)

good_inject = """"autoRenewalConditionText",
    "replenishmentHasAddl",
    "partialWithdrawalHasAddl",
    "capitalizationHasAddl",
    "autoRenewalHasAddl",
    "capitalizationInterval",
    "includeCapitalizationInRate\""""

content = content.replace('"autoRenewalConditionText"', good_inject)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/api/src/crm-offers/crm-offers.input.ts', 'w') as f:
    f.write(content)
