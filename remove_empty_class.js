const fs = require('fs');
const file = '/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-modals.tsx';
let code = fs.readFileSync(file, 'utf8');
code = code.replace(/className=""/g, '');
fs.writeFileSync(file, code);
