import sys
import re

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

# Replace column header
content = content.replace('<span>Эфф. ставка, %</span>', '<span>Факт. процент, %</span>')

# Replace placeholder label
content = content.replace('Эфф. ставка, %', 'Факт. процент, %')

# Replace checkbox 1
content = content.replace('Показать эфф. ставку на сайте (с учетом капитализации)', 'Показывать фактический процент на сайте (с учетом капитализации)')

# Replace checkbox 2
content = content.replace('Учитывать в эффективной ставке', 'Учитывать в фактическом проценте')

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'r') as f:
    content2 = f.read()

# Replace "Эффективная ставка" with "Фактический доход"
content2 = content2.replace('Эффективная ставка <SystemIcon', 'Фактический доход <SystemIcon')

# Remove "годовых" from the actual yield
content2 = re.sub(r'\{RATE_FORMATTER\.format\(effectiveRate\)\}% <small>годовых</small>', r'{RATE_FORMATTER.format(effectiveRate)}%', content2)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx', 'w') as f:
    f.write(content2)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-card.tsx', 'r') as f:
    content3 = f.read()

# Check if there is anything in the card as well
content3 = content3.replace('Эффективная ставка', 'Фактический доход')
content3 = re.sub(r'\{RATE_FORMATTER\.format\(effectiveRate\)\}% <small>годовых</small>', r'{RATE_FORMATTER.format(effectiveRate)}%', content3)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-card.tsx', 'w') as f:
    f.write(content3)

