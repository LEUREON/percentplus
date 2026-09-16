import sys
with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/globals.css', 'r') as f:
    content = f.read()

old_mobile_row = """  .catalog-admin-row {
    margin-bottom: 10px;
    padding: 16px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: #fff;
    grid-template-columns: 1fr auto;
    gap: 14px;
  }"""
new_mobile_row = """  .catalog-admin-row {
    margin-bottom: 12px;
    padding: 16px 20px;
    border: none;
    border-radius: 16px;
    background: #fff;
    box-shadow: 0 4px 12px rgba(0,0,0,0.03);
    grid-template-columns: 1fr auto;
    gap: 14px;
  }"""
content = content.replace(old_mobile_row, new_mobile_row)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/globals.css', 'w') as f:
    f.write(content)
