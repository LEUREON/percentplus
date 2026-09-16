import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'r') as f:
    content = f.read()

bad_line = 'const kindName = rate.rateKind === "custom" ? (rate.conditionGroup || "Свой вариант") : (kinds[rate.rateKind] || "Базовая");'
good_line = 'const kindName = rate.rateKind === "custom" ? (rate.conditionGroup ? rate.conditionGroup.split("|#|")[0] : "Свой вариант") : (kinds[rate.rateKind] || "Базовая");'

content = content.replace(bad_line, good_line)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'w') as f:
    f.write(content)
