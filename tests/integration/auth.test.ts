import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createAuth } from "@/lib/auth";
import { resetUsers, testDb } from "../test-db";

const auth = createAuth(testDb);
const admin = { name: "Owner", email: "owner@example.com", password: "correct horse battery" };

beforeEach(resetUsers);
afterAll(() => testDb.$disconnect());

describe("first-run sign-up", () => {
  it("creates the first user as admin with a hashed password", async () => {
    const result = await auth.api.signUpEmail({ body: admin });
    expect(result.user.email).toBe(admin.email);

    const user = await testDb.user.findUniqueOrThrow({ where: { email: admin.email }, include: { accounts: true } });
    expect(user.role).toBe("admin");
    expect(user.accounts[0].password).toBeTruthy();
    expect(user.accounts[0].password).not.toContain(admin.password);
  });

  it("rejects every sign-up after the first", async () => {
    await auth.api.signUpEmail({ body: admin });
    await expect(
      auth.api.signUpEmail({ body: { name: "Intruder", email: "other@example.com", password: "another long password" } }),
    ).rejects.toThrow(/Sign-up is closed/);
    expect(await testDb.user.count()).toBe(1);
  });

  it("ignores a role sent by the client", async () => {
    await auth.api.signUpEmail({ body: { ...admin, role: "superuser" } as typeof admin });
    const user = await testDb.user.findUniqueOrThrow({ where: { email: admin.email } });
    expect(user.role).toBe("admin");
  });

  it("rejects passwords shorter than 12 characters", async () => {
    await expect(auth.api.signUpEmail({ body: { ...admin, password: "short" } })).rejects.toThrow();
    expect(await testDb.user.count()).toBe(0);
  });
});

describe("sign-in", () => {
  beforeEach(() => auth.api.signUpEmail({ body: admin }));

  it("accepts the correct password", async () => {
    const result = await auth.api.signInEmail({ body: { email: admin.email, password: admin.password } });
    expect(result.user.email).toBe(admin.email);
  });

  it("rejects a wrong password", async () => {
    await expect(auth.api.signInEmail({ body: { email: admin.email, password: "wrong password!!" } })).rejects.toThrow();
  });
});
