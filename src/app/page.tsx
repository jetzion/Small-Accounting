import { Suspense } from "react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { APP_NAME } from "@/lib/app";
import { requireSession } from "@/lib/session";

async function Welcome() {
  const { user } = await requireSession();
  return (
    <>
      <p className="text-muted-foreground">Signed in as {user.email}</p>
      <SignOutButton />
    </>
  );
}

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6">
      <h1 className="text-3xl font-semibold">{APP_NAME}</h1>
      <Suspense>
        <Welcome />
      </Suspense>
    </main>
  );
}
