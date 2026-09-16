import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/packages/contracts/src/catalog.ts', 'r') as f:
    content = f.read()

content = content.replace('    productLinks: { label: string; url: string; isPrimary: boolean; }[];\n', '')
# also remove from catalog.service.ts
with open('/Users/vyacheslav/Documents/bank scaner crm/apps/api/src/catalog/catalog.service.ts', 'r') as f:
    api = f.read()

api = api.replace('      productLinks: Array.isArray(row.productLinks) ? row.productLinks : [],\n', '')

with open('/Users/vyacheslav/Documents/bank scaner crm/packages/contracts/src/catalog.ts', 'w') as f:
    f.write(content)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/api/src/catalog/catalog.service.ts', 'w') as f:
    f.write(api)
