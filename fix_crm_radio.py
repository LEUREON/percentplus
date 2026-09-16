import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

# Add setPrimaryLink
add_func = """  function setPrimaryLink(index: number) {
    setValues((current) => {
      const next = { ...current };
      next.productLinks = next.productLinks.map((link, i) => ({
        ...link,
        isPrimary: i === index
      }));
      return next;
    });
  }

  function setProductLink("""

content = content.replace('  function setProductLink(', add_func)

# Fix onChange in JSX
bad_onchange = """                              onChange={() => {
                                const newLinks = values.productLinks.map((l, i) => ({ ...l, isPrimary: i === index }));
                                setField("productLinks", newLinks);
                              }}"""

good_onchange = """                              onChange={() => setPrimaryLink(index)}"""

content = content.replace(bad_onchange, good_onchange)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
