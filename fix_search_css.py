import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/globals.css', 'r') as f:
    content = f.read()

old_search = """.catalog-admin-search {
  width: min(460px, 100%);
  min-height: 44px;
  padding: 0 13px;
  border: 1px solid #c7d1ca;
  border-radius: 8px;
  display: flex;
  align-items: center;
  gap: 9px;
  color: var(--muted);
}

.catalog-admin-search:focus-within {
  border-color: #58a76b;
  box-shadow: 0 0 0 3px #e6f4e9;
}

.catalog-admin-search input {
  width: 100%;
  height: 42px;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
}"""
new_search = """.catalog-admin-search {
  width: min(460px, 100%);
  min-height: 46px;
  padding: 0 18px;
  border: none;
  background: #f3f4f6;
  border-radius: 24px;
  display: flex;
  align-items: center;
  gap: 12px;
  color: #6b7280;
  transition: all 0.2s ease;
}

.catalog-admin-search:focus-within {
  background: #fff;
  box-shadow: 0 0 0 2px #58a76b, 0 4px 12px rgba(0,0,0,0.05);
}

.catalog-admin-search input {
  width: 100%;
  height: 46px;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
}"""
content = content.replace(old_search, new_search)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/globals.css', 'w') as f:
    f.write(content)
