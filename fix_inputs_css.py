import sys
import re

with open('apps/crm/app/globals.css', 'r') as f:
    content = f.read()

# I will replace the bad pattern:
#   border: none;
#   background: #f1f5f3;
#   border-radius: 10px;
#   background: #fff;
# with a proper bordered style.
bad_pattern = r"border:\s*none;\s*background:\s*#[a-f0-9]{6};\s*border-radius:\s*10px;\s*background:\s*#fff;"
replacement = """border: 1px solid #dce4df;
  border-radius: 10px;
  background: #fff;
  transition: border-color 0.15s, box-shadow 0.15s;"""

content, count = re.subn(bad_pattern, replacement, content, flags=re.IGNORECASE)

# Also fix the `.simple-processing-form select` which has `#f3f4f6`:
bad_pattern_2 = r"border:\s*none;\s*background:\s*#f3f4f6;\s*border-radius:\s*7px;\s*background:\s*#fff;"
replacement_2 = """border: 1px solid #dce4df;
  border-radius: 7px;
  background: #fff;"""

content, count2 = re.subn(bad_pattern_2, replacement_2, content, flags=re.IGNORECASE)

with open('apps/crm/app/globals.css', 'w') as f:
    f.write(content)

print(f"Replaced {count} instances of 10px bad pattern and {count2} instances of 7px.")
