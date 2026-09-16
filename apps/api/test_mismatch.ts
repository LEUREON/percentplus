const nominal = 15;
const esv181 = (Math.pow(1 + (nominal / 100) * (181 / 365), 365 / 181) - 1) * 100;
const yield91 = Math.pow(1 + esv181 / 100, 91 / 365) - 1;
const income91 = 500000 * yield91;
const exactSimpleIncome91 = 500000 * 0.15 * 91 / 365;
console.log("ESV 181:", esv181);
console.log("Inverted Income 91:", income91);
console.log("Exact Simple 91:", exactSimpleIncome91);
