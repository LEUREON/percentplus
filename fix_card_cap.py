import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-card.tsx', 'r') as f:
    content = f.read()

bad = """  const income = calculateNominalIncome({
    amount: calculationAmount,
    nominalRate: rate,
    termDays: selectedTerm
  });"""
good = """  const income = calculateNominalIncome({
    amount: calculationAmount,
    nominalRate: rate,
    termDays: selectedTerm,
    includeCapitalization: item.offer.includeCapitalizationInRate
  });"""
content = content.replace(bad, good)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-card.tsx', 'w') as f:
    f.write(content)
