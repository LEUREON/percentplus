import sys

def replace_in_file(path, old, new):
    with open(path, 'r') as f:
        content = f.read()
    content = content.replace(old, new)
    with open(path, 'w') as f:
        f.write(content)

path_page = '/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/deposits/[publicId]/page.tsx'
replace_in_file(path_page, '      deposit.product.summary ??\n', '')

# There is another one at 177? Let's check where it is.
