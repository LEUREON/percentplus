const fs = require('fs');
let code = fs.readFileSync('apps/api/src/crm-catalog/crm-catalog.controller.ts', 'utf8');

// Extract the parseCommonUpload function
const parserMatch = code.match(/function parseCommonUpload[\s\S]*?\}\n/);
if (parserMatch) {
  const parserCode = parserMatch[0];
  // Remove it from its current position
  code = code.replace(parserCode, "");
  // Insert it before @Controller("crm/banks")
  code = code.replace(`@Controller("crm/banks")`, parserCode + `\n@Controller("crm/banks")`);
  fs.writeFileSync('apps/api/src/crm-catalog/crm-catalog.controller.ts', code);
}
