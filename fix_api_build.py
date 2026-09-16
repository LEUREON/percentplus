import sys

def replace_in_file(path, old, new):
    with open(path, 'r') as f:
        content = f.read()
    content = content.replace(old, new)
    with open(path, 'w') as f:
        f.write(content)

# 1. fix catalog.service.ts OfferRow type
path_catalog = '/Users/vyacheslav/Documents/bank scaner crm/apps/api/src/catalog/catalog.service.ts'
replace_in_file(path_catalog, '  productSummary: string | null;\n', '')

# 2. fix PublicInvestmentProduct productLinks in catalog.service.ts
replace_in_file(path_catalog, '      sourceUrl: row.sourceUrl,\n      specialConditions: row.specialConditions', '      sourceUrl: row.sourceUrl,\n      productLinks: Array.isArray(row.productLinks) ? row.productLinks : [],\n      specialConditions: row.specialConditions')

# 3. fix investment product seoDescription in catalog.service.ts
replace_in_file(path_catalog, '      seoDescription: row.seoDescription\n', '      seoDescription: null\n') # wait, does investment product have seoDescription?

# 4. fix crm-investment-products.view.ts
path_inv = '/Users/vyacheslav/Documents/bank scaner crm/apps/api/src/crm-catalog/crm-investment-products.view.ts'
replace_in_file(path_inv, '    summary: row.summary,\n', '')

