import { Suspense } from "react";
import { requireSession } from "@/lib/session";

async function Greeting() {
  const { user } = await requireSession();
  return <p className="text-muted-foreground">Welcome, {user.name}. Reports arrive in Phase 4.</p>;
}

export default function DashboardPage() {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <Suspense>
        <Greeting />
      </Suspense>
    </div>
  );
}
