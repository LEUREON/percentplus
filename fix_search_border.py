import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

search_old = """                style={{ 
                  width: '100%', padding: '12px 14px 12px 40px', 
                  borderRadius: '12px', border: '1px solid #e5e7eb', 
                  fontSize: '14px', outline: 'none', background: '#fff'
                }}"""
search_new = """                style={{ 
                  width: '100%', padding: '12px 14px 12px 40px', 
                  borderRadius: '12px', border: 'none', 
                  fontSize: '14px', outline: 'none', background: '#e5e7eb',
                  color: '#111'
                }}"""
content = content.replace(search_old, search_new)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
