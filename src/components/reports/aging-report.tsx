import Link from "next/link";
import { formatDate } from "@/lib/dates";
import { formatUSD } from "@/lib/money";
import { BUCKET_LABELS, BUCKETS, type AgingSchedule } from "@/modules/reporting/aging";

export interface AgingLabels {
  /** e.g. "/reports/receivables" */
  path: string;
  party: string;
  /** Path prefix of a party page, e.g. "/customers/" */
  partyHref: string;
  /** Path prefix of a document page, e.g. "/invoices/" */
  docHref: string;
  doc: string;
  none: string;
}

/** Totals, balances by party and aging bucket, and the open items, for receivables or payables. */
export function AgingReport({ schedule, labels, overdueOnly }: { schedule: AgingSchedule; labels: AgingLabels; overdueOnly: boolean }) {
  const items = overdueOnly ? schedule.items.filter((i) => i.bucket !== "current") : schedule.items;
  const cell = "py-2 text-right tabular-nums";
  return (
    <div className="flex max-w-5xl flex-col gap-8">
      <div className="flex items-end gap-10">
        <dl className="flex gap-10">
          <div>
            <dt className="text-sm text-muted-foreground">Total open</dt>
            <dd className="text-2xl font-semibold tabular-nums">{formatUSD(schedule.total)}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Overdue</dt>
            <dd className={schedule.overdue.isZero() ? "text-2xl font-semibold tabular-nums" : "text-2xl font-semibold tabular-nums text-destructive"}>{formatUSD(schedule.overdue)}</dd>
          </div>
        </dl>
        <a href={`${labels.path}/export`} className="text-sm underline">
          Download CSV
        </a>
      </div>

      {schedule.items.length === 0 ? (
        <p className="text-muted-foreground">{labels.none}</p>
      ) : (
        <>
          <section className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold">Aging by {labels.party.toLowerCase()}</h2>
            <table className="w-full text-sm">
              <thead className="border-b text-muted-foreground">
                <tr>
                  <th className="py-2 text-left font-medium">{labels.party}</th>
                  {BUCKETS.map((b) => (
                    <th key={b} className="py-2 text-right font-medium">
                      {BUCKET_LABELS[b]}
                    </th>
                  ))}
                  <th className="py-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {schedule.parties.map((p) => (
                  <tr key={p.partyId} className="border-b">
                    <td className="py-2">
                      <Link href={`${labels.partyHref}${p.partyId}`} className="hover:underline">
                        {p.name}
                      </Link>
                    </td>
                    {BUCKETS.map((b) => (
                      <td key={b} className={cell}>
                        {p.buckets[b].isZero() ? "" : formatUSD(p.buckets[b])}
                      </td>
                    ))}
                    <td className={`${cell} font-medium`}>{formatUSD(p.total)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <td className="py-2">Total</td>
                  {BUCKETS.map((b) => (
                    <td key={b} className={cell}>
                      {formatUSD(schedule.totals[b])}
                    </td>
                  ))}
                  <td className={cell}>{formatUSD(schedule.total)}</td>
                </tr>
              </tfoot>
            </table>
          </section>

          <section className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between">
              <h2 className="text-lg font-semibold">Open {labels.doc.toLowerCase()}s</h2>
              <Link href={overdueOnly ? labels.path : `${labels.path}?overdue=1`} className="text-sm text-muted-foreground underline">
                {overdueOnly ? "Show all" : "Overdue only"}
              </Link>
            </div>
            <table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className="py-2 font-medium">{labels.doc}</th>
                  <th className="py-2 font-medium">{labels.party}</th>
                  <th className="py-2 font-medium">Date</th>
                  <th className="py-2 font-medium">Due</th>
                  <th className="py-2 text-right font-medium">Days overdue</th>
                  <th className="py-2 text-right font-medium">Total</th>
                  <th className="py-2 text-right font-medium">Balance</th>
                </tr>
              </thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.id} className="border-b">
                    <td className="py-2">
                      <Link href={`${labels.docHref}${i.id}`} className="font-medium hover:underline">
                        {i.number ?? "(no number)"}
                      </Link>
                    </td>
                    <td className="py-2">{i.partyName}</td>
                    <td className="py-2 whitespace-nowrap">{formatDate(i.date)}</td>
                    <td className="py-2 whitespace-nowrap">{formatDate(i.dueDate)}</td>
                    <td className={i.daysPastDue ? `${cell} text-destructive` : cell}>{i.daysPastDue || ""}</td>
                    <td className={cell}>{formatUSD(i.total)}</td>
                    <td className={`${cell} font-medium`}>{formatUSD(i.balance)}</td>
                  </tr>
                ))}
                {items.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-2 text-muted-foreground">
                      Nothing is overdue.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
