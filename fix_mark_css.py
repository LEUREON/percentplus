import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/globals.css', 'r') as f:
    content = f.read()

old_mark = """.catalog-admin-bank-mark {
  width: 46px;
  height: 46px;
  border: 1px solid #d9e1ef;
  border-radius: 9px;
  background: #f2f6ff;
  color: #5e77a2;
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  font-size: 12px;
  font-weight: 760;
}"""
new_mark = """.catalog-admin-bank-mark {
  width: 46px;
  height: 46px;
  border: 1px solid #f3f4f6;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 2px 6px rgba(0,0,0,0.02);
  color: #5e77a2;
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  font-size: 12px;
  font-weight: 760;
}"""
content = content.replace(old_mark, new_mark)

old_mark2 = """.catalog-admin-bank-mark {
  width: 42px;
  height: 42px;
  overflow: hidden;
  border-color: #d9e3dc;
  border-radius: 10px;
  background: #fff;
  color: var(--accent);
}"""
new_mark2 = """.catalog-admin-bank-mark {
  width: 42px;
  height: 42px;
  overflow: hidden;
  border-color: #f3f4f6;
  border-radius: 10px;
  background: #fff;
  color: var(--accent);
}"""
content = content.replace(old_mark2, new_mark2)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/globals.css', 'w') as f:
    f.write(content)
