import { hashPassword } from "better-auth/crypto";
import type { PrismaClient } from "@/generated/prisma/client";

/** Minimum password length, as in the Better Auth config. */
export const MIN_PASSWORD_LENGTH = 12;

/**
 * Set a user's email-and-password login to `password` and end all of their
 * sessions. For the administrator to run from the command line while there
 * is no email-based reset.
 */
export async function resetPassword(db: PrismaClient, email: string, password: string): Promise<void> {
  if (password.length < MIN_PASSWORD_LENGTH) throw new Error(`The password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  const user = await db.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  if (!user) throw new Error(`No user with the email ${email}.`);
  const hash = await hashPassword(password);
  await db.$transaction([
    db.account.updateMany({ where: { userId: user.id, providerId: "credential" }, data: { password: hash } }),
    db.session.deleteMany({ where: { userId: user.id } }),
  ]);
}
