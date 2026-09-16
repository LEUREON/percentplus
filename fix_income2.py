import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/lib/deposit-income.ts', 'r') as f:
    content = f.read()

bad = """  if (includeCapitalization && effectiveRate) {
    const years = termDays / 365;
    const apy = effectiveRate / 100;
    const termYield = Math.pow(1 + apy, years) - 1;
    return Math.round(amount * termYield);
  }"""

good = """  if (includeCapitalization) {
    // Exact compound interest over the term using nominal rate (assuming monthly for simplicity)
    const years = termDays / 365;
    // We approximate capitalization by compounding monthly
    const periods = 12;
    const termYield = Math.pow(1 + nominalRate / 100 / periods, periods * years) - 1;
    return Math.round(amount * termYield);
  }"""

content = content.replace(bad, good)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/lib/deposit-income.ts', 'w') as f:
    f.write(content)
