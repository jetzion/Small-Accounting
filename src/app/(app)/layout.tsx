import Image from "next/image";
import Link from "next/link";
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
      <span className="truncate font-heading text-lg font-semibold">{settings.legalName || APP_NAME}</span>
      <div className="flex items-center gap-3">
        <span className="hidden text-sm text-muted-foreground sm:inline">{user.email}</span>
        <SignOutButton />
      </div>
    </>
  );
}

/** The company logo, then the app's name in the heading face with a brass rule beneath. */
function Wordmark() {
  return (
    <Link href="/" className="flex flex-col gap-1 px-3">
      <span className="mb-3 rounded-md bg-white p-2">
        <Image src="/ateed-tech-logo.png" alt="Ateed Tech" width={2830} height={668} priority className="h-auto w-full" />
      </span>
      <span className="font-heading text-lg font-semibold text-white">{APP_NAME}</span>
      <span className="h-0.5 w-8 rounded-full bg-sidebar-primary" />
    </Link>
  );
}

/** Left navigation (a scrolling bar on small screens), top bar, and main content area for signed-in pages. */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-full flex-1">
      <div className="hidden w-60 shrink-0 bg-sidebar md:block">
        <aside className="sticky top-0 flex h-screen flex-col gap-8 overflow-y-auto px-3 py-6 text-sidebar-foreground">
          <Wordmark />
          <Suspense fallback={<SidebarNavFallback />}>
            <SidebarNav />
          </Suspense>
        </aside>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between gap-4 border-b bg-card px-6">
          <Suspense>
            <TopBarDetails />
          </Suspense>
        </header>
        <div className="bg-sidebar md:hidden">
          <Suspense fallback={<SidebarNavFallback bar />}>
            <SidebarNav bar />
          </Suspense>
        </div>
        <main className="flex-1 p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
