import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-card.tsx', 'r') as f:
    content = f.read()

bad_block = """{item.offer.presentation.features.map((feature) =>"""

good_block = """{item.offer.presentation.features.filter(f => ["interest_payment", "replenishment", "partial_withdrawal", "minimum_amount"].includes(f.key)).map((feature) =>"""

content = content.replace(bad_block, good_block)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-card.tsx', 'w') as f:
    f.write(content)
