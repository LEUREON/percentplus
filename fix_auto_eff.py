import sys
import re

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

bad = "capitalizationAvailable: values.capitalizationAvailable,"
good = "capitalizationAvailable: values.capitalizationAvailable && values.includeCapitalizationInRate,"

# Only replace the one inside automaticEffectiveRate
def replacer(match):
    return match.group(0).replace(bad, good)

content = re.sub(r'function automaticEffectiveRate[\s\S]*?effectiveDepositRateDecimal\(\{[\s\S]*?\}\)', replacer, content)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)

