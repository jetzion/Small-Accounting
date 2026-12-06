"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { filterCookie } from "@/lib/filter-cookie";

const YEAR = 60 * 60 * 24 * 365;

/** Saves the page's query string so the list opens with it next time. Renders nothing. */
export function RememberFilter({ path, query }: { path: string; query: string }) {
  useEffect(() => {
    if (query) document.cookie = `${filterCookie(path)}=${encodeURIComponent(query)}; path=${path}; max-age=${YEAR}; samesite=lax`;
  }, [path, query]);
  return null;
}

/** Forgets the saved filter and shows the unfiltered list. */
export function ClearFilter({ path }: { path: string }) {
  const router = useRouter();
  function clear() {
    document.cookie = `${filterCookie(path)}=; path=${path}; max-age=0`;
    router.push(path);
  }
  return (
    <button type="button" onClick={clear} className="link text-sm">
      Clear
    </button>
  );
}
