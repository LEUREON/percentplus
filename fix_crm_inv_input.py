import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/investment-products-workspace.tsx', 'r') as f:
    content = f.read()

import re
content = re.sub(r'<label>\s*Краткое описание\s*<textarea\s*onChange=\{\(event\) => setField\("summary", event\.target\.value\)\}\s*rows=\{2\}\s*value=\{values\.summary\}\s*/>\s*</label>', '', content)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/investment-products-workspace.tsx', 'w') as f:
    f.write(content)
