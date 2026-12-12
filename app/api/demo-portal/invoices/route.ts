// Mock resident portal invoices page (Lane 2, portal-fetch). Only when signed in; the marker below is what the portal run
// checks to verify the sign-in itself (a person's "Done" is not proof).
import { DEMO_BASE, html, isLoggedIn, redirect303 } from "@/lib/portal/demo-portal";
import { latestDemoInvoice } from "@/lib/portal/demo-pdf";

export async function GET(req: Request): Promise<Response> {
  if (!isLoggedIn(req)) return redirect303(req, `${DEMO_BASE}/login`);
  const inv = latestDemoInvoice();
  return html(`<h1 data-testid="portal-logged-in">Your invoices</h1>
<p>Signed in as the DEMO resident.</p>
<ul><li>Invoice ${inv.period}, due ${inv.dueDate}:
<a data-testid="invoice-download" href="${DEMO_BASE}/invoice">Download PDF</a></li></ul>`);
}
