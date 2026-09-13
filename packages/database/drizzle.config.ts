import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

config({ path: "../../.env" });

const migrationDatabaseUrl = process.env.MIGRATION_DATABASE_URL;

if (!migrationDatabaseUrl) {
  throw new Error("MIGRATION_DATABASE_URL is required to run database migrations.");
}

export default defineConfig({
  dbCredentials: {
    url: migrationDatabaseUrl
  },
  dialect: "postgresql",
  migrations: {
    schema: "migrations",
    table: "__drizzle_migrations"
  },
  out: "./migrations",
  schema: [
    "./src/schema/audit.ts",
    "./src/schema/catalog.ts",
    "./src/schema/consultations.ts",
    "./src/schema/content.ts",
    "./src/schema/data-issues.ts",
    "./src/schema/favorites.ts",
    "./src/schema/identity.ts",
    "./src/schema/reviews.ts"
  ],
  strict: true,
  verbose: true
});
