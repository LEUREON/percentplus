import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

# 1. Remove summary from ProductFormValues interface
content = content.replace('  summary: string;\n', '')

# 2. Remove summary from initialValues
content = content.replace('    summary: sourceProduct?.summary ?? "",\n', '')

# 3. Remove summary from POST payload
post_old = """              status: "active",
              summary: values.summary.trim() || null
            }),"""
post_new = """              status: "active"
            }),"""
content = content.replace(post_old, post_new)

# 4. Remove summary from PATCH payload
patch_old = """              status: "active",
              summary: values.summary.trim() || null
            }),"""
patch_new = """              status: "active"
            }),"""
content = content.replace(patch_old, patch_new)

# 5. Replace product.summary with product.seoDescription in the main grid
card_old = """                {/* Summary */}
                {product.summary && (
                  <p style={{ margin: 0, fontSize: '14px', color: '#4b5563', lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {product.summary}
                  </p>
                )}"""
card_new = """                {/* Summary */}
                {product.seoDescription && (
                  <p style={{ margin: 0, fontSize: '14px', color: '#4b5563', lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {product.seoDescription}
                  </p>
                )}"""
content = content.replace(card_old, card_new)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
