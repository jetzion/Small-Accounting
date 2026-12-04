/** Download links for a report's export route, keeping the report's query. Plain links: route handlers, not pages. */
export function ExportLinks({ path, query = {} }: { path: string; query?: Record<string, string> }) {
  const href = (format: string) => `${path}?${new URLSearchParams({ ...query, format })}`;
  return (
    <p className="flex gap-4 text-sm">
      <a href={href("csv")} className="underline">
        Download CSV
      </a>
      <a href={href("xlsx")} className="underline">
        Download Excel
      </a>
      <a href={href("pdf")} className="underline">
        Download PDF
      </a>
    </p>
  );
}
