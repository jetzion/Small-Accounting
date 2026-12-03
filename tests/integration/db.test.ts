import { afterAll, describe, expect, it } from "vitest";
import { testDb } from "../test-db";

afterAll(() => testDb.$disconnect());

describe("database connection", () => {
  it("runs a query against the test database", async () => {
    const [row] = await testDb.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
    expect(row.name).toBe("small_accounting_test");
  });
});
