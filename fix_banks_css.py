import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/globals.css', 'r') as f:
    content = f.read()

# Replace .catalog-admin-table and row
old_table = """.catalog-admin-table {
  margin-top: 18px;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #fff;
}"""
new_table = """.catalog-admin-table {
  margin-top: 18px;
  overflow: visible;
  border: none;
  background: transparent;
  display: flex;
  flex-direction: column;
  gap: 12px;
}"""
content = content.replace(old_table, new_table)

old_head = """.catalog-admin-table__head {
  min-height: 52px;
  padding: 0 18px;
  border-bottom: 1px solid var(--border);
  color: var(--muted);
  font-size: 11px;
  font-weight: 650;
}"""
new_head = """.catalog-admin-table__head {
  min-height: 32px;
  padding: 0 24px;
  border-bottom: none;
  color: #9ca3af;
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}"""
content = content.replace(old_head, new_head)

old_row = """.catalog-admin-row {
  min-height: 94px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border);
  color: #4b5564;
  font-size: 12px;
}
.catalog-admin-row:last-child {
  border-bottom: 0;
}"""
new_row = """.catalog-admin-row {
  min-height: 86px;
  padding: 16px 24px;
  border: none;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 4px 12px rgba(0,0,0,0.03);
  color: #4b5564;
  font-size: 12px;
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}
.catalog-admin-row:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 16px rgba(0,0,0,0.06);
}
.catalog-admin-row:last-child {
}"""
content = content.replace(old_row, new_row)

old_search = """.bank-admin-search {
  width: min(420px, 100%);
  min-height: 42px;
  padding: 0 13px;
  border: 1px solid var(--border);
  border-radius: 7px;
  color: var(--muted);
  display: flex;
  align-items: center;
  gap: 9px;
}
.bank-admin-search:focus-within {
  border-color: #8bb3ff;
  box-shadow: 0 0 0 3px #eaf1ff;
}
.bank-admin-search input {
  width: 100%;
  height: 40px;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  font: inherit;
}"""
new_search = """.bank-admin-search {
  width: min(420px, 100%);
  min-height: 46px;
  padding: 0 18px;
  border: none;
  background: #f3f4f6;
  border-radius: 24px;
  color: #6b7280;
  display: flex;
  align-items: center;
  gap: 12px;
  transition: all 0.2s ease;
}
.bank-admin-search:focus-within {
  background: #fff;
  box-shadow: 0 0 0 2px #58a76b, 0 4px 12px rgba(0,0,0,0.05);
}
.bank-admin-search input {
  width: 100%;
  height: 46px;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  font: inherit;
}"""
content = content.replace(old_search, new_search)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/globals.css', 'w') as f:
    f.write(content)
