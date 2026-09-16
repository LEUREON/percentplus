const fs = require('fs');
const file = '/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx';
let code = fs.readFileSync(file, 'utf8');

const formatMaxAmountCode = `
function formatMaxAmount(offer: any): React.ReactNode {
  const kinds: Record<string, string> = {
    base: "Базовая",
    premium: "Премиум",
    salary: "Зарплатная",
    pension: "Пенсионная",
    new_client: "Новый клиент"
  };

  const maxByKind = new Map<string, { hasNull: boolean; max: number }>();
  for (const rate of (offer.rates || [])) {
    const kindName = kinds[rate.rateKind] || "Базовая";
    const current = maxByKind.get(kindName) || { hasNull: false, max: 0 };
    if (rate.amountTo === null) {
      current.hasNull = true;
    } else {
      const val = Number(rate.amountTo);
      if (val > current.max) {
        current.max = val;
      }
    }
    maxByKind.set(kindName, current);
  }

  return (
    <span style={{ display: "flex", flexDirection: "column", gap: "6px", fontWeight: "normal", marginTop: "4px" }}>
      {Array.from(maxByKind.entries()).map(([kind, data], i) => (
        <span key={i} style={{ fontSize: "14px" }}>
          {kind}: <strong style={{ fontWeight: 600 }}>{data.hasNull ? "Без ограничений" : \`до \${formatCurrency(data.max, offer.currencyCode)}\`}</strong>
        </span>
      ))}
    </span>
  );
}
`;

code = code.replace(
  'function formatOpeningAmount',
  formatMaxAmountCode + '\nfunction formatOpeningAmount'
);

const oldOpeningItems = `  const openingItems: DetailItem[] = [
    {
      description: editorial?.opening.note,
      icon: "bank",
      label: "Где открыть",
      tone: "info",
      value: openingMethod(item.offer.openingChannel, item.offer.openingChannels)
    },
    {
      description: null,
      icon: "wallet",
      label: "Минимальная сумма открытия",
      tone: "info",
      value: formatOpeningAmount(item.offer)
    },
    {
      description: editorial?.eligibilityNote,
      icon: "user",
      label: "Кому доступно",
      tone: "info",
      value: deposit?.offer.residentOnly ? "Резидентам РФ" : "Без ограничения резидентства"
    }
  ];`;

const newOpeningItems = `  const openingItems: DetailItem[] = [
    {
      description: editorial?.opening.note,
      icon: "bank",
      label: "Где открыть",
      tone: "info",
      value: openingMethod(item.offer.openingChannel, item.offer.openingChannels)
    },
    {
      description: editorial?.eligibilityNote,
      icon: "user",
      label: "Кому доступно",
      tone: "info",
      value: deposit?.offer.residentOnly ? "Резидентам РФ" : "Без ограничения резидентства"
    },
    {
      description: null,
      icon: "wallet",
      label: "Минимальная сумма открытия",
      tone: "info",
      value: formatOpeningAmount(item.offer)
    },
    {
      description: null,
      icon: "wallet",
      label: "Максимальная сумма открытия",
      tone: "info",
      value: formatMaxAmount(item.offer)
    }
  ];`;

code = code.replace(oldOpeningItems, newOpeningItems);

fs.writeFileSync(file, code);
