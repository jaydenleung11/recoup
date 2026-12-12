// Mock resident portal invoice download (Lane 2, portal-fetch): a FAKE DEMO DATA PDF built from fixtures/demo.
import { isLoggedIn } from "@/lib/portal/demo-portal";
import { buildDemoInvoicePdf, latestDemoInvoice } from "@/lib/portal/demo-pdf";

export async function GET(req: Request): Promise<Response> {
  if (!isLoggedIn(req)) return new Response("Sign in first", { status: 401, headers: { "content-type": "text/plain" } });
  const inv = latestDemoInvoice();
  return new Response(buildDemoInvoicePdf(inv) as BlobPart, {
    status: 200,
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="invoice-${inv.period}.pdf"`,
      "cache-control": "no-store",
    },
  });
}
