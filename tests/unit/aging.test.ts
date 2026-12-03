import { describe, expect, it } from "vitest";
import { money } from "@/lib/money";
import { agingSchedule, bucketFor, daysPastDue } from "@/modules/reporting/aging";

const today = new Date("2026-06-30");
const day = (iso: string) => new Date(iso);

describe("aging buckets", () => {
  it("counts whole days past due and buckets them at the boundaries", () => {
    expect([daysPastDue(day("2026-07-01"), today), daysPastDue(day("2026-06-30"), today), daysPastDue(day("2026-06-29"), today)]).toEqual([0, 0, 1]);
    expect([0, 1, 30, 31, 60, 61, 90, 91, 400].map(bucketFor)).toEqual(["current", "1-30", "1-30", "31-60", "31-60", "61-90", "61-90", "90+", "90+"]);
  });
});

describe("agingSchedule", () => {
  const doc = (id: string, party: string, due: string, total: string, paid = "0", payments: { amount: string; voidedAt?: Date; refunds?: string[] }[] = []) => ({
    id,
    number: id,
    partyId: party,
    partyName: party,
    date: day("2026-01-01"),
    dueDate: day(due),
    total: money(total),
    priorPaid: money(paid),
    payments: payments.map((p) => ({ amount: money(p.amount), voidedAt: p.voidedAt ?? null, refunds: (p.refunds ?? []).map((r) => ({ amount: money(r), voidedAt: null })) })),
  });

  it("keeps only items with a balance, most overdue first, with totals per party and bucket", () => {
    const s = agingSchedule(
      [
        doc("A1", "Acme", "2026-07-15", "500"),
        doc("A2", "Acme", "2026-05-01", "300", "100"),
        doc("B1", "Beta", "2026-02-01", "200", "0", [{ amount: "200" }]),
        doc("B2", "Beta", "2026-03-15", "400", "0", [{ amount: "400", voidedAt: new Date() }]),
        doc("B3", "Beta", "2026-06-10", "100", "0", [{ amount: "100", refunds: ["40"] }]),
      ],
      today,
    );
    expect(s.items.map((i) => [i.id, i.balance.toFixed(2), i.daysPastDue, i.bucket])).toEqual([
      ["B2", "400.00", 107, "90+"],
      ["A2", "200.00", 60, "31-60"],
      ["B3", "40.00", 20, "1-30"],
      ["A1", "500.00", 0, "current"],
    ]);
    expect(s.parties.map((p) => [p.name, p.total.toFixed(2), p.buckets["90+"].toFixed(2)])).toEqual([
      ["Acme", "700.00", "0.00"],
      ["Beta", "440.00", "400.00"],
    ]);
    expect([s.total, s.overdue, s.totals.current, s.totals["31-60"]].map((v) => v.toFixed(2))).toEqual(["1140.00", "640.00", "500.00", "200.00"]);
  });
});
