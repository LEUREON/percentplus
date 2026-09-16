function calcEsv(nominal: number, termDays: number, cap: boolean, freq: string) {
  const p = nominal / 100;
  let termYield = 0;
  
  if (!cap || freq === 'at_maturity') {
    // Simple interest
    termYield = p * (termDays / 365);
  } else {
    // Compound interest
    let periodsPerYear = 12;
    if (freq === 'quarterly') periodsPerYear = 4;
    if (freq === 'annually') periodsPerYear = 1;
    
    // We can approximate the number of periods in the term
    const termPeriods = termDays / (365 / periodsPerYear);
    termYield = Math.pow(1 + p / periodsPerYear, termPeriods) - 1;
  }
  
  // Annualize the yield based on the term
  const years = termDays / 365;
  if (years <= 0) return nominal;
  
  const esv = (Math.pow(1 + termYield, 1 / years) - 1) * 100;
  return esv;
}

console.log("No cap, 3 months (91 days), 12%:", calcEsv(12, 91, false, 'at_maturity'));
console.log("No cap, 6 months (181 days), 15%:", calcEsv(15, 181, false, 'at_maturity'));
console.log("Cap monthly, 6 months, 15%:", calcEsv(15, 181, true, 'monthly'));
