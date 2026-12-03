"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** Pages that exist so far. Later phases add Invoices, Vendors, and the rest. */
const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/customers", label: "Customers" },
  { href: "/invoices", label: "Invoices" },
  { href: "/vendors", label: "Vendors" },
  { href: "/bills", label: "Bills" },
  { href: "/expenses", label: "Expenses" },
  { href: "/receipts", label: "Receipts" },
  { href: "/categories", label: "Categories" },
  { href: "/bank-accounts", label: "Bank accounts" },
  { href: "/transactions", label: "Transactions" },
  { href: "/reports", label: "Reports" },
  { href: "/settings", label: "Settings" },
];

/** Nav links; `pathname` highlights the current section. */
function NavLinks({ pathname }: { pathname?: string }) {
  return (
    <nav className="flex flex-col gap-1">
      {NAV.map((item) => {
        const active = pathname !== undefined && (item.href === "/" ? pathname === "/" : pathname.startsWith(item.href));
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-md px-3 py-2 text-sm hover:bg-muted",
              active ? "bg-muted font-medium" : "text-muted-foreground",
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
export function SidebarNavFallback() {
  return <NavLinks />;
}

export function SidebarNav() {
  return <NavLinks pathname={usePathname()} />;
}
