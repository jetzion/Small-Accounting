import Link from "next/link";
import { formatUSD, type Decimal } from "@/lib/money";
import { cn } from "@/lib/utils";

/** One headline figure linking to the report behind it. */
export function Metric({ label, value, href, note, danger }: { label: string; value: Decimal; href: string; note?: string; danger?: boolean }) {
  return (
    <Link href={href} className="flex flex-col gap-1 rounded-lg border p-4 hover:bg-muted/50">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className={cn("text-2xl font-semibold tabular-nums", danger && "text-destructive")}>{formatUSD(value)}</span>
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
    </Link>
  );
}

/** A titled dashboard section. */
export function Panel({ title, href, linkLabel, children }: { title: string; href?: string; linkLabel?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="font-semibold">{title}</h2>
        {href && (
          <Link href={href} className="text-sm text-muted-foreground underline">
            {linkLabel ?? "View all"}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** Name and amount rows, each optionally linked. */
export function AmountList({ rows, empty }: { rows: { key: string; name: React.ReactNode; amount: Decimal; href?: string; danger?: boolean }[]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="flex flex-col divide-y text-sm">
      {rows.map((r) => (
        <li key={r.key} className="flex justify-between gap-4 py-1.5">
          <span className="min-w-0 truncate">{r.href ? <Link href={r.href} className="hover:underline">{r.name}</Link> : r.name}</span>
          <span className={cn("tabular-nums", r.danger && "text-destructive")}>{formatUSD(r.amount)}</span>
        </li>
      ))}
    </ul>
  );
}
