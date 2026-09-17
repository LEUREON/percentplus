const fs = require('fs');
let code = fs.readFileSync('packages/database/migrations/0038_cynical_speed.sql', 'utf8');

code = code.replace(
  `ALTER TABLE "consultations"."consultation_request" ADD COLUMN "flags" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint\n`,
  ``
);

fs.writeFileSync('packages/database/migrations/0038_cynical_speed.sql', code);
