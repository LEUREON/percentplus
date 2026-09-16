import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/lib/deposit-income.ts', 'r') as f:
    content = f.read()

import re

good_income = """export function calculateNominalIncome({
  amount,
  nominalRate,
  termDays,
  includeCapitalization
}: NominalIncomeInput): number {
  if (
    !Number.isFinite(amount) ||
    !Number.isFinite(nominalRate) ||
    !Number.isFinite(termDays) ||
    amount <= 0 ||
    nominalRate < 0 ||
    termDays <= 0
  ) {
    return 0;
  }

  const p = nominalRate / 100;
  const years = termDays / 365;

  if (includeCapitalization) {
    // Assuming monthly compounding for standard capitalization
    const periodsPerYear = 12;
    const termYield = Math.pow(1 + p / periodsPerYear, periodsPerYear * years) - 1;
    return Math.round(amount * termYield);
  }

  // Simple interest
  return Math.round(amount * p * years);
}"""

content = re.sub(r'export function calculateNominalIncome\(\{[\s\S]*?return Math\.round\(\(amount \* nominalRate \* termDays\) \/ 36_500\);\n\}', good_income, content)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/lib/deposit-income.ts', 'w') as f:
    f.write(content)
