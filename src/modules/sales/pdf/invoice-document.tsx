import path from "node:path";
import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { InvoicePdfData } from "./invoice-data";

const LOGO_PATH = path.join(process.cwd(), "public", "ateed-tech-logo.png");

const STATUS_LABELS: Record<InvoicePdfData["status"], string> = {
  draft: "DRAFT",
  sent: "",
  partially_paid: "PARTIALLY PAID",
  paid: "PAID",
  overdue: "OVERDUE",
  void: "VOID",
};

const s = StyleSheet.create({
  page: { padding: 48, fontSize: 10, fontFamily: "Helvetica", color: "#111" },
  row: { flexDirection: "row", justifyContent: "space-between" },
  logo: { width: 150, marginBottom: 10 },
  businessName: { fontSize: 14, fontFamily: "Helvetica-Bold", marginBottom: 4 },
  title: { fontSize: 22, fontFamily: "Helvetica-Bold", textAlign: "right" },
  status: { fontSize: 11, fontFamily: "Helvetica-Bold", textAlign: "right", color: "#b45309", marginTop: 4 },
  muted: { color: "#555" },
  label: { color: "#555", fontSize: 8, textTransform: "uppercase", marginBottom: 2 },
  section: { marginTop: 24 },
  tableHead: { flexDirection: "row", borderBottomWidth: 1, borderColor: "#999", paddingBottom: 4, color: "#555" },
  tableRow: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: "#ddd", paddingVertical: 5 },
  colItem: { flex: 1 },
  colQty: { width: 60, textAlign: "right" },
  colPrice: { width: 80, textAlign: "right" },
  colAmount: { width: 80, textAlign: "right" },
  totals: { marginTop: 12, marginLeft: "auto", width: 220 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2 },
  bold: { fontFamily: "Helvetica-Bold" },
  balance: { flexDirection: "row", justifyContent: "space-between", marginTop: 4, paddingTop: 4, borderTopWidth: 1, borderColor: "#111", fontSize: 12 },
  footer: { position: "absolute", bottom: 32, left: 48, right: 48, textAlign: "center", color: "#555", fontSize: 8 },
});

function Lines({ values }: { values: string[] }) {
  return values.map((line, i) => (
    <Text key={i} style={s.muted}>
      {line}
    </Text>
  ));
}

function TotalRow({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <View style={s.totalRow}>
      <Text style={bold ? s.bold : s.muted}>{label}</Text>
      <Text style={bold ? s.bold : undefined}>{value}</Text>
    </View>
  );
}

/** One-page (or longer) invoice PDF. No tax lines: the business bills labor only. */
export function InvoiceDocument({ data }: { data: InvoicePdfData }) {
  return (
    <Document title={`Invoice ${data.title}`} author={data.business.name}>
      <Page size="LETTER" style={s.page}>
        <View style={s.row}>
          <View>
            <Image src={LOGO_PATH} style={s.logo} />
            <Text style={s.businessName}>{data.business.name}</Text>
            <Lines values={data.business.lines} />
          </View>
          <View>
            <Text style={s.title}>INVOICE</Text>
            <Text style={{ textAlign: "right", marginTop: 4 }}>{data.title}</Text>
            {STATUS_LABELS[data.status] && <Text style={s.status}>{STATUS_LABELS[data.status]}</Text>}
          </View>
        </View>

        <View style={[s.row, s.section]}>
          <View>
            <Text style={s.label}>Bill to</Text>
            <Text style={s.bold}>{data.billTo.name}</Text>
            <Lines values={data.billTo.lines} />
          </View>
          <View style={{ flexDirection: "row", gap: 24 }}>
            <View>
              <Text style={s.label}>Invoice date</Text>
              <Text>{data.invoiceDate}</Text>
            </View>
            <View>
              <Text style={s.label}>Due date</Text>
              <Text>{data.dueDate}</Text>
            </View>
          </View>
        </View>

        {data.description && (
          <View style={s.section}>
            <Text>{data.description}</Text>
          </View>
        )}

        <View style={s.section}>
          <View style={s.tableHead} fixed>
            <Text style={s.colItem}>Description</Text>
            <Text style={s.colQty}>Qty</Text>
            <Text style={s.colPrice}>Unit price</Text>
            <Text style={s.colAmount}>Amount</Text>
          </View>
          {data.items.map((item, i) => (
            <View key={i} style={s.tableRow} wrap={false}>
              <Text style={s.colItem}>{item.description}</Text>
              <Text style={s.colQty}>{item.quantity}</Text>
              <Text style={s.colPrice}>{item.unitPrice}</Text>
              <Text style={s.colAmount}>{item.amount}</Text>
            </View>
          ))}
        </View>

        <View style={s.totals} wrap={false}>
          <TotalRow label="Subtotal" value={data.subtotal} />
          {data.discount && <TotalRow label="Discount" value={data.discount} />}
          <TotalRow label="Total" value={data.total} bold />
          <TotalRow label="Paid" value={data.paid} />
          <View style={s.balance}>
            <Text style={s.bold}>Balance due</Text>
            <Text style={s.bold}>{data.balance}</Text>
          </View>
        </View>

        {data.paymentInstructions && (
          <View style={s.section} wrap={false}>
            <Text style={s.label}>Payment instructions</Text>
            <Text>{data.paymentInstructions}</Text>
          </View>
        )}
        {data.notes && (
          <View style={s.section} wrap={false}>
            <Text style={s.label}>Notes</Text>
            <Text>{data.notes}</Text>
          </View>
        )}
        {data.footer && (
          <Text style={s.footer} fixed>
            {data.footer}
          </Text>
        )}
      </Page>
    </Document>
  );
}
