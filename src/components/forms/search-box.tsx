import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** GET search form for a list page; keeps the other query values it is given. */
export function SearchBox({ path, q, keep = {}, placeholder }: { path: string; q: string; keep?: Record<string, string>; placeholder: string }) {
  return (
    <form action={path} className="flex max-w-md items-center gap-2">
      {Object.entries(keep).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Input name="q" defaultValue={q} placeholder={placeholder} aria-label="Search" />
      <Button type="submit" variant="outline">
        Search
      </Button>
      {q && (
        <Link href={`${path}?${new URLSearchParams(keep)}`} className="text-sm text-muted-foreground underline">
          Clear
        </Link>
      )}
    </form>
  );
}
