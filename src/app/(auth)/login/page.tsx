import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth/auth-form";
import { adminExists, getSession } from "@/lib/session";

/** Sends first-time visitors to sign-up and signed-in users home. */
async function LoginGate() {
  if (!(await adminExists())) redirect("/sign-up");
  if (await getSession()) redirect("/");
  return <AuthForm mode="login" />;
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginGate />
    </Suspense>
  );
}
