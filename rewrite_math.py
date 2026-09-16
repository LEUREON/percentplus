import sys
import re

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
  
  const years = termDays / 365;
  if (years <= 0) return rate;

  const p = rate / 100;
  let termYield = 0;

  if (!capitalizationAvailable) {
    // Simple interest over the exact term
    termYield = p * years;
  } else {
    // Compound interest
    let periodsPerYear = 12; // Default to monthly compounding
    if (interestPaymentFrequency === 'quarterly') periodsPerYear = 4;
    else if (interestPaymentFrequency === 'annually') periodsPerYear = 1;
    
    // Calculate the exact compound yield over the term
    termYield = Math.pow(1 + p / periodsPerYear, periodsPerYear * years) - 1;
  }

  // Annualize the term yield to get the standard Effective Rate (ЕСВ/ПСК)
  const esv = (Math.pow(1 + termYield, 1 / years) - 1) * 100;
  return esv;
}"""

content = re.sub(r'export function calculateEffectiveDepositRate\(\{[\s\S]*?\}\): number \| null \{[\s\S]*?(?=\nexport function effectiveDepositRateDecimal)', good_rate, content)

with open('/Users/vyacheslav/Documents/bank scaner crm/packages/contracts/src/deposit-rate.ts', 'w') as f:
    f.write(content)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/lib/deposit-income.ts', 'r') as f:
    content2 = f.read()

# Replace calculateNominalIncome logic to always invert the ESV if we have an effective rate
bad_income = """  if (includeCapitalization) {
    // Exact compound interest over the term using nominal rate (assuming monthly for simplicity)
    const years = termDays / 365;
    // We approximate capitalization by compounding monthly
    const periods = 12;
    const termYield = Math.pow(1 + nominalRate / 100 / periods, periods * years) - 1;
    return Math.round(amount * termYield);
  }"""

# Actually I'll just write a regex to replace the if block
good_income = """  if (effectiveRate && effectiveRate > 0) {
    const years = termDays / 365;
    const esv = effectiveRate / 100;
    // Invert the standard ESV formula to get the exact term yield, 
    // which automatically handles both simple and compound interest cases flawlessly.
    const termYield = Math.pow(1 + esv, years) - 1;
    return Math.round(amount * termYield);
  }"""

content2 = re.sub(r'  if \(includeCapitalization(?:InRate)?(?:[\s\S]*?return Math.round\(amount \* termYield\);\n  \})', good_income, content2)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/lib/deposit-income.ts', 'w') as f:
    f.write(content2)
