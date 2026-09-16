import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/deposits/[publicId]/page.tsx', 'r') as f:
    content = f.read()

bad_line = '<td>{band.conditionGroup ?? rateKindLabel(band.rateKind)}</td>'
good_line = '<td>{band.conditionGroup ? band.conditionGroup.replace("|#|", " — ") : rateKindLabel(band.rateKind)}</td>'

content = content.replace(bad_line, good_line)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/deposits/[publicId]/page.tsx', 'w') as f:
    f.write(content)
