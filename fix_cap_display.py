import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'r') as f:
    content = f.read()

bad_block = """    {
      description: item.offer.capitalizationAvailable
        ? "Начисленные проценты добавляются к сумме вклада."
        : undefined,
      icon: "chart",
      label: "Капитализация",
      tone: item.offer.capitalizationHasAddl ? "warning" : "info",
      value: item.offer.capitalizationAvailable ? (item.offer.capitalizationConditionText || "Предусмотрена") : "Не предусмотрена"
    }"""

good_block = """    {
      description: item.offer.capitalizationAvailable
        ? (item.offer.capitalizationConditionText || "Начисленные проценты добавляются к сумме вклада.")
        : undefined,
      icon: "chart",
      label: "Капитализация",
      tone: item.offer.capitalizationHasAddl ? "warning" : "info",
      value: item.offer.capitalizationAvailable ? "Предусмотрена" : "Не предусмотрена"
    }"""

content = content.replace(bad_block, good_block)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'w') as f:
    f.write(content)
