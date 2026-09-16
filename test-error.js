const fs = require('fs');
const file = '/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx';
let code = fs.readFileSync(file, 'utf8');

// Wrap ProductPreview in a try/catch or ErrorBoundary
// Better yet, just console.log any potential crashes.
