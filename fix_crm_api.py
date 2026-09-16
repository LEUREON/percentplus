import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/api/src/crm-catalog/crm-catalog.service.ts', 'r') as f:
    content = f.read()

# Fix productView
view_old = """    status: row.status,
    summary: row.summary,
    updatedAt: row.updatedAt.toISOString()"""
view_new = """    status: row.status,
    updatedAt: row.updatedAt.toISOString()"""
content = content.replace(view_old, view_new)

# Fix insert/update
update_old = """            slug: input.slug,
            status: input.status,
            summary: input.summary,
            updatedBy: auth.user.id"""
update_new = """            slug: input.slug,
            status: input.status,
            updatedBy: auth.user.id"""
content = content.replace(update_old, update_new)

# There might be another one for INSERT
insert_old = """          seoTitle: input.seoTitle,
          slug: input.slug,
          status: input.status,
          summary: input.summary
        })"""
insert_new = """          seoTitle: input.seoTitle,
          slug: input.slug,
          status: input.status
        })"""
content = content.replace(insert_old, insert_new)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/api/src/crm-catalog/crm-catalog.service.ts', 'w') as f:
    f.write(content)
