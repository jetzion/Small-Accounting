import { Button } from "@/components/ui/button";
import { APP_NAME } from "@/lib/app";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6">
      <h1 className="text-3xl font-semibold">{APP_NAME}</h1>
      <p className="text-muted-foreground">Phase 1 foundation in progress.</p>
      <Button>Get started</Button>
    </main>
  );
}
