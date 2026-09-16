import sys
import re

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/globals.css', 'r') as f:
    content = f.read()

# Replace .bank-admin-actions .secondary-button
content = re.sub(
    r'\.bank-admin-actions \.secondary-button \{[^}]+\}',
    r'.bank-admin-actions .secondary-button {\n  min-height: 36px;\n  padding: 0 16px;\n  font-size: 12px;\n  border-radius: 10px;\n  border: 1px solid rgba(0,0,0,0.06);\n  background: #fff;\n  box-shadow: 0 2px 4px rgba(0,0,0,0.01);\n  transition: all 0.2s ease;\n}\n.bank-admin-actions .secondary-button:hover:not(:disabled) {\n  background: #f9fafb;\n  border-color: rgba(0,0,0,0.1);\n}',
    content
)

# Replace .bank-archive-button
content = re.sub(
    r'\.bank-archive-button \{[^}]+\}',
    r'.bank-archive-button {\n  width: 36px;\n  min-height: 36px;\n  border: none;\n  border-radius: 10px;\n  background: #f3f4f6;\n  color: #9ca3af;\n  font-size: 18px;\n  line-height: 1;\n  transition: all 0.2s ease;\n  cursor: pointer;\n}\n.bank-archive-button:not(:disabled):hover {\n  background: #fee2e2;\n  color: #ef4444;\n}',
    content
)

# Replace .bank-archive-button:disabled
content = re.sub(
    r'\.bank-archive-button:disabled \{[^}]+\}',
    r'.bank-archive-button:disabled {\n  background: #f3f4f6;\n  color: #d1d5db;\n  cursor: not-allowed;\n  opacity: 0.6;\n}',
    content
)


with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/globals.css', 'w') as f:
    f.write(content)
