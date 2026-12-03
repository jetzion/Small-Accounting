import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import type { PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";

/**
 * Better Auth with email and password. The first sign-up creates the single
 * administrator; any later sign-up is rejected.
 */
export function createAuth(db: PrismaClient) {
  return betterAuth({
    database: prismaAdapter(db, { provider: "postgresql" }),
    advanced: { database: { generateId: "uuid" } },
    emailAndPassword: { enabled: true, minPasswordLength: 12 },
    user: {
      additionalFields: {
        role: { type: "string", required: true, defaultValue: "admin", input: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async () => {
            if ((await db.user.count()) > 0) {
              throw new APIError("FORBIDDEN", { message: "Sign-up is closed. An administrator already exists." });
            }
          },
        },
      },
    },
    plugins: [nextCookies()],
  });
}

export const auth = createAuth(prisma);
