import "dotenv/config";
import { execSync } from "node:child_process";
import { Client } from "pg";

/**
 * Start every test run from an empty test database: drop the public schema,
 * then apply all migrations. Leftover rows can then never block a migration.
 */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL!;
  if (!url.includes("_test")) throw new Error(`Refusing to reset a non-test database: ${url}`);

  const client = new Client({ connectionString: url });
  await client.connect();
  await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await client.end();

  execSync("pnpm exec prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: url },
    stdio: ["ignore", "ignore", "inherit"],
  });
}
