import sys

def replace_in_file(path, old, new):
    with open(path, 'r') as f:
        content = f.read()
    content = content.replace(old, new)
    with open(path, 'w') as f:
        f.write(content)

replace_in_file('/Users/vyacheslav/Documents/bank scaner crm/packages/contracts/src/catalog.ts', '    summary: string | null;\n', '    seoDescription: string | null;\n')
replace_in_file('/Users/vyacheslav/Documents/bank scaner crm/packages/contracts/src/catalog.ts', '  summary: string | null;\n', '  seoDescription: string | null;\n')

replace_in_file('/Users/vyacheslav/Documents/bank scaner crm/packages/contracts/src/crm-catalog.ts', '  summary: string | null;\n', '')
