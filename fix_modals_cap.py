import sys
import re

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'r') as f:
    content = f.read()

content = content.replace('includeCapitalization: item.offer.includeCapitalizationInRate,', 'includeCapitalization: item.offer.capitalizationAvailable && item.offer.includeCapitalizationInRate,')

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'w') as f:
    f.write(content)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-card.tsx', 'r') as f:
    content2 = f.read()

content2 = content2.replace('includeCapitalization: item.offer.includeCapitalizationInRate', 'includeCapitalization: item.offer.capitalizationAvailable && item.offer.includeCapitalizationInRate')

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-card.tsx', 'w') as f:
    f.write(content2)

