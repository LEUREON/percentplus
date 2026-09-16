const rate = 12;
const termDays = 91;
const capitalizationAvailable = false;

const years = termDays / 365;
const p = rate / 100;
let termYield = p * years;

const esv = (Math.pow(1 + termYield, 1 / years) - 1) * 100;

console.log("ESV:", esv);
console.log("Formatted:", esv.toFixed(4));
