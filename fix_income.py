import sys
import re

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/lib/deposit-income.ts', 'r') as f:
    content = f.read()

bad_interface = """export interface NominalIncomeInput {
  amount: number;
  nominalRate: number;
  termDays: number;
}"""

good_interface = """export interface NominalIncomeInput {
  amount: number;
  nominalRate: number;
  termDays: number;
  includeCapitalization?: boolean;
  effectiveRate?: number | null;
}"""

content = content.replace(bad_interface, good_interface)

bad_func = """export function calculateNominalIncome({
  amount,
  nominalRate,
  termDays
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

  return Math.round((amount * nominalRate * termDays) / 36_500);
}"""

good_func = """export function calculateNominalIncome({
  amount,
  nominalRate,
  termDays,
  includeCapitalization,
  effectiveRate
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

  if (includeCapitalization && effectiveRate) {
    return Math.round((amount * effectiveRate * termDays) / 36_500);
  }

  return Math.round((amount * nominalRate * termDays) / 36_500);
}"""

content = content.replace(bad_func, good_func)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/lib/deposit-income.ts', 'w') as f:
    f.write(content)
