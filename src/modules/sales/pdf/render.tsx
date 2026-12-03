import { renderToBuffer } from "@react-pdf/renderer";
import type { InvoicePdfData } from "./invoice-data";
import { InvoiceDocument } from "./invoice-document";

/** Render the invoice PDF to bytes. */
export function renderInvoicePdf(data: InvoicePdfData): Promise<Buffer> {
  return renderToBuffer(<InvoiceDocument data={data} />);
}
