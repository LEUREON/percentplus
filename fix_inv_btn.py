import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/investment-products-workspace.tsx', 'r') as f:
    content = f.read()

old_btn = """        {canWrite ? (
          <button className="primary-button" onClick={() => setEditor("new")} type="button">
            ＋ Добавить инвестиционный продукт
          </button>
        ) : null}"""
new_btn = """        {canWrite ? (
          <button
            className="primary-button"
            onClick={() => setEditor("new")}
            style={{
              padding: "0 24px",
              minHeight: "46px",
              fontSize: "14px",
              borderRadius: "24px",
              boxShadow: "0 4px 12px rgba(88,167,107,0.2)"
            }}
            type="button"
          >
            ＋ Добавить инвестиционный продукт
          </button>
        ) : null}"""
content = content.replace(old_btn, new_btn)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/investment-products-workspace.tsx', 'w') as f:
    f.write(content)
