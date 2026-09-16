const fs = require('fs');
const file = '/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-card.tsx';
let code = fs.readFileSync(file, 'utf8');

code = code.replace(
  /<div className="deposit-minimum-values">[\s\S]*?<\/div>/,
  `<div className="deposit-minimum-values">
          <span>
            <span>Онлайн</span>
            <strong>{online}</strong>
          </span>
          <span>
            <span>Отделение</span>
            <strong>{branch}</strong>
          </span>
        </div>`
);

fs.writeFileSync(file, code);
