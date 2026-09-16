const fs = require('fs');
const file = "/Users/vyacheslav/Documents/bank scaner crm/apps/api/src/crm-offers/crm-offer-versions.service.ts";
let content = fs.readFileSync(file, 'utf8');

content = content.replace(
/const view = versionView\(\n\s*version,\n\s*\{ publicId: before\.offer\.publicId, slug: before\.offer\.slug \},\n\s*bands\n\s*\);/g,
`const view = versionView(
          version,
          { publicId: before.offer.publicId, slug: before.offer.slug },
          bands,
          before.conditions ?? []
        );`
);

content = content.replace(
/return versionView\(\n\s*version,\n\s*\{ publicId: before\.offer\.publicId, slug: before\.offer\.slug \},\n\s*bands\n\s*\);/g,
`return versionView(
        version,
        { publicId: before.offer.publicId, slug: before.offer.slug },
        bands,
        before.conditions ?? []
      );`
);

fs.writeFileSync(file, content);
