import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/packages/contracts/src/deposit-rate.ts', 'r') as f:
    content = f.read()

good_rate = """export function calculateEffectiveDepositRate({
  capitalizationAvailable,
  interestPaymentFrequency,
  nominalRate,
  termDays
}: EffectiveDepositRateInput): number | null {
  const rate = typeof nominalRate === "number" ? nominalRate : Number(nominalRate);

  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    return null;
  }

  if (!capitalizationAvailable) return rate;

  let periods = 1;
  if (interestPaymentFrequency === 'monthly') periods = 12;
  else if (interestPaymentFrequency === 'quarterly') periods = 4;
  else if (interestPaymentFrequency === 'annually') periods = 1;
  else return rate;

  return (Math.pow(1 + rate / 100 / periods, periods) - 1) * 100;
}"""

import re
content = re.sub(r'export function calculateEffectiveDepositRate\(\{[\s\S]*?return \(Math\.pow\(1 \+ termYield, 1 \/ years\) - 1\) \* 100;\n  \}\n  return rate;\n\}', good_rate, content)

# Fallback regex if the first fails due to my previous edits
content = re.sub(r'export function calculateEffectiveDepositRate\(\{[\s\S]*?\}\): number \| null \{[\s\S]*?(?=\nexport function effectiveDepositRateDecimal)', good_rate, content)

with open('/Users/vyacheslav/Documents/bank scaner crm/packages/contracts/src/deposit-rate.ts', 'w') as f:
    f.write(content)
