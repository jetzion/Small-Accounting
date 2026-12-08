"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

type NavItem = { href: string; label: string };

/** Nav links in groups; a group without a title stands alone. */
const GROUPS: { title?: string; items: NavItem[] }[] = [
  { items: [{ href: "/", label: "Dashboard" }] },
  {
    title: "Money in",
    items: [
      { href: "/customers", label: "Customers" },
      { href: "/invoices", label: "Invoices" },
      { href: "/items", label: "Items" },
      { href: "/timesheet", label: "Timesheet" },
    ],
  },
  {
    title: "Money out",
    items: [
      { href: "/vendors", label: "Vendors" },
      { href: "/bills", label: "Bills" },
      { href: "/expenses", label: "Expenses" },
      { href: "/receipts", label: "Receipts" },
      { href: "/categories", label: "Categories" },
    ],
  },
  {
    title: "Accounts",
    items: [
      { href: "/bank-accounts", label: "Bank accounts" },
      { href: "/transactions", label: "Transactions" },
    ],
  },
  {
    items: [
      { href: "/reports", label: "Reports" },
      { href: "/settings", label: "Settings" },
    ],
  },
];

const ITEMS = GROUPS.flatMap((g) => g.items);

function isActive(href: string, pathname?: string) {
  return pathname !== undefined && (href === "/" ? pathname === "/" : pathname.startsWith(href));
}

/** Grouped links for the sidebar; `pathname` highlights the current section. */
function SideLinks({ pathname }: { pathname?: string }) {
  return (
    <nav className="flex flex-col gap-5">
      {GROUPS.map((group, i) => (
        <div key={group.title ?? i} className="flex flex-col gap-0.5">
          {group.title && <span className="px-3 pb-1 text-xs font-medium text-sidebar-foreground/60">{group.title}</span>}
          {group.items.map((item) => {
            const active = isActive(item.href, pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-md border-l-2 px-3 py-1.5 text-sm transition-colors",
                  active
                    ? "border-sidebar-primary bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                    : "border-transparent hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

/** One scrolling row of links for small screens, where the sidebar is hidden. */
function BarLinks({ pathname }: { pathname?: string }) {
  return (
    <nav className="flex gap-1 overflow-x-auto px-4 py-2">
      {ITEMS.map((item) => {
        const active = isActive(item.href, pathname);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "shrink-0 rounded-md px-3 py-1.5 text-sm",
              active ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : "text-sidebar-foreground",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Links without highlighting, shown while the pathname is not yet known (Suspense fallback). */
export function SidebarNavFallback({ bar = false }: { bar?: boolean }) {
  return bar ? <BarLinks /> : <SideLinks />;
}

export function SidebarNav({ bar = false }: { bar?: boolean }) {
  const pathname = usePathname();
  return bar ? <BarLinks pathname={pathname} /> : <SideLinks pathname={pathname} />;
}
