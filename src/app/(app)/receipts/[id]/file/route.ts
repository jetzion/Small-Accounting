import type { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { blobStore } from "@/lib/file-store";
import { getSession } from "@/lib/session";
import { receiptFile } from "@/modules/receipts/receipts";

/** The receipt's original file. Checks the session itself: the proxy only redirects pages. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/receipts/[id]/file">) {
  if (!(await getSession())) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  const found = z.uuid().safeParse(id).success ? await receiptFile(prisma, blobStore, id) : null;
  if (!found) return new Response("Not found", { status: 404 });
  return new Response(found.file.stream, {
    headers: {
      "Content-Type": found.receipt.contentType,
      "Content-Length": String(found.file.size),
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(found.receipt.fileName)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
