import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

content = content.replace('Текст чек-бокса на сайте', 'Подпись условия на сайте')
content = content.replace('Этот чек-бокс будет обязательно показан перед таблицей ставок на сайте.', 'Эта подпись будет показана в карточке ставки на сайте.')

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
