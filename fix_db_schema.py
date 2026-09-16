import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/packages/database/src/schema/catalog.ts', 'r') as f:
    content = f.read()

# Remove summary from depositProducts
product_old = """    name: text("name").notNull(),
    summary: text("summary"),
    description: text("description"),"""
product_new = """    name: text("name").notNull(),
    description: text("description"),"""
content = content.replace(product_old, product_new)

# Wait, is summary in investmentProducts too?
inv_old = """    name: text("name").notNull(),
    summary: text("summary"),
    description: text("description"),"""
inv_new = """    name: text("name").notNull(),
    description: text("description"),"""
content = content.replace(inv_old, inv_new)

with open('/Users/vyacheslav/Documents/bank scaner crm/packages/database/src/schema/catalog.ts', 'w') as f:
    f.write(content)
