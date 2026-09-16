import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

bad = '''onChange={(event) =>
                        setField(
                          "interestPaymentFrequency",
                          event.target.value as ProductFormValues["interestPaymentFrequency"]
                        )
                      }'''

good = '''onChange={(event) => {
                        const val = event.target.value as ProductFormValues["interestPaymentFrequency"];
                        setValues((prev) => ({
                          ...prev,
                          interestPaymentFrequency: val,
                          rateBands: prev.rateBands.map(band => ({ ...band, effectiveRate: "" }))
                        }));
                      }}'''

content = content.replace(bad, good)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
