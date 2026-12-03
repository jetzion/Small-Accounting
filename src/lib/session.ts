import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";

/** Current session, or null when signed out. */
export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

/** Current session; redirects to the login page when signed out. */
export async function requireSession() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

/** True once the administrator account exists (sign-up is then closed). */
export async function adminExists(): Promise<boolean> {
  return (await prisma.user.count()) > 0;
}
