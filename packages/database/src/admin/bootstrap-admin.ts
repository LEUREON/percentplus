import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";

import { and, eq, isNull, sql } from "drizzle-orm";
import { config as loadDotenv } from "dotenv";

import { createDatabaseConnection } from "../connection.js";
import { crmUserRoles, crmUsers, roles } from "../schema/index.js";
import { hashPassword } from "../security/password.js";

const workspaceRoot = resolve(process.cwd(), "../..");
loadDotenv({ path: resolve(workspaceRoot, ".env"), quiet: true });

interface AdminCredentials {
  displayName: string;
  email: string;
  password: string;
}

function requireEnvironment(name: string): string {
  const value = process.env[name]?.trim();

  if (value === undefined || value.length === 0) {
    throw new Error(`${name} is required.`);
  }

  return value;
}

async function loadCredentials(): Promise<AdminCredentials> {
  if (process.argv.includes("--local-simple")) {
    return {
      displayName: "Администратор",
      email: "admin",
      password: "admin"
    };
  }

  if (!process.argv.includes("--local-generate")) {
    return {
      displayName: requireEnvironment("BANK_SCANNER_ADMIN_NAME"),
      email: requireEnvironment("BANK_SCANNER_ADMIN_EMAIL").toLowerCase(),
      password: requireEnvironment("BANK_SCANNER_ADMIN_PASSWORD")
    };
  }

  const localDirectory = resolve(workspaceRoot, ".local");
  const credentialsPath = resolve(localDirectory, "admin-credentials.json");

  try {
    const parsed: unknown = JSON.parse(await readFile(credentialsPath, "utf8"));

    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "displayName" in parsed &&
      typeof parsed.displayName === "string" &&
      "email" in parsed &&
      typeof parsed.email === "string" &&
      "password" in parsed &&
      typeof parsed.password === "string"
    ) {
      return {
        displayName: parsed.displayName,
        email: parsed.email,
        password: parsed.password
      };
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }

  const credentials: AdminCredentials = {
    displayName: "Local Administrator",
    email: "admin@local.bank-scanner.test",
    password: randomBytes(24).toString("base64url")
  };

  await mkdir(localDirectory, { mode: 0o700, recursive: true });
  await writeFile(credentialsPath, `${JSON.stringify(credentials, null, 2)}\n`, {
    encoding: "utf8",
    flag: "wx",
    mode: 0o600
  });
  await chmod(credentialsPath, 0o600);

  return credentials;
}

async function main(): Promise<void> {
  const credentials = await loadCredentials();
  const passwordHash = await hashPassword(credentials.password);
  const connection = createDatabaseConnection({
    applicationName: "bank-scanner-admin-bootstrap",
    connectionString: requireEnvironment("DATABASE_URL"),
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 10_000,
    maxConnections: 1
  });

  try {
    const result = await connection.database.transaction(async (transaction) => {
      const existing = await transaction
        .select({ id: crmUsers.id, publicId: crmUsers.publicId })
        .from(crmUsers)
        .where(
          and(sql`lower(${crmUsers.email}) = ${credentials.email}`, isNull(crmUsers.archivedAt))
        )
        .limit(1);

      let current = existing[0];

      if (current === undefined && process.argv.includes("--local-simple")) {
        const currentAdministrators = await transaction
          .select({ id: crmUsers.id, publicId: crmUsers.publicId })
          .from(crmUsers)
          .innerJoin(crmUserRoles, eq(crmUserRoles.userId, crmUsers.id))
          .innerJoin(roles, eq(roles.id, crmUserRoles.roleId))
          .where(and(eq(roles.code, "administrator"), isNull(crmUsers.archivedAt)))
          .limit(1);
        current = currentAdministrators[0];
      }

      let user: { id: bigint; publicId: string };

      if (current === undefined) {
        const inserted = await transaction
          .insert(crmUsers)
          .values({
            displayName: credentials.displayName,
            email: credentials.email,
            passwordHash,
            status: "active"
          })
          .returning({ id: crmUsers.id, publicId: crmUsers.publicId });
        const created = inserted[0];

        if (created === undefined) {
          throw new Error("Administrator insert did not return a user.");
        }

        user = created;
      } else {
        await transaction
          .update(crmUsers)
          .set({
            displayName: credentials.displayName,
            email: credentials.email,
            passwordHash,
            status: "active",
            updatedAt: new Date()
          })
          .where(eq(crmUsers.id, current.id));
        user = current;
      }

      const administratorRoles = await transaction
        .select({ id: roles.id })
        .from(roles)
        .where(eq(roles.code, "administrator"))
        .limit(1);
      const administratorRole = administratorRoles[0];

      if (administratorRole === undefined) {
        throw new Error("The administrator role is missing. Apply database migrations first.");
      }

      await transaction
        .insert(crmUserRoles)
        .values({ roleId: administratorRole.id, userId: user.id })
        .onConflictDoNothing();

      return user.publicId;
    });

    process.stdout.write(`Administrator is ready: ${result}\n`);

    if (process.argv.includes("--local-simple")) {
      process.stdout.write("Local login is ready: admin / admin.\n");
    } else if (process.argv.includes("--local-generate")) {
      process.stdout.write(
        "Credentials are stored in .local/admin-credentials.json (mode 0600).\n"
      );
    }
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown administrator bootstrap error";
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
