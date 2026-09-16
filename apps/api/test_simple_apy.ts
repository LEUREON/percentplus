function simpleApy(nominal: number, freq: string, cap: boolean) {
  if (!cap) return nominal;
  let periods = 1;
  if (freq === 'monthly') periods = 12;
  else if (freq === 'quarterly') periods = 4;
  else if (freq === 'daily') periods = 365;
  else return nominal;
  
  return (Math.pow(1 + nominal / 100 / periods, periods) - 1) * 100;
}
console.log(simpleApy(15, 'monthly', true));
