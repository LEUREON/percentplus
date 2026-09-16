import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

old_form = '<form className="catalog-editor" onInvalidCapture={revealInvalidField} onSubmit={save}>'
new_form = '''<form
      className="catalog-editor"
      onInvalidCapture={revealInvalidField}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          const target = e.target as HTMLElement;
          if (target.tagName !== 'TEXTAREA' && target.tagName !== 'BUTTON') {
            e.preventDefault();
          }
        }
      }}
      onSubmit={save}
    >'''
content = content.replace(old_form, new_form)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
