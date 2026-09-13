export function formatCurrency(value: number | string, currencyCode: string): string {
  return new Intl.NumberFormat("ru-RU", {
    currency: currencyCode,
    currencyDisplay: "narrowSymbol",
    maximumFractionDigits: 0,
    style: "currency"
  }).format(Number(value));
}
