import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

# Search input
search_old = """style={{ 
                  width: '100%', padding: '12px 14px 12px 40px', 
                  borderRadius: '12px', border: '1px solid #e5e7eb', 
                  fontSize: '14px', outline: 'none', background: '#fff'
                }}"""
search_new = """style={{ 
                  width: '100%', padding: '12px 14px 12px 40px', 
                  borderRadius: '12px', border: 'none', 
                  fontSize: '15px', outline: 'none', background: '#f3f4f6',
                  color: '#111'
                }}"""
content = content.replace(search_old, search_new)

# Inactive items border (I changed it to transparent in previous script, let's make sure it's transparent)
# We already did `border: active ? '2px solid #16a34a' : '1px solid transparent'` in previous script!
# Wait, let's check what it currently is.
with open('tmp_check.txt', 'w') as check:
    check.write(content)

