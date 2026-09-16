import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'r') as f:
    content = f.read()

bad_block = """function rateChoiceTitle(rateKind: string): string {
  return (
    {
      base: "Без дополнительных условий",
      conditional: "Повышенная ставка",
      promotional: "Специальная ставка",
      salary: "Для зарплатных клиентов",
      pensioner: "Для пенсионеров",
      premium: "Для премиум-клиентов"
    }[rateKind] ?? rateKind
  );
}"""

good_block = """function rateChoiceTitle(band: PublicRateBand): string {
  if (band.rateKind === "custom" && band.conditionGroup) {
    return band.conditionGroup.split("|#|")[0] || "Своя ставка";
  }
  return (
    {
      base: "Без дополнительных условий",
      conditional: "Повышенная ставка",
      promotional: "Специальная ставка",
      salary: "Для зарплатных клиентов",
      pensioner: "Для пенсионеров",
      premium: "Для премиум-клиентов"
    }[band.rateKind] ?? band.rateKind
  );
}"""

content = content.replace(bad_block, good_block)
content = content.replace('rateChoiceTitle(band.rateKind)', 'rateChoiceTitle(band)')
content = content.replace('rateChoiceTitle(selectedRateBand.rateKind)', 'rateChoiceTitle(selectedRateBand)')

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'w') as f:
    f.write(content)
