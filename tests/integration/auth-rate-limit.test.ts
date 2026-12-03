import { afterAll, beforeEach, expect, it } from "vitest";
import { createAuth } from "@/lib/auth";
import { resetDb, testDb } from "../test-db";

beforeEach(resetDb);
afterAll(() => testDb.$disconnect());

/** A wrong-password sign-in from one address, as the browser would send it. */
const attempt = (auth: ReturnType<typeof createAuth>) =>
  auth.handler(
    new Request("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7" },
      body: JSON.stringify({ email: "owner@example.com", password: "wrong password guess" }),
    }),
  );

// Each Vercel instance is its own process, so the counts must live in the shared database.
it("limits sign-in attempts, counting them in the database", async () => {
  const [a, b] = [createAuth(testDb, true), createAuth(testDb, true)];
  await a.api.signUpEmail({ body: { name: "Owner", email: "owner@example.com", password: "correct horse battery" } });
  const statuses = [];
  for (const auth of [a, b, a, b, a, b]) statuses.push((await attempt(auth)).status);
  expect(statuses.slice(0, 3)).toEqual([401, 401, 401]);
  expect(statuses.slice(3)).toEqual([429, 429, 429]);
  const [row] = await testDb.$queryRaw<{ count: number }[]>`SELECT count FROM rate_limit WHERE key LIKE '%sign-in%'`;
  expect(row?.count).toBeGreaterThanOrEqual(3);
});
