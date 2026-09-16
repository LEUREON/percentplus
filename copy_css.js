const fs = require('fs');
const path = require('path');

const webDir = '/Users/vyacheslav/Documents/bank scaner crm/apps/web/app';
const crmDir = '/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app';

const webGlobals = fs.readFileSync(path.join(webDir, 'globals.css'), 'utf8');
const webComponents = fs.readFileSync(path.join(webDir, 'bank-ui-components.css'), 'utf8');

// Extract root variables from web globals
const rootVarsMatch = webGlobals.match(/:root\s*\{[^}]+\}/g);
const rootVars = rootVarsMatch ? rootVarsMatch[0] : '';

// Extract all rules that relate to .deposit- from bank-ui-components
const cssLines = webComponents.split('\n');
let inDepositRule = false;
let depositRules = [];
let currentRule = [];

for (const line of cssLines) {
  if (line.includes('{')) {
    if (line.includes('.deposit-')) {
      inDepositRule = true;
      currentRule.push(line);
    } else {
      if (currentRule.length > 0 && currentRule[0].includes('@media')) {
          // keep media query
          inDepositRule = true;
          currentRule.push(line);
      } else {
          inDepositRule = false;
      }
    }
  } else if (line.includes('}')) {
    if (inDepositRule) {
      currentRule.push(line);
      depositRules.push(currentRule.join('\n'));
      currentRule = [];
      inDepositRule = false;
    }
  } else {
    if (inDepositRule) {
      currentRule.push(line);
    }
  }
}

// Instead of complex parsing, let's just copy the whole bank-ui-components.css file, but rename the variables or wrap it so it doesn't break CRM.
// Wait, CRM's globals.css might conflict if we just import web's css.
// Let's just create a completely isolated component using generic HTML/Tailwind-like classes but scoped.
