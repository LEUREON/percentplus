import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'r') as f:
    content = f.read()

bad_block = """    {
      description: editorial?.autoRenewalNote,
      icon: "refresh",
      label: "Автопродление",
      tone: "info",
      value: item.offer.autoRenewalAvailable ? "Доступно" : "Не предусмотрено"
    },"""

good_block = """    {
      description: editorial?.autoRenewalNote,
      icon: "refresh",
      label: "Автопродление",
      tone: item.offer.autoRenewalHasAddl ? "warning" : "info",
      value: item.offer.autoRenewalAvailable ? (item.offer.autoRenewalConditionText || "Доступно") : "Не предусмотрено"
    },"""

content = content.replace(bad_block, good_block)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'w') as f:
    f.write(content)
