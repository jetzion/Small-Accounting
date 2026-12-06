import "server-only";
import { cookies } from "next/headers";
import { filterCookie } from "./filter-cookie";

/** The query string last used on a list page, e.g. "?q=fuel", or undefined. */
export async function savedFilter(path: string): Promise<string | undefined> {
  return (await cookies()).get(filterCookie(path))?.value;
}
