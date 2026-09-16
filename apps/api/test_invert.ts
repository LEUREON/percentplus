const amount = 500000;
const nominal = 15;
const termDays = 181;
const years = termDays / 365;

// Simple yield
const simpleYield = (nominal / 100) * years;
const simpleIncome = amount * simpleYield;

// Simple ESV
const simpleEsv = (Math.pow(1 + simpleYield, 1 / years) - 1) * 100;

// Invert
const invertedYield = Math.pow(1 + simpleEsv / 100, years) - 1;
const invertedIncome = amount * invertedYield;

console.log("Simple Income:", simpleIncome);
console.log("Inverted Income:", invertedIncome);
