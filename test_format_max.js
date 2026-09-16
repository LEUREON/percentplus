function formatMaxAmount(offer) {
  const kinds = {
    base: "Базовая",
    premium: "Премиум",
    salary: "Зарплатная",
    pension: "Пенсионная",
    new_client: "Для новых клиентов"
  };

  const maxByKind = {};
  for (const rate of offer.rates) {
    const kind = kinds[rate.rateKind] || "Базовая";
    if (!maxByKind[kind]) {
      maxByKind[kind] = { amountTo: rate.amountTo, hasNull: rate.amountTo === null };
    } else {
      if (rate.amountTo === null) {
        maxByKind[kind].hasNull = true;
      } else if (!maxByKind[kind].hasNull && maxByKind[kind].amountTo !== null) {
        if (Number(rate.amountTo) > Number(maxByKind[kind].amountTo)) {
          maxByKind[kind].amountTo = rate.amountTo;
        }
      }
    }
  }

  const items = Object.entries(maxByKind).map(([kind, data]) => {
    const val = data.hasNull ? "Без ограничений" : `до ${data.amountTo} ₽`; // Add formatCurrency
    return `${kind}: ${val}`;
  });

  return items;
}
