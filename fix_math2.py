import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/packages/contracts/src/deposit-rate.ts', 'r') as f:
    content = f.read()

bad = """  let periods = 1;
  if (interestPaymentFrequency === 'monthly') periods = 12;
  else if (interestPaymentFrequency === 'quarterly') periods = 4;
  else if (interestPaymentFrequency === 'annually') periods = 1;
  else return rate;"""

good = """  let periods = 1;
  if (interestPaymentFrequency === 'monthly' || interestPaymentFrequency === 'at_maturity') periods = 12;
  else if (interestPaymentFrequency === 'quarterly') periods = 4;
  else if (interestPaymentFrequency === 'annually') periods = 1;
  else return rate;"""

content = content.replace(bad, good)

with open('/Users/vyacheslav/Documents/bank scaner crm/packages/contracts/src/deposit-rate.ts', 'w') as f:
    f.write(content)
