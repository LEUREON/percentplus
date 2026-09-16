import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'r') as f:
    content = f.read()

bad_func = """function earlyTermination(value: string): string {
  return (
    {
      custom: "Особые условия",
      demand_rate: "По ставке до востребования",
      preferential: "Льготное расторжение",
      special_conditions: "На специальных условиях"
    }[value] ?? "Не предусмотрено"
  );
}"""

good_func = """function earlyTermination(value: string, rate?: string | null): string {
  const baseText = (
    {
      custom: "Особые условия",
      demand_rate: "По ставке до востребования",
      preferential: "Льготное расторжение",
      special_conditions: "На специальных условиях"
    }[value] ?? "Не предусмотрено"
  );
  if (rate && value !== "not_allowed") {
    return `${baseText} (${Number(rate)}%)`;
  }
  return baseText;
}"""

content = content.replace(bad_func, good_func)

bad_usage = "value: earlyTermination(item.offer.earlyTerminationRule)"
good_usage = "value: earlyTermination(item.offer.earlyTerminationRule, item.offer.earlyTerminationRate)"
content = content.replace(bad_usage, good_usage)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'w') as f:
    f.write(content)
