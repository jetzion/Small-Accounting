/** Usage: pnpm reset-password <email>  (asks for the new password; uses DATABASE_URL) */
import { createInterface } from "node:readline/promises";
import { createPrismaClient } from "@/lib/db";
import { resetPassword } from "@/lib/reset-password";

const email = process.argv[2];
if (!email) throw new Error("Usage: pnpm reset-password <email>");
const rl = createInterface({ input: process.stdin, output: process.stdout });
const password = await rl.question("New password (at least 12 characters): ");
rl.close();
const db = createPrismaClient(process.env.DATABASE_URL!);
await resetPassword(db, email, password);
await db.$disconnect();
console.log(`Password reset for ${email}. All of their sessions were signed out.`);
