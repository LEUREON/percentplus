import { effectiveDepositRateDecimal } from "@bank-scanner/contracts/deposit-rate";

console.log(effectiveDepositRateDecimal({
  capitalizationAvailable: true,
  interestPaymentFrequency: 'monthly',
  nominalRate: 15,
  termDays: 181
}));

console.log(effectiveDepositRateDecimal({
  capitalizationAvailable: true,
  interestPaymentFrequency: 'at_maturity',
  nominalRate: 15,
  termDays: 181
}));
