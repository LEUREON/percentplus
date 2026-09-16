import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

bad_block = """        enabled:
          saved !== undefined ||
          (presentationFeatures.length === 0 &&
            ["interest_payment", "replenishment", "partial_withdrawal", "minimum_amount", "capitalization", "auto_renewal"].includes(
              fallback.key
            )),"""

good_block = """        enabled:
          ["interest_payment", "replenishment", "partial_withdrawal", "minimum_amount", "capitalization", "auto_renewal"].includes(
            fallback.key
          ),"""

content = content.replace(bad_block, good_block)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
