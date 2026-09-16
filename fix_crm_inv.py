import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/investment-products-workspace.tsx', 'r') as f:
    content = f.read()

# Fix initialValues
init_old = """    sourceUrl: version?.sourceUrl ?? "",
    specialConditions: version?.specialConditions ?? "",
    summary: version?.summary ?? ""
  };"""
init_new = """    sourceUrl: version?.sourceUrl ?? "",
    specialConditions: version?.specialConditions ?? ""
  };"""
content = content.replace(init_old, init_new)

# Fix InvestmentFormValues interface
if_old = """  sourceUrl: string;
  specialConditions: string;
  summary: string;
}"""
if_new = """  sourceUrl: string;
  specialConditions: string;
}"""
content = content.replace(if_old, if_new)

# Fix update API payload
up_old = """              status: "active",
              summary: values.summary.trim() || null
            }),"""
up_new = """              status: "active"
            }),"""
content = content.replace(up_old, up_new)

# Fix insert API payload
ins_old = """              slug: values.slug,
              status: "active",
              summary: values.summary.trim() || null
            }),"""
ins_new = """              slug: values.slug,
              status: "active"
            }),"""
content = content.replace(ins_old, ins_new)

# Fix API payload in the other occurrence if any
content = content.replace('summary: values.summary.trim() || null', '') # Fallback

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/investment-products-workspace.tsx', 'w') as f:
    f.write(content)
