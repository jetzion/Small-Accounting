import { formatUSD, type Decimal } from "@/lib/money";
import type { ScheduleC } from "@/modules/reporting/schedule-c";

const RED = "text-red-600 dark:text-red-400";
const GREEN = "text-green-700 dark:text-green-400";
const cell = "py-2 pl-3 text-right tabular-nums";

function Amount({ value, color }: { value: Decimal; color: string }) {
  return <td className={`${cell} ${color}`}>{formatUSD(value)}</td>;
}

/** Category name, then expenses by company, by owner, and their total (red), with income received (green) last. */
function Row({ name, company, owner, income }: { name: string; company?: Decimal; owner?: Decimal; income?: Decimal }) {
  return (
    <>
      <td className="py-2 pr-3">{name}</td>
      {company && owner ? (
        <>
          <Amount value={company} color={RED} />
          <Amount value={owner} color={RED} />
          <Amount value={company.plus(owner)} color={RED} />
        </>
      ) : (
        <td colSpan={3} />
      )}
      {income ? <Amount value={income} color={income.isNegative() ? RED : GREEN} /> : <td />}
    </>
  );
}

/** The Schedule C summary: expenses grouped by who paid with each row's total, income received, totals and net. */
export function ScheduleCTable({ summary }: { summary: ScheduleC }) {
  const th = "w-36 py-2 pl-3 text-right align-top font-medium";
  // Company and Owner are only as wide as their content, so "Expenses paid by" centers over the words, not over empty space.
  const payer = "w-px whitespace-nowrap py-2 pl-8 text-right font-medium";
  return (
    <table className="w-full text-sm">
      <thead className="text-muted-foreground">
        <tr>
          <th rowSpan={2} className="border-b py-2 pr-3 text-left align-top font-medium">
            Schedule C category
          </th>
          <th colSpan={2} className="border-b py-2 pl-8 text-center font-medium">
            Expenses paid by
          </th>
          <th rowSpan={2} className={`${th} border-b`}>
            Total expenses
          </th>
          <th rowSpan={2} className={`${th} border-b`}>
            Income received
          </th>
        </tr>
        <tr className="border-b">
          <th className={payer}>Company</th>
          {/* pr-0: the last cell of this row is not the table's last column, so it must not take the last-column padding. */}
          <th className={`${payer} pr-0`}>Owner</th>
        </tr>
      </thead>
      <tbody>
        {summary.rows.map((r) => (
          <tr key={r.category} className="border-b">
            <Row name={r.category} company={r.business} owner={r.owner} />
          </tr>
        ))}
        <tr className="border-b">
          <Row name="Income received" income={summary.income} />
        </tr>
        <tr className="border-t-2 font-semibold">
          <Row name="Totals" company={summary.totalBusiness} owner={summary.totalOwner} income={summary.income} />
        </tr>
        <tr className="border-t-2 font-semibold">
          <Row name="Net income" income={summary.net} />
        </tr>
      </tbody>
    </table>
  );
}
