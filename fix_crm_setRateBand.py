import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

bad = '''  const setRateBand = <K extends keyof RateBandFormValues>(
    index: number,
    key: K,
    value: RateBandFormValues[K]
  ) => {
    setValues((prev) => {
      const rateBands = [...prev.rateBands];
      rateBands[index] = { ...rateBands[index], [key]: value };
      return { ...prev, rateBands };
    });
  };'''

good = '''  const setRateBand = <K extends keyof RateBandFormValues>(
    index: number,
    key: K,
    value: RateBandFormValues[K]
  ) => {
    setValues((prev) => {
      const rateBands = [...prev.rateBands];
      rateBands[index] = { ...rateBands[index], [key]: value };
      if (key === "nominalRate" || key === "termToDays") {
        rateBands[index].effectiveRate = "";
      }
      return { ...prev, rateBands };
    });
  };'''

content = content.replace(bad, good)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
