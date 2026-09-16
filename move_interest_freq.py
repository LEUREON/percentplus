import sys
import re

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

interest_block_pattern = r'''\s*\{\/\* Выплата процентов \*\/\}\s*<div style=\{\{ gridColumn: '1 \/ -1', marginTop: '8px' \}\}>\s*<label style=\{\{ display: 'block', fontSize: '15px', fontWeight: 500, marginBottom: '8px', color: '#374151' \}\}>\s*Выплата процентов\s*<\/label>\s*<select\s*onChange=\{\(event\) => \{\s*const val = event\.target\.value as ProductFormValues\["interestPaymentFrequency"\];\s*setValues\(\(prev\) => \(\{\s*\.\.\.prev,\s*interestPaymentFrequency: val,\s*rateBands: prev\.rateBands\.map\(band => \(\{ \.\.\.band, effectiveRate: "" \}\)\)\s*\}\)\);\s*\}\}\s*value=\{values\.interestPaymentFrequency\}\s*style=\{\{ width: '100%', padding: '10px 14px', borderRadius: '8px', border: '1px solid #d1d5db', fontSize: '15px', outline: 'none', background: '#fff' \}\}\s*>\s*<option value="at_maturity">В конце срока<\/option>\s*<option value="monthly">Ежемесячно<\/option>\s*<option value="quarterly">Ежеквартально<\/option>\s*<option value="annually">Ежегодно<\/option>\s*<option value="upfront">В начале срока \(Авансом\)<\/option>\s*<\/select>\s*<\/div>'''

# Extract the block
match = re.search(interest_block_pattern, content)
if not match:
    print("Could not find interest block!")
    sys.exit(1)

interest_block = match.group(0)

# Remove the block from its old place
content = content.replace(interest_block, "")

# Remove gridColumn: '1 / -1' and marginTop from the block so it fits nicely in the 1fr 1fr grid
interest_block_modified = interest_block.replace("gridColumn: '1 / -1', marginTop: '8px'", "")

# Find the place to insert it (after "Тип продукта" block)
insert_target_pattern = r'''\s*\{\/\* Валюта \*\/\}\s*<div>'''
insert_pos = re.search(insert_target_pattern, content).start()

content = content[:insert_pos] + interest_block_modified + content[insert_pos:]

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)

