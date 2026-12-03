/** The business's time zone, e.g. "America/Chicago". Servers run in UTC. */
const timeZone = () => process.env.APP_TIME_ZONE || "UTC";

/** Today's calendar date in the business's time zone, as YYYY-MM-DD. */
export function todayISO(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timeZone(), year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** Today as a date column value (UTC midnight). */
export const today = () => new Date(todayISO());

/** A date column value as YYYY-MM-DD. */
export const toISODate = (date: Date) => date.toISOString().slice(0, 10);

const display = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium" });

/** A date column value for display, e.g. "Mar 1, 2026". */
export const formatDate = (date: Date) => display.format(date);

/** A moment (timestamp column) in the business's time zone, e.g. "Mar 1, 2026, 4:05 PM". */
export const formatTimestamp = (date: Date) => new Intl.DateTimeFormat("en-US", { timeZone: timeZone(), dateStyle: "medium", timeStyle: "short" }).format(date);
