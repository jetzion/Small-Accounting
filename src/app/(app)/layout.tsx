import { Suspense } from "react";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { SidebarNav, SidebarNavFallback } from "@/components/layout/sidebar-nav";
import { APP_NAME } from "@/lib/app";
import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/session";
import { getSettings } from "@/modules/settings/settings";

/** Business name and signed-in user, read per request. */
async function TopBarDetails() {
  const { user } = await requireSession();
  const settings = await getSettings(prisma);
  return (
    <>
      <span className="font-semibold">{settings.legalName || APP_NAME}</span>
      <div className="flex items-center gap-3">
        <span className="text-sm text-muted-foreground">{user.email}</span>
        <SignOutButton />
      </div>
    </>
  );
}

/** Left navigation, top bar, and main content area for signed-in pages. */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-full flex-1">
      <aside className="hidden w-56 shrink-0 flex-col gap-6 border-r p-4 md:flex">
        <span className="px-3 text-sm font-semibold">{APP_NAME}</span>
        <Suspense fallback={<SidebarNavFallback />}>
          <SidebarNav />
        </Suspense>
      </aside>
      <div className="flex flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b px-6">
          <Suspense>
            <TopBarDetails />
          </Suspense>
        </header>
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
