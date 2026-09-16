import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-card.tsx', 'r') as f:
    content = f.read()

bad = """  const income = calculateNominalIncome({
    amount,
    nominalRate: item.offer.matchedRate,
    termDays: item.offer.matchedTermDays
  });"""

good = """  const income = calculateNominalIncome({
    amount,
    nominalRate: item.offer.matchedRate,
    termDays: item.offer.matchedTermDays,
    includeCapitalization: item.offer.includeCapitalizationInRate,
    effectiveRate: item.offer.effectiveRate ? Number(item.offer.effectiveRate) : null
  });"""

content = content.replace(bad, good)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-card.tsx', 'w') as f:
    f.write(content)
