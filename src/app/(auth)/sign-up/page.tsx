import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth/auth-form";
import { adminExists } from "@/lib/session";

/** Shows the form only until the administrator exists. */
async function SignUpGate() {
  if (await adminExists()) redirect("/login");
  return <AuthForm mode="sign-up" />;
}

export default function SignUpPage() {
  return (
    <Suspense>
      <SignUpGate />
    </Suspense>
  );
}
