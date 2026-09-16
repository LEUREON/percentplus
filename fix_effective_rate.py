import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/packages/contracts/src/deposit-rate.ts', 'r') as f:
    content = f.read()

bad_math = """  if (!capitalizationAvailable || periods === undefined) return rate * years;

  const totalPeriods = periods * years;
  const completedPeriods = Math.floor(totalPeriods + Number.EPSILON);
  const partialPeriod = totalPeriods - completedPeriods;
  const periodRate = rate / 100 / periods;
  const capitalizedYield = Math.pow(1 + periodRate, completedPeriods);
  const partialPeriodYield = 1 + periodRate * partialPeriod;

  return (capitalizedYield * partialPeriodYield - 1) * 100;"""

good_math = """  if (!capitalizationAvailable || periods === undefined) return rate;

  const totalPeriods = periods * years;
  const completedPeriods = Math.floor(totalPeriods + Number.EPSILON);
  const partialPeriod = totalPeriods - completedPeriods;
  const periodRate = rate / 100 / periods;
  const capitalizedYield = Math.pow(1 + periodRate, completedPeriods);
  const partialPeriodYield = 1 + periodRate * partialPeriod;
  const termYield = capitalizedYield * partialPeriodYield - 1;

  if (years > 0) {
    return (Math.pow(1 + termYield, 1 / years) - 1) * 100;
  }
  return rate;"""

content = content.replace(bad_math, good_math)

with open('/Users/vyacheslav/Documents/bank scaner crm/packages/contracts/src/deposit-rate.ts', 'w') as f:
    f.write(content)
