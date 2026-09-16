import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/api/src/crm-catalog/crm-catalog.input.ts', 'r') as f:
    content = f.read()

# Replace summary occurrences
content = content.replace('  summary?: string | null | undefined;\n', '')
content = content.replace('    summary: optionalString(body, "summary", 1_000)\n', '')
content = content.replace('    "summary"\n', '')
content = content.replace('    "status",\n    "summary"\n', '    "status"\n')
content = content.replace('    "specialConditions",\n    "summary"\n', '    "specialConditions"\n')

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/api/src/crm-catalog/crm-catalog.input.ts', 'w') as f:
    f.write(content)
