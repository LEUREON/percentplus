import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

bad_str = """function automaticEffectiveRate(
  band: RateBandFormValues,
  values: Pick<ProductFormValues, "capitalizationAvailable" | "interestPaymentFrequency">
): string {"""

good_str = """function automaticEffectiveRate(
  band: RateBandFormValues,
  values: Pick<ProductFormValues, "capitalizationAvailable" | "interestPaymentFrequency" | "includeCapitalizationInRate">
): string {"""

content = content.replace(bad_str, good_str)
content = content.replace('capitalizationAvailable: values.capitalizationAvailable,', 'capitalizationAvailable: values.capitalizationAvailable && values.includeCapitalizationInRate,')

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
