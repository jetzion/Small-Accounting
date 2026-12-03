import type { NextRequest } from "next/server";
import { z } from "zod";
import { today } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { invoicePdfData } from "@/modules/sales/pdf/invoice-data";
import { renderInvoicePdf } from "@/modules/sales/pdf/render";

/** The invoice as a PDF. Checks the session itself: the proxy only redirects pages. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/invoices/[id]/pdf">) {
  if (!(await getSession())) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success || !(await prisma.invoice.findUnique({ where: { id }, select: { id: true } }))) {
    return new Response("Not found", { status: 404 });
  }
  const data = await invoicePdfData(prisma, id, today());
  const pdf = await renderInvoicePdf(data);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${data.title === "DRAFT" ? "draft-invoice" : data.title}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
