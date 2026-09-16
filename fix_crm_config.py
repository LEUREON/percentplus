import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/next.config.ts', 'r') as f:
    content = f.read()

rewrite_code = """
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: "http://127.0.0.1:4000/api/v1/:path*"
      }
    ];
  },
"""

content = content.replace('  output: "standalone",', rewrite_code + '  output: "standalone",')

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/next.config.ts', 'w') as f:
    f.write(content)
