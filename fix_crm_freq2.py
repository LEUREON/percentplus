import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

import re

pattern = r'''onChange=\{\(event\) =>\s*setField\(\s*"interestPaymentFrequency",\s*event\.target\.value as ProductFormValues\["interestPaymentFrequency"\]\s*\)\s*\}'''

good = '''onChange={(event) => {
                      const val = event.target.value as ProductFormValues["interestPaymentFrequency"];
                      setValues((prev) => ({
                        ...prev,
                        interestPaymentFrequency: val,
                        rateBands: prev.rateBands.map(band => ({ ...band, effectiveRate: "" }))
                      }));
                    }}'''

content = re.sub(pattern, good, content)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
