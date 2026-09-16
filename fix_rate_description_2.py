import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'r') as f:
    content = f.read()

bad_block = """function rateChoiceDescription(band: PublicRateBand): string {
  if (band.rateKind === "base") {
    return "Подходит, если не хотите выполнять дополнительные требования.";
  }
  if (band.rateKind === "conditional") {
    return "Нужно выполнить условия банка. Они перечислены ниже.";
  }
  if (band.rateKind === "salary") {
    return "Специальная ставка для зарплатных клиентов.";
  }
  if (band.rateKind === "pensioner") {
    return "Специальная ставка для пенсионеров.";
  }
  if (band.rateKind === "premium") {
    return "Специальная ставка для премиум-клиентов.";
  }
  return rateConditionLabel(band);
}"""

good_block = """function rateChoiceDescription(band: PublicRateBand): string {
  if (band.conditionGroup?.trim()) return band.conditionGroup;
  
  if (band.rateKind === "base") {
    return "Подходит, если не хотите выполнять дополнительные требования.";
  }
  if (band.rateKind === "conditional") {
    return "Нужно выполнить условия банка. Они перечислены ниже.";
  }
  if (band.rateKind === "salary") {
    return "Специальная ставка для зарплатных клиентов.";
  }
  if (band.rateKind === "pensioner") {
    return "Специальная ставка для пенсионеров.";
  }
  if (band.rateKind === "premium") {
    return "Специальная ставка для премиум-клиентов.";
  }
  return rateConditionLabel(band);
}"""

content = content.replace(bad_block, good_block)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'w') as f:
    f.write(content)
