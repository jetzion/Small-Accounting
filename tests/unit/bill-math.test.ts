import { describe, expect, it } from "vitest";
import { money } from "@/lib/money";
import { billStatus } from "@/modules/purchases/bill-math";

const d = (iso: string) => new Date(iso);

describe("billStatus", () => {
  const open = { status: "open" as const, total: money("300"), dueDate: d("2026-03-31") };

  it("passes draft and void through", () => {
    expect(billStatus({ ...open, status: "draft" }, money("0"), d("2026-03-15"))).toBe("draft");
    expect(billStatus({ ...open, status: "void" }, money("0"), d("2026-03-15"))).toBe("void");
  });

  it("derives open, partially paid, paid, and overdue", () => {
    expect(billStatus(open, money("0"), d("2026-03-31"))).toBe("open");
    expect(billStatus(open, money("100"), d("2026-03-15"))).toBe("partially_paid");
    expect(billStatus(open, money("100"), d("2026-04-01"))).toBe("overdue");
    expect(billStatus(open, money("300"), d("2026-04-01"))).toBe("paid");
  });
});
