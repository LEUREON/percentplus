import sys
import re

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

# Fix 1: Fix save payload bug
bad_payload = "capitalizationAvailable: values.capitalizationAvailable && values.includeCapitalizationInRate,"
good_payload = "capitalizationAvailable: values.capitalizationAvailable,"
content = content.replace(bad_payload, good_payload)

# Fix 2: Add auto-clear to capitalizationAvailable
bad_cap = 'onChange={(event) => setField("capitalizationAvailable", event.target.checked)}'
good_cap = '''onChange={(event) => {
                        const checked = event.target.checked;
                        setValues((prev) => ({
                          ...prev,
                          capitalizationAvailable: checked,
                          rateBands: prev.rateBands.map(band => ({ ...band, effectiveRate: "" }))
                        }));
                      }}'''
content = content.replace(bad_cap, good_cap)

# Fix 3: Add auto-clear to includeCapitalizationInRate
bad_inc = 'onChange={(event) => setField("includeCapitalizationInRate", event.target.checked)}'
good_inc = '''onChange={(event) => {
                            const checked = event.target.checked;
                            setValues((prev) => ({
                              ...prev,
                              includeCapitalizationInRate: checked,
                              rateBands: prev.rateBands.map(band => ({ ...band, effectiveRate: "" }))
                            }));
                          }}'''
content = content.replace(bad_inc, good_inc)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
