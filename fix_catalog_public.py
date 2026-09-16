import sys

def replace_in_file(path, old, new):
    with open(path, 'r') as f:
        content = f.read()
    content = content.replace(old, new)
    with open(path, 'w') as f:
        f.write(content)

path = '/Users/vyacheslav/Documents/bank scaner crm/apps/api/src/catalog/catalog.service.ts'

replace_in_file(path, '        summary: depositProducts.summary\n', '        seoDescription: depositProducts.seoDescription\n')
replace_in_file(path, '      slug: product.slug,\n      summary: product.summary', '      slug: product.slug,\n      seoDescription: product.seoDescription')
replace_in_file(path, '        productSummary: depositProducts.summary,\n', '') # It already has productSeoDescription above it!
replace_in_file(path, '        slug: row.productSlug,\n        summary: row.productSummary', '        slug: row.productSlug,\n        seoDescription: row.productSeoDescription')
replace_in_file(path, '      specialConditions: row.specialConditions,\n      summary: row.summary', '      specialConditions: row.specialConditions,\n      seoDescription: row.seoDescription')

