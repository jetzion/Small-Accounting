import "dotenv/config";
import { createPrismaClient } from "@/lib/db";

/** Prisma client connected to the test database. */
export const testDb = createPrismaClient(process.env.TEST_DATABASE_URL!);

/** Empty every table except Prisma's migration history. */
export async function resetDb() {
  const tables = await testDb.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await testDb.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} CASCADE`);
}

/** Create a user for tests that need someone to attribute changes to. Returns the user id. */
export async function createTestUser(): Promise<string> {
  const user = await testDb.user.create({ data: { name: "Test Admin", email: `admin-${crypto.randomUUID()}@example.com` } });
  return user.id;
}
