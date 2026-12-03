import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import type { PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { MIN_PASSWORD_LENGTH } from "@/lib/reset-password";

/**
 * Better Auth with email and password. The first sign-up creates the single
 * administrator; any later sign-up is rejected. Rate limiting (login attempt
 * protection) is on in production.
 */
export function createAuth(db: PrismaClient, rateLimited = process.env.NODE_ENV === "production") {
  return betterAuth({
    database: prismaAdapter(db, { provider: "postgresql" }),
    advanced: { database: { generateId: "uuid" } },
    emailAndPassword: { enabled: true, minPasswordLength: MIN_PASSWORD_LENGTH },
    rateLimit: { enabled: rateLimited, storage: "database" },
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
