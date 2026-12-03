import "dotenv/config";
import { afterAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@/lib/db";

const db = createPrismaClient(process.env.TEST_DATABASE_URL!);

afterAll(() => db.$disconnect());

describe("database connection", () => {
  it("runs a query against the test database", async () => {
    const [row] = await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
    expect(row.name).toBe("small_accounting_test");
  });
});
