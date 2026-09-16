import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/api/src/catalog/catalog.service.ts', 'r') as f:
    content = f.read()

# 1. Add to DepositVersionRecord
content = content.replace(
    '  sourceUrl: string | null;\n',
    '  sourceUrl: string | null;\n  productLinks: unknown;\n'
)

# 2. Add to the SELECT query
content = content.replace(
    '        sourceUrl: depositOfferVersions.sourceUrl,\n',
    '        sourceUrl: depositOfferVersions.sourceUrl,\n        productLinks: depositOfferVersions.productLinks,\n'
)

# 3. Add to the mapping in `buildDepositOfferListItems`
bad_map = '        sourceUrl: requirePublishedString(row.sourceUrl, "source_url"),'
good_map = '        sourceUrl: requirePublishedString(row.sourceUrl, "source_url"),\n        productLinks: Array.isArray(row.productLinks) ? row.productLinks : [],'
content = content.replace(bad_map, good_map)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/api/src/catalog/catalog.service.ts', 'w') as f:
    f.write(content)
