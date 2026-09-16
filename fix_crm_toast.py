import sys
import re

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

# Insert showToast state near the top of ProductEditor
target = "  const [values, setValues] = useState<ProductFormValues>(initialValues);"
replacement = """  const [values, setValues] = useState<ProductFormValues>(initialValues);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);

  const showToast = (message: string, type: "success" | "error" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 5000);
  };"""

content = content.replace(target, replacement)

# Check if target is not found
if target not in content and replacement not in content:
    # Try another common anchor
    target2 = "  const progress = useRef"
    content = content.replace(target2, replacement + "\n" + target2)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
