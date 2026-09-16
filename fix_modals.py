import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'r') as f:
    content = f.read()

bad = """  const income = calculateNominalIncome({
    amount,
    nominalRate: rate,
    termDays: calculationTermDays
  });"""

good = """  const income = calculateNominalIncome({
    amount,
    nominalRate: rate,
    termDays: calculationTermDays,
    includeCapitalization: item.offer.includeCapitalizationInRate,
    effectiveRate: effectiveRate
  });"""

content = content.replace(bad, good)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'w') as f:
    f.write(content)
