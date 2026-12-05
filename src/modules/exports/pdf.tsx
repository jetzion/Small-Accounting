import { Document, Page, renderToBuffer, StyleSheet, Text, View } from "@react-pdf/renderer";
import { Decimal, formatUSD } from "@/lib/money";
import { CELL_COLORS, inGroup, type Cell, type ReportTable, type TableRow } from "./table";

const s = StyleSheet.create({
  page: { paddingTop: 40, paddingBottom: 56, paddingHorizontal: 40, fontSize: 9, fontFamily: "Helvetica", color: "#111" },
  business: { fontSize: 9, color: "#555" },
  title: { fontSize: 16, fontFamily: "Helvetica-Bold", marginTop: 2 },
  subtitle: { color: "#555", marginTop: 2, marginBottom: 14 },
  head: { flexDirection: "row", borderBottomWidth: 1, borderColor: "#999", paddingBottom: 4, color: "#555", fontFamily: "Helvetica-Bold" },
  headLine: { flexDirection: "row" },
  groupLabel: { textAlign: "center", borderBottomWidth: 0.5, borderColor: "#999", paddingBottom: 2, marginBottom: 3, marginLeft: 6 },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: "#e5e5e5", paddingVertical: 4 },
  section: { fontFamily: "Helvetica-Bold", paddingTop: 10 },
  detail: { color: "#555" },
  total: { fontFamily: "Helvetica-Bold", borderTopWidth: 1, borderTopColor: "#111" },
  text: { flex: 1, paddingRight: 6 },
  amount: { width: 80, textAlign: "right" },
  footer: { position: "absolute", bottom: 28, left: 40, right: 40, flexDirection: "row", justifyContent: "space-between", color: "#777", fontSize: 8 },
});

/** Header text style per column. */
type ColumnStyle = ReturnType<typeof columnStyles>[number];

/** Column names; with a group, the other names and the group label (centered over its columns) on top, the grouped names beneath. */
function Head({ table, styles }: { table: ReportTable; styles: ColumnStyle[] }) {
  const { group } = table;
  if (!group) {
    return (
      <View style={s.head} fixed>
        {table.columns.map((name, i) => (
          <Text key={i} style={styles[i]}>
            {name}
          </Text>
        ))}
      </View>
    );
  }
  // Grouped columns are amount columns, each a fixed width.
  const groupWidth = s.amount.width * group.span;
  return (
    <View style={[s.head, { flexDirection: "column" }]} fixed>
      <View style={s.headLine}>
        {table.columns.map((name, i) =>
          i === group.first ? (
            <Text key={i} style={[s.groupLabel, { width: groupWidth - 6 }]}>
              {group.label}
            </Text>
          ) : inGroup(table, i) ? null : (
            <Text key={i} style={styles[i]}>
              {name}
            </Text>
          ),
        )}
      </View>
      <View style={s.headLine}>
        {table.columns.map((name, i) => (
          <Text key={i} style={styles[i]}>
            {inGroup(table, i) ? name : ""}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Amount columns are a fixed width, right-aligned; text columns share the rest by their longest value. */
function columnStyles(table: ReportTable) {
  return table.columns.map((name, i) => {
    if (table.numberColumns?.includes(i) || table.rows.some((r) => r.cells[i] instanceof Decimal)) return s.amount;
    const longest = Math.max(name.length, ...table.rows.map((r) => (typeof r.cells[i] === "string" ? (r.cells[i] as string).length : 0)));
    return { ...s.text, flex: Math.min(40, Math.max(6, longest)) };
  });
}

const show = (cell: Cell) => (cell instanceof Decimal ? formatUSD(cell) : (cell ?? ""));

/** A first cell that repeats the row above is left blank, so accounts and groups read as headings. */
function shown(row: TableRow, above: TableRow | undefined): Cell[] {
  const repeat = row.style !== "total" && above && row.cells[0] !== null && row.cells[0] === above.cells[0];
  return repeat ? ["", ...row.cells.slice(1)] : row.cells;
}

function ReportDocument({ table, business, generated }: { table: ReportTable; business: string; generated: string }) {
  const styles = columnStyles(table);
  const col = (i: number) => styles[i];
  return (
    <Document title={`${table.title}, ${table.subtitle}`} author={business}>
      <Page size="LETTER" orientation={table.columns.length > 4 ? "landscape" : "portrait"} style={s.page}>
        <Text style={s.business}>{business}</Text>
        <Text style={s.title}>{table.title}</Text>
        <Text style={s.subtitle}>{table.subtitle}</Text>
        <Head table={table} styles={styles} />
        {table.rows.map((row, r) => (
          <View key={r} style={[s.row, ...(row.style ? [s[row.style]] : [])]} wrap={false}>
            {shown(row, table.rows[r - 1]).map((cell, i) => (
              <Text key={i} style={[col(i), ...(row.colors?.[i] ? [{ color: `#${CELL_COLORS[row.colors[i]]}` }] : [])]}>
                {show(cell)}
              </Text>
            ))}
          </View>
        ))}
        <View style={s.footer} fixed>
          <Text>Generated {generated}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

/** The table as a letter-size PDF, landscape when it has more than four columns. */
export function toPdf(table: ReportTable, business: string, generated: string): Promise<Buffer> {
  return renderToBuffer(<ReportDocument table={table} business={business} generated={generated} />);
}
