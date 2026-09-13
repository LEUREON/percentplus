import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const destination = resolve(process.argv[2] ?? ".env.production");
const secret = () => randomBytes(32).toString("hex");
const content = [
  "# Private server configuration. Never commit or send this file in chat.",
  "# Generated passwords are hex and therefore safe inside database URLs.",
  `POSTGRES_PASSWORD=${secret()}`,
  `MIGRATION_DB_PASSWORD=${secret()}`,
  `APP_DB_PASSWORD=${secret()}`,
  `CONSULTATION_PHONE_HMAC_KEY=${secret()}`,
  "PUBLIC_LAUNCH_ENABLED=false",
  "CONSULTATION_INTAKE_ENABLED=false",
  ""
].join("\n");

try {
  writeFileSync(destination, content, { flag: "wx", mode: 0o600 });
  console.log("Private configuration created; permissions 0600. Public launch remains disabled.");
} catch (error) {
  if (error.code === "EEXIST") {
    console.error(
      "Configuration already exists. It was NOT overwritten. Keep database passwords unchanged."
    );
    process.exitCode = 1;
  } else {
    throw error;
  }
}
