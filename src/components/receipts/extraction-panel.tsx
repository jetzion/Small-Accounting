import Link from "next/link";
import { formatDate, formatTimestamp } from "@/lib/dates";
import { formatUSD } from "@/lib/money";
import type { ExtractionWithSuggestions } from "@/modules/receipts/extraction";
import { LOW_CONFIDENCE, type ReceiptExtractionResult } from "@/modules/receipts/extraction-schema";

const usd = (value: string | null) => (value === null ? "-" : formatUSD(value));

/** The latest AI reading: the fields found, the checks, or why it failed. */
export function ExtractionPanel({ extraction }: { extraction: ExtractionWithSuggestions }) {
  const when = `${formatTimestamp(extraction.createdAt)}, ${extraction.model}`;
  if (extraction.status === "failed") {
    return (
      <section className="flex flex-col gap-1 rounded-lg border border-destructive/40 p-4 text-sm">
        <h2 className="font-semibold">AI reading failed</h2>
        <p>{extraction.error}</p>
        <p className="text-muted-foreground">{when}</p>
      </section>
    );
  }
  const r = extraction.result as ReceiptExtractionResult;
  const confidence = Number(extraction.confidence);
  const fields: [string, string][] = [
    ["Vendor", r.vendorName ?? "-"],
    ["Date", r.transactionDate ? formatDate(new Date(r.transactionDate)) : "-"],
    ["Subtotal", usd(r.subtotal)],
    ["Tax", usd(r.taxAmount)],
    ["Total", usd(r.totalAmount)],
    ["Paid by", [r.paymentMethod, r.lastFourDigits && `ending ${r.lastFourDigits}`].filter(Boolean).join(" ") || "-"],
    ["Description", r.description ?? "-"],
  ];

  return (
    <section className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">Read by AI</h2>
        <span className={confidence < LOW_CONFIDENCE ? "font-medium text-destructive" : "text-muted-foreground"}>Confidence {Math.round(confidence * 100)}%</span>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {r.lineItems.length > 0 && (
        <table className="w-full max-w-lg">
          <thead className="text-left text-muted-foreground">
            <tr>
              <th className="py-1 font-normal">Item</th>
              <th className="py-1 px-3 text-right font-normal">Qty</th>
              <th className="py-1 text-right font-normal">Amount</th>
            </tr>
          </thead>
          <tbody>
            {r.lineItems.map((item, i) => (
              <tr key={i} className="border-b">
                <td className="py-1">{item.description}</td>
                <td className="py-1 px-3 text-right text-muted-foreground tabular-nums">{item.quantity ?? ""}</td>
                <td className="py-1 text-right tabular-nums">{usd(item.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Suggestions extraction={extraction} />
      {extraction.warnings.length > 0 && (
        <ul role="status" className="flex list-disc flex-col gap-1 rounded-lg border border-amber-300 bg-amber-50 py-2 pr-3 pl-7">
          {extraction.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <p className="text-muted-foreground">{when}</p>
    </section>
  );
}

/** The vendor record matched to the receipt, and the suggested category with where it came from. */
function Suggestions({ extraction: x }: { extraction: ExtractionWithSuggestions }) {
  const percent = Math.round(Number(x.categoryConfidence) * 100);
  const category = x.category && (x.category.parent ? `${x.category.parent.name} > ${x.category.name}` : x.category.name);
  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      <div>
        <dt className="text-muted-foreground">Matched vendor</dt>
        <dd>
          {x.vendor ? (
            <Link href={`/vendors/${x.vendor.id}`} className="underline">
              {x.vendor.name}
            </Link>
          ) : (
            "No matching vendor"
          )}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Suggested category</dt>
        <dd>
          {category ? (
            <>
              {category}{" "}
              <span className={percent < LOW_CONFIDENCE * 100 ? "text-destructive" : "text-muted-foreground"}>
                ({x.categorySource === "history" ? "vendor history" : "AI"}, {percent}%)
              </span>
              <span className="block text-muted-foreground">{x.categoryReason}</span>
            </>
          ) : (
            "None"
          )}
        </dd>
      </div>
    </dl>
  );
}
