import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

grid_old = '<section aria-busy={loading} className="catalog-cards-grid">'
grid_new = '<section aria-busy={loading} className="catalog-cards-grid" style={{ display: \'grid\', gridTemplateColumns: \'repeat(auto-fill, minmax(340px, 1fr))\', gap: \'24px\' }}>'
content = content.replace(grid_old, grid_new)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
